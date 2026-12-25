'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { schedule, Ledger } = require('./foundation.cjs');
const { Inventory, goods } = require('./inventory.cjs');
const { strategies } = require('./policy.cjs');
const { run, replay } = require('./match.cjs');
const { isRare } = require('./historical.cjs')(40);

function shopLab(cash = 100) {
  const plan = schedule({ players: 4, seed: 1, rounds: 40 });
  const book = new Ledger(plan, cash);
  const inv = new Inventory(plan, book, [[], [], [], []], 1);
  function arrive(turn, shop = 0, market = false, adjustment = 0) {
    book.turn = turn;
    book.round = plan.turns[turn - 1].round;
    inv.begin(plan.turns[turn - 1]);
    inv.phase = 'walk';
    inv.arrive(shop, market, adjustment, 2);
  }
  arrive(1);
  return {
    book,
    inv,
    arrive,
    buy: (id, fields = {}) => inv.acquire({ actor: inv.move.player, id, ...fields }),
  };
}
function lab(setup = {}, turns = {}, rounds = 10) {
  return run({
    players: 4,
    seed: 1,
    rounds,
    strategy: 'saver',
    regional: false,
    scenario: { setup, turns },
  });
}
function first(id, request = {}, setup = {}, control = {}) {
  return lab(
    { cash: 60, bags: { 2: [id] }, ...setup },
    { 1: { die: 2, use: { id, ...request }, ...control } },
  ).frames[1];
}
test('shared common offers, finite regional stock, four-round refresh, late quantities', () => {
  const { inv, buy, arrive } = shopLab();
  assert.equal(goods.length, 30);
  for (const shelf of inv.stock) {
    assert.deepEqual([...shelf.keys()].slice(0, 2), [1, 2]);
    assert.equal(shelf.get(1), Infinity);
    assert.equal(shelf.size, 5);
  }
  assert(buy(4));
  arrive(2);
  assert(buy(4));
  assert(!buy(4));
  arrive(7);
  assert(!buy(4));
  arrive(9);
  assert.equal(inv.stock[0].get(4), 2);
  arrive(73);
  for (const shelf of inv.stock) assert([...shelf].some(([id, n]) => isRare(id) && n === 1));
});

test('full-bag failure and decline are atomic, repeat purchases and private sends are possible', () => {
  const { book, inv, buy } = shopLab();
  for (const id of [1, 1, 2]) assert(buy(id));
  for (let i = 0; i < 3; i++) inv.send({ from: 2, actor: 3, slot: 0 });
  for (const id of [1, 1, 2]) assert(buy(id));
  const before = structuredClone([book.cash, inv.stock, inv.packs, inv.history]);
  assert(!buy(4));
  assert(!buy(4, { send: { from: 2, actor: 3, slot: 0, answer: { player: 4, discard: null } } }));
  assert.deepEqual([book.cash, inv.stock, inv.packs, inv.history], before);
  assert(buy(4, { replace: 1 }));
  assert.deepEqual(inv.view(0).bags.slice(2), [3, 3]);
  assert.deepEqual(inv.view(1).bags[2], [1, 2, 4]);
  assert(inv.view(0).announcements.every((e) => e.type === 'buy'));
  assert.equal(inv.stock[0].get(1), Infinity);
  const poor = shopLab(2);
  assert(!poor.buy(4));
  assert.equal(poor.book.entries.length, 0);
  assert.throws(() => buy(4, { actor: 4 }), /wrong buyer/);
});

test('market uses West stock, price floors, coupons and adjustment tokens', () => {
  const { inv, arrive, buy, book } = shopLab();
  arrive(1, 2);
  assert(buy(14));
  arrive(5, 0, true, 1);
  assert(buy(4));
  assert(!buy(1));
  assert.equal(book.entries.at(-1).amount, 1);
  assert(!inv.packs[2].includes(14));
  arrive(6, 0, false, -1);
  assert.equal(inv.offers().find((o) => o.id === 4).price, 11);
  assert.equal(inv.stock[0].get(4), 1);
  arrive(80);
  assert(!inv.offers().some((o) => goods[o.id][1] === 'Active'));
});

test('live market and shop passes allow one market purchase and repeated ordinary purchases', () => {
  const result = lab(
    { cash: 80, pos: { 1: 'p20' } },
    {
      1: { die: 1, after: [{ kind: 'market' }] },
      2: {
        die: 3,
        shops: [
          [{ id: 4 }, { id: 4 }],
          [{ id: 4 }, { sendOnly: { actor: 2, from: 1, slot: 0 } }, { id: 1 }],
        ],
      },
    },
  );
  const f = result.frames[2];
  assert.deepEqual(
    f.visits.map((v) => v.type),
    ['market', 'shop'],
  );
  assert.deepEqual(
    f.items.filter((e) => e.type === 'spent').map((e) => e.amount),
    [5, 8, 5],
  );
  assert.deepEqual(f.counts.slice(0, 2), [1, 2]);
  assert(!f.items.some((e) => e.type === 'use'));
});

test('one active either side of rolling, no reopening mid-walk, automatic and manual transfers', () => {
  const { inv, buy } = shopLab();
  buy(4);
  assert.throws(() => inv.use(2, 4), /closed/);
  const setup = { bags: { 2: [0, 3] } };
  assert.throws(() => lab(setup, { 1: { useBefore: { id: 0 }, use: { id: 3 } } }), /closed/);
  assert.equal(lab(setup, { 1: { die: 3, useBefore: { id: 0 } } }).frames[1].roll, 5);
  assert.equal(
    lab(
      { bags: { 3: [3] } },
      { 1: { die: 4, sendAfter: [{ from: 3, actor: 4, slot: 0 }], use: { id: 3 } } },
    ).frames[1].roll,
    3,
  );
  const borrowed = lab({ bags: { 3: [0] } }, { 1: { die: 2 } }).frames[1];
  assert.equal(borrowed.roll, 4);
  const saved = lab({ bags: { 3: [22] } }, { 1: { die: 2 } }).frames[1];
  assert(!saved.items.some((e) => e.type === 'send'));
});

test('dice effects, Relay, personal penalties and Tripwire cap', () => {
  for (const [id, expected] of [
    [0, 4],
    [3, 1],
    [5, 4],
    [7, 6],
    [20, 5],
  ])
    assert.equal(first(id, { face: 5 }).roll, expected);
  assert(first(4).roll >= 3 && first(4).roll <= 8);
  assert.equal(first(1).replacement, first(1).roll);
  const relay = lab({ bags: { 2: [6] } }, { 1: { use: { id: 6 } }, 3: { die: 2 } });
  assert.equal(relay.frames[3].roll, 6);
  for (const id of [8, 11]) {
    const f = lab(
      { bags: { 2: [id], 1: [7] } },
      { 1: { use: { id, target: 1 } }, 2: { use: { id: 7 } } },
    ).frames[2];
    assert.equal(f.roll, id === 8 ? 4 : 3);
  }
});

test('Portal, swap, Gust, Reverse Gear and a forced fork use the live board', () => {
  for (const id of [19, 26]) {
    const f = first(id, { target: 3 }, { now: 't0', next: 't1', pos: { 3: 't0' } });
    assert.equal(f.paid, 15);
    assert.equal(f.path[0], 't0');
  }
  const g = lab({ bags: { 1: [27] } }, { 1: { die: 2 }, 2: { die: 1, use: { id: 27, target: 2 } } });
  assert.equal(g.frames[2].pos[2], 'start');
  const reverse = lab(
    { bags: { 2: [22] }, pos: { 2: 'p21' } },
    { 1: { use: false, die: 2 }, 5: { die: 2, use: { id: 22 } } },
  );
  assert.deepEqual(reverse.frames[5].path, ['B', 'p22', 'p21']);
  assert.equal(reverse.frames[5].visits.length, 0);
  const f = lab(
    { bags: { 2: [10] }, pos: { 1: 'A' }, now: 't2', next: 't3' },
    { 1: { use: { id: 10, target: 1 } }, 2: { die: 1 } },
  ).frames[2];
  assert.equal(f.path[1], 'p47');
});

test('trap activates once on a remote pull and still locks the lever', () => {
  const result = lab(
    { bags: { 2: [23], 1: [17] } },
    { 1: { die: 1, use: { id: 23, bit: 1 } }, 2: { use: { id: 17, bit: 1 }, die: 1 } },
  );
  assert.equal(result.frames[2].quarter, 1);
  assert.equal(result.frames[2].used, 1);
  assert.deepEqual(
    result.book.entries.filter((e) => e.reason === 'sabotage').map((e) => e.amount),
    [5],
  );
});

test('Payday stacks only with the base boost, Boots cancels all Red, refund excludes fresh earnings', () => {
  const payday = lab({ bags: { 2: [16] } }, { 1: { die: 1 } }, 1).frames[1];
  assert.equal(payday.delta, 12);
  const boots = lab({ pos: { 2: 'p25' }, bags: { 2: [13] } }, { 1: { die: 1 } }, 1).frames[1];
  assert.equal(boots.landed, 'red');
  assert.equal(boots.delta, 0);
  const refund = lab({ pos: { 2: 'p28' }, bags: { 2: [15] } }, { 1: { die: 1 } }).book.entries.find(
    (e) => e.reason === 'refund',
  );
  assert.deepEqual([refund.amount, refund.fresh], [2, 0]);
});

test('Time Capsule follows the pawn through trio rotation and matures once before movement', () => {
  const settings = {
    players: 7,
    trio: true,
    rounds: 7,
    seed: 37,
    strategy: 'saver',
    scenario: { setup: { bags: { 4: [25] } }, turns: { 1: { use: { id: 25 } } } },
  };
  const { book, calendar } = run(settings);
  const [deposit, mature] = book.entries.filter((e) => ['deposit', 'maturity'].includes(e.reason));
  assert.equal(deposit.amount, 5);
  assert.deepEqual([mature.turn, mature.amount, mature.fresh], [13, 15, 10]);
  assert.notEqual(calendar.turns[12].player, calendar.turns[0].player);
  assert.throws(() => run({ ...settings, rounds: 4 }), /illegal/);
});

test('Compass never sets public preview, Signal keeps queued site and price', () => {
  const { inv } = shopLab();
  inv.peek.add(1);
  assert.equal(inv.view(0, 't1').privateNext, null);
  assert.equal(inv.view(1, 't1').privateNext, 't1');
  const compass = first(18, {}, { now: 't1', next: 't0' });
  assert.equal(compass.preview, null);
  const f = first(28, {}, { now: 't1', next: 't0' });
  assert.equal(f.activation, 1);
  assert.equal(f.price, 15);
  const change = f.changes.find((e) => e.kind === 'signal');
  const { dist } = require('./historical.cjs')(10).boards[0];
  assert(change.to !== 't0' && dist.t1[change.to] >= 12 && dist[change.to].t1 >= 12);
});

test('personal and shared protection, timeout, item theft and cash transfer', () => {
  const setup = { bags: { 2: [12], 1: [2] } };
  const blocked = first(12, { target: 1 }, setup);
  assert(blocked.power.blocked);
  const expired = first(12, { target: 1 }, setup, {
    responses: [
      { player: 1, pawn: 1, ms: 4 },
      { player: 2, pawn: 1, ms: 5000 },
    ],
  });
  assert.equal(expired.counts[1], 0);
  assert.equal(expired.counts[2], 1);
  assert(expired.items.some((e) => e.type === 'snatch'));
  const shared = first(9, { target: 1, star: false }, { bags: { 2: [9], 0: [2], 1: [2] } });
  assert.equal(shared.items.filter((e) => e.type === 'block').length, 1);
  assert.equal(shared.counts[0] + shared.counts[1], 1);
  const cash = first(9, { target: 1, star: false }, { cash: 4 });
  assert.equal(cash.coins[0], 0);
});

test('insured Heist spends fee, insured Duel creates one bank star and counts as a Duel', () => {
  const heist = first(9, { target: 1, star: true }, { bags: { 2: [9], 0: [24] }, scores: [1, 0] });
  assert(heist.power.insured);
  assert.deepEqual(heist.scores, [1, 0]);
  assert.equal(heist.coins[1], 48);
  const duel = lab(
    { bags: { 2: [29, 24], 1: [24] }, scores: [1, 1] },
    { 1: { use: { id: 29, target: 1 }, die: 1 } },
  );
  const f = duel.frames[1];
  assert(f.power.insured);
  assert.equal(
    f.scores.reduce((a, b) => a + b),
    3,
  );
  assert.equal(f.price, 15);
  assert(duel.duelWins[f.power.winner] >= 1);
});

test('Counterfeit succeeds or takes a capped fine without a sale', () => {
  const seen = new Set();
  for (let seed = 1; seed <= 30; seed++) {
    const p = schedule({ players: 4, rounds: 10, seed }).turns[0].pawn;
    const f = run({
      players: 4,
      seed,
      rounds: 10,
      strategy: 'saver',
      scenario: {
        setup: { cash: 10, price: 25, now: 't0', next: 't1', pos: { [p]: 'p23' }, bags: { [p]: [21] } },
        turns: { 1: { die: 1 } },
      },
    }).frames[1];
    const c = f.starChecks[0];
    assert(c.counterfeit);
    seen.add(c.caught);
    assert.equal(f.paid, c.caught ? 0 : 13);
    assert.equal(f.price, c.caught ? 25 : 27);
  }
  assert.equal(seen.size, 2);
});

test('mixed policies reproduce with every roster through odd final turns', () => {
  for (let players = 3; players <= 11; players++)
    for (const trio of [7, 9, 11].includes(players) ? [false, true] : [false]) {
      const strategy = strategies.slice(0, trio ? Math.floor(players / 2) : Math.ceil(players / 2));
      const r = run({ players, trio, rounds: 41, strategy, seed: 38 });
      const copy = replay(JSON.parse(JSON.stringify(r.record)));
      for (const field of ['itemLog', 'frames', 'book', 'pawns'])
        assert.deepEqual(copy[field], r[field]);
    }
});
