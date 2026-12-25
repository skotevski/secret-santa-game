'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { schedule } = require('./foundation.cjs');
const { Arrivals, Prices, Regions, routes, finalRoll, uniform, resolveFuture } = require('./board.cjs');
const { run, replay } = require('./match.cjs');
const board = require('./historical.cjs')(40);

// Seed 1 starts with pawn 2, then 1, 3, 0. Make each setup explicit in replay.
function trial(setup, turns, rounds = 10) {
  return run({ players: 4, seed: 1, rounds, regional: false, scenario: { setup, turns } });
}
test('passing skips income, exact landing pays once first, decline and multiple purchases', () => {
  const start = { cash: 18, price: 20, pos: { 2: 'p23' }, now: 't0', next: 't1' };
  const exact = trial(start, { 1: { die: 1 } }).frames[1];
  assert.deepEqual([exact.delta, exact.paid, exact.coins[1]], [3, 20, 1]);
  const pass = trial(start, { 1: { die: 2 } }).frames[1];
  assert.deepEqual([pass.starChecks[0].short, pass.paid], [2, 0]);
  const two = { cash: 60, pos: { 2: 'p58' }, now: 't6', next: 'p60' };
  const bought = trial(two, { 1: { die: 2 } }).frames[1];
  assert.deepEqual(
    bought.starChecks.map((c) => c.price),
    [15, 17],
  );
  assert.deepEqual([bought.price, bought.paid, bought.activation, bought.coins[1]], [19, 32, 3, 31]);
  const declined = trial(two, { 1: { die: 2, decline: [1] } }).frames[1];
  assert.equal(declined.paid, 0);
  assert(declined.starChecks[0].declined);
});

test('Portal and Switcheroo offer immediately, displaced pawn waits and Gust skips purchases', () => {
  for (const kind of ['portal', 'swap']) {
    const target = kind === 'portal' ? 3 : 1;
    const f = trial(
      { pos: { [target]: 't0' }, now: 't0', next: 't5' },
      { 1: { before: { kind, target }, die: 1 } },
    ).frames[1];
    assert.equal(f.starChecks[0].via, kind);
    assert.equal(f.paid, 15);
    assert.equal(f.landed, 'chance');
    assert.equal(f.delta, 0);
  }
  const moved = trial(
    { pos: { 2: 't0' }, now: 't0', next: 't5' },
    { 1: { before: { kind: 'swap', target: 1 }, die: 1 } },
  );
  assert.equal(moved.frames[1].starChecks.length, 0);
  assert.equal(moved.frames[2].starChecks[0].via, 'waiting');
  const gust = trial(
    { pos: { 2: 't0' }, now: 't0', next: 't5' },
    { 1: { die: 2 }, 2: { before: { kind: 'gust', target: 2 }, die: 1 } },
  );
  assert.equal(gust.frames[2].pos[2], 't0');
  assert.equal(gust.frames[5].starChecks.length, 0);
  assert.deepEqual(
    Array.from({ length: 5 }, (_, i) => uniform(() => i / 5, 2, 6)),
    [2, 3, 4, 5, 6],
  );
});

test('Q251 replacement, modifiers, cap and one-use consumption', () => {
  assert.equal(finalRoll(4, { bonus: 2 }), 6);
  assert.equal(finalRoll(1, { bonus: -2 }), 1);
  assert.equal(finalRoll(6, { tripwire: true, replacement: 3, bonus: 4 }), 3);
  assert.equal(finalRoll(6, { tripwire: true, replacement: 1, bonus: -2 }), 1);
  assert.deepEqual(
    [0, 1 / 3, 2 / 3].map((r) => uniform(() => r, 1, 3)),
    [1, 2, 3],
  );
  const result = trial(
    {},
    {
      1: {
        after: [
          { kind: 'tripwire', target: 1 },
          { kind: 'bonus', target: 1, amount: 4 },
        ],
      },
      2: { die: 6 },
      6: { die: 5 },
    },
  );
  assert.equal(result.frames[2].roll, 3);
  assert.equal(result.frames[6].roll, 5);
  assert(!result.frames[6].tripwire);
  assert.deepEqual(replay(JSON.parse(JSON.stringify(result.record))).frames, result.frames);
});

test('Q252 Shuffle and Walkway defer even the mover until its own next turn', () => {
  for (const kind of ['shuffle', 'walkway']) {
    const pos = kind === 'shuffle' ? { 2: 'p46', 0: 'bendW' } : { 2: 'a' };
    const setup = { pos, now: 'bendW', next: 't0', cash: 60 };
    const first = { die: 1, after: [{ kind, order: [2, 1, 0, 3] }] };
    const turns = { 1: first, 2: { die: 1 }, 3: { die: 1 }, 4: { die: 1 }, 5: { die: 1 } };
    const f = trial(setup, turns).frames;
    assert.equal(f[1].pos[2], 'bendW');
    assert.equal(f[1].paid, 0);
    assert.equal(f[1].delta, 3);
    assert.equal(f[1].visits.length, 0);
    assert.equal(f[5].starChecks[0].via, 'waiting');
    assert.equal(f[5].paid, 15);
    const other = trial({ ...setup, pos: { ...pos, 1: 'p49' } }, turns).frames;
    assert.equal(other[2].paid, 15);
    assert.equal(other[5].starChecks.length, 0);
  }
  const a = new Arrivals();
  a.move('shuffle', 0, 't0', 0, 't0', 4);
  assert(!a.take(0, 't0', 't0', 6));
});

test('Q253 repeat refresh, expiry and sale across 2–6 teams', () => {
  for (let width = 2; width <= 6; width++) {
    const prices = new Prices(35, 2, width);
    prices.surge(1);
    prices.surge(3);
    for (let t = 4; t <= 3 + 4 * width; t++) {
      prices.begin(t);
      assert.equal(prices.asking, 70);
      assert.equal(prices.ordinary, 35);
    }
    prices.begin(4 + 4 * width);
    assert.equal(prices.asking, 35);
  }
  const surge = { kind: 'surge' };
  const result = trial(
    { price: 35, cash: 120, pos: { 1: 'p28', 3: 'p68', 0: 'p23' }, now: 't0', next: 't1' },
    { 1: { die: 1, after: [surge] }, 2: { die: 1, after: [surge] }, 3: { die: 1 }, 4: { die: 1 } },
  );
  const f = result.frames;
  assert.equal(f[2].surgeUntil, 10);
  assert.equal(f[2].visits[0].price, 35);
  assert.equal(f[3].encounter.state.price, 35);
  assert.equal(f[3].encounter.spectatorUnit, 4);
  assert.deepEqual([f[4].paid, f[4].price, f[4].asking, f[4].surgeUntil], [70, 37, 37, 0]);
});

test('Q254 actual remaining turns, specific fallback, voluntary suppression and legal redraw', () => {
  const plan = schedule({ players: 11, rounds: 7, seed: 1 });
  const last = plan.turns.slice(-6),
    turn = last[0].turn;
  const targets = plan.byPawn.map((_, id) => id);
  assert.deepEqual(
    resolveFuture(plan, turn, { targets }).targets,
    last
      .slice(1)
      .map((m) => m.pawn)
      .sort((a, b) => a - b),
  );
  const spent = { targets: [last[0].pawn] };
  for (const balance of [-3, 4, 25])
    assert.equal(
      resolveFuture(plan, turn, { ...spent, source: 'auction', balance }).fine,
      Math.max(0, Math.min(15, balance)),
    );
  assert.deepEqual(resolveFuture(plan, turn, { ...spent, source: 'solo' }), { coins: 10 });
  assert.deepEqual(
    resolveFuture(plan, turn, { source: 'purchase', unit: 'team', targets: [last[1].team], delay: 24 }),
    { hidden: true },
  );
  assert.deepEqual(
    resolveFuture(plan, turn, {
      ...spent,
      source: 'stake',
      alternatives: [
        { source: 'wheel', name: 'invalid', targets },
        { source: 'stake', name: 'usable', targets: [last[2].pawn] },
      ],
    }),
    { redraw: 'usable', targets: [last[2].pawn] },
  );
  const r = trial(
    {},
    { 1: { die: 1, after: [{ kind: 'cap', targets: [0, 1, 2, 3] }] }, 2: { die: 6 } },
    1,
  );
  assert.deepEqual(r.frames[1].changes[0].targets, [1]);
  assert.equal(r.frames[2].roll, 3);
});

test('all physical orientations, bridge directions and temporary exit combinations are connected', () => {
  assert.equal(board.openingSites().length, 8);
  assert.deepEqual(
    board.initialSites.filter((x) => !board.openingSites().includes(x)),
    ['t2', 'bendW'],
  );
  let sites = board.initialSites.slice();
  for (let q = 0; q < 4; q++) {
    assert.equal(new Set(sites).size, 10);
    for (const bridge of [0, 2])
      for (const express of [false, true])
        for (const closed of [false, true]) {
          const b = routes(board.boards[q % 2 | bridge], express, closed);
          assert.equal(Object.keys(b.edges).length, 84);
          assert.equal(b.edges.p58.includes('G'), !closed);
          assert.equal(b.edges.p58.includes('E'), express);
          assert.equal(b.edges.H.includes('p77'), !bridge);
          assert.equal(b.edges.b.includes('p80'), !!bridge);
          for (const x in b.edges) {
            assert.equal(Object.keys(b.dist[x]).length, 84);
            for (const site of sites) assert(Number.isFinite(b.dist[x][site]));
          }
        }
    sites = sites.map((x) => board.rotateSpace(x, q % 2));
  }
  assert.deepEqual(sites, board.initialSites);
});

test('remote pulls share locks, rotation carries riders and both sites, preview stays visible', () => {
  const lever = { kind: 'lever', bit: 1 };
  const result = trial(
    { pos: { 0: 'p60', 3: 'bendW' }, now: 'p60', next: 'bendW' },
    {
      1: { before: lever, die: 1 },
      2: { before: lever, die: 1 },
      3: { before: lever, die: 1 },
    },
  );
  const f = result.frames;
  assert.equal(f[1].now, 'south');
  assert.equal(f[1].pos[0], f[1].now);
  assert.equal(f[1].preview, f[1].pos[3]);
  assert.equal(f[2].pulls, 1);
  assert.equal(f[3].pulls, 2);
  assert.equal(f[3].preview, 'bendE');
  assert.equal(f[4].starChecks.filter((c) => c.via === 'waiting').length, 0);
});

test('regional refresh, owner, eviction, gate and trap consumption', () => {
  const r = new Regions(6);
  r.add('east', 'closed', 1, 0);
  r.add('east', 'toll', 2, 1);
  assert.equal(r.crossing('p58', 'G', 0, 5), undefined);
  r.add('east', 'closed', 3, 2);
  assert.equal(r.get('closed').team, 2);
  assert.equal(r.get('closed').until, 15);
  r.add('east', 'express', 4, 0);
  assert.equal(r.get('toll'), undefined);
  r.begin(16);
  assert(!r.get('closed') && r.get('express'));
  r.add('west', 'trap', 16, 1);
  assert(!r.crossing('b', 'p21', 1, 5));
  assert.equal(r.crossing('b', 'p21', 2, 2).amount, 2);
  assert(!r.get('trap'));
});

test('both 11-player schedules replay, including late moves and odd lengths', () => {
  for (const trio of [false, true])
    for (const rounds of [1, 7, 40, 47]) {
      const result = run({ players: 11, trio, rounds, seed: 37 });
      assert.deepEqual(
        result.calendar.teams.map((t) => t.controllers.length),
        trio ? [2, 2, 2, 2, 3] : [2, 2, 2, 2, 2, 1],
      );
      assert.equal(result.frames.length - 1, (trio ? 5 : 6) * rounds);
      assert.deepEqual(replay(JSON.parse(JSON.stringify(result.record))).frames, result.frames);
      for (const f of result.frames.slice(1)) {
        if (f.encounter?.kind === 'duel')
          for (const o of f.encounter.options) assert(!o.label.includes('undefined'));
      }
    }
});

test('passing a lever leaves it available, pulling locks it and walking continues', () => {
  const settings = {
    players: 4,
    seed: 1,
    rounds: 1,
    regional: false,
    scenario: {
      setup: { pos: { 2: 'p16', 1: 'p16' }, now: 't2', next: 'p60' },
      turns: { 1: { die: 2 }, 2: { die: 1 } },
    },
  };
  const first = { key: 21, player: 3, accept: false },
    second = { key: 41, player: 2, accept: true };
  const pass = run(settings, [first, second]);
  assert.deepEqual(
    pass.frames.map((f) => f.pulls),
    [0, 0, 1],
  );
  const pull = run(settings, [{ ...first, accept: true }]);
  assert.deepEqual(
    pull.frames.map((f) => f.pulls),
    [0, 1, 1],
  );
  assert.deepEqual(pull.frames[1].path, ['p16', 'p17', 't2']);
  assert.equal(pull.frames[1].now, 'south');
});

test('unusable scripted auction and Solo effects post the conversion once in the ledger', () => {
  const { book } = trial(
    { cash: 4 },
    {
      1: {
        die: 1,
        after: [
          { kind: 'cap', source: 'auction', team: 0, targets: [0] },
          { kind: 'bonus', source: 'solo', team: 1, targets: [2], amount: 3 },
        ],
      },
    },
    1,
  );
  const entries = book.entries.filter((e) => ['auction', 'solo'].includes(e.reason));
  assert.deepEqual(
    entries.map((e) => [e.reason, e.from, e.to, e.amount]),
    [
      ['auction', 0, null, 4],
      ['solo', null, 1, 10],
    ],
  );
});

test('toll transfer, trap, market and Lucky stretch reach live walking turns', () => {
  const toll = trial(
    { pos: { 1: 'p58' }, now: 't7', next: 't5', cash: 30 },
    { 1: { die: 1, after: [{ kind: 'toll' }] }, 2: { die: 1 } },
  );
  const payment = toll.book.entries.find((e) => e.reason === 'toll');
  assert.deepEqual([payment.from, payment.to, payment.amount], [0, 1, 3]);
  const west = trial(
    { pos: { 1: 'p20' }, now: 't7', next: 't5', cash: 30 },
    { 1: { die: 1, after: [{ kind: 'market' }, { kind: 'trap' }] }, 2: { die: 2 } },
  );
  assert.equal(west.frames[2].visits[0].type, 'market');
  assert.equal(west.book.entries.filter((e) => e.reason === 'trap').length, 1);
  assert(!west.frames[2].regionalEffects.some((e) => e.kind === 'trap'));
  const lucky = trial(
    { pos: { 1: 'p20' }, now: 't7', next: 't5' },
    { 1: { die: 1, after: [{ kind: 'lucky' }] }, 2: { die: 1 } },
  );
  assert.equal(lucky.frames[2].landed, 'lucky');
});
