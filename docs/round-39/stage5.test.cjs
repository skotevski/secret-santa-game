'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { schedule, Ledger } = require('./foundation.cjs');
const { run, replay } = require('./match.cjs');
const { names, settle, categories, standings, finish } = require('./competition.cjs');
const { settings, layouts } = require('./championship-study.cjs');
const lab = (opts = {}) =>
  run({ players: 11, trio: true, seed: 7, rounds: 40, competition: {}, ...opts });
const ledger = () => new Ledger(schedule({ players: 6, rounds: 1, seed: 1 }), 15);
const data = (leaders) => names.map((name, i) => ({ name, leaders: leaders[i] ?? [] }));
test('multiple winners share a single team prize and cannot settle twice', () => {
  const b = ledger();
  assert.throws(() => settle(b, [1, 2], [1, 3], 1, true));
  assert.equal(b.entries.length, 0);
  const m = settle(b, [1, 2, 3, 4, 5, 6], [1, 2, 4], 1, true);
  assert.deepEqual(m.teams, [0, 1]);
  assert.deepEqual(b.cash, [21, 21, 15]);
  assert.throws(() => settle(b, [5], [5], 1, true));
  b.close(1);
  assert.deepEqual(b.best, [6, 6, 0]);
  assert.deepEqual(categories(b, [0, 0, 0])[4].values, [1, 1, 0]);
});
test('Q255 separate stakes, signed casino profit, fresh income, scheduled games and Duels', () => {
  const b = ledger();
  function put(reason, from, to, amount, stake = 0, principal = 0) {
    b.post({ id: String(b.entries.length), reason, from, to, amount, stake, principal });
  }
  put('casino', 0, null, 15, 15);
  put('duel', 0, 1, 2);
  put('credit', null, 0, 10, 5);
  put('refund', null, 0, 4);
  put('payout', null, 1, 40, 0, 20);
  put('capsule', null, 2, 15, 0, 5);
  put('walletSwap', 1, 2, 25);
  put('soloPrize', null, 1, 10);
  put('shop', 2, null, 10);
  settle(b, [1, 2, 3, 4, 5, 6], [1], 1, true);
  b.close(1);
  const d = categories(b, [0, 1, 0]);
  assert.deepEqual(
    d.map((x) => x.values),
    [
      [20, 0, 0],
      [-5, 0, 0],
      [16, 32, 35],
      [16, 32, 35],
      [1, 0, 0],
      [0, 1, 0],
    ],
  );
  assert.deepEqual(d[1].leaders, []);
});
test('Q256 no filler, no repeat, tied fallback only after unique categories', () => {
  const frame = { scores: [0, 2], coins: [15, 15] },
    members = [[1], [2, 3]];
  const d = data([[0, 1], [], [0], [0], [1]]);
  for (let limit = 0; limit <= 5; limit++) {
    const f = finish(frame, d, members, 2, limit);
    assert.equal(f.cards.length, Math.min(4, limit));
    assert.equal(f.cards.filter((x) => x.tied).length, Number(limit > 3));
    assert.equal(new Set(f.cards.map((x) => x.ix)).size, f.cards.length);
    assert.equal(
      f.final.scores.reduce((a, b) => a + b),
      2 + Math.min(4, limit),
    );
  }
  assert.throws(() => finish(frame, d, members, 2, 6));
  assert.deepEqual(frame.scores, [0, 2]);
});
test('first three cover all available unique groups and successive reveals preserve signed balances', () => {
  const d = data(Array.from({ length: 6 }, () => [1]));
  const c = finish({ scores: [2, 0], coins: [-8, -2] }, d, [[1], [2]], 9);
  assert.equal(new Set(c.cards.map((x) => x.ix >> 1)).size, 3);
  assert.deepEqual(
    c.cards.map((x) => x.after.top),
    [[0], [1], [1]],
  );
  assert.deepEqual(c.bonus, [0, 3]);
  assert.equal(c.death, null);
  assert.deepEqual(standings({ scores: [1, 1, 0], coins: [-2, -8, 99] }).rank, [0, 1, 2]);
});
test('all exact first-place ties nominate once including solos and any trio member', () => {
  const frame = { scores: [1, 1, 1, 1], coins: [-2, -2, -2, -3] },
    m = [[1], [2, 3], [4, 5, 6], [7, 8]];
  for (const p of m[2]) {
    const c = finish(frame, data([]), m, 8, 0, { representatives: [1, 3, p] });
    assert.deepEqual(
      c.death.nominees.map((n) => n.player),
      [1, 3, p],
    );
    assert.equal(c.order[0], c.death.victor.team);
    assert.equal(c.order.at(-1), 3);
  }
  assert.throws(() => finish(frame, data([]), m, 8, 0, { representatives: [2] }));
});
test('all layouts use both selection paths, 30 slots, rotating attendance, and a final all-player premium', () => {
  for (const layout of layouts) {
    const r = run(settings(layout, 'balanced', 1)),
      g = r.frames.filter((f) => f.mini).map((f) => f.mini);
    assert.equal(g.length, 40);
    assert.equal(g.filter((x) => x.selection === 'all').length, 24);
    assert.equal(new Set(g.map((x) => x.slot)).size, 30);
    assert.equal(new Set(g.map((x) => x.selection)).size, 3);
    for (const game of g) {
      assert.equal(game.coins, game.finale ? 6 : 4);
      assert.equal(game.people.length, game.selection === 'all' ? layout.players : r.book.cash.length);
      assert.deepEqual(game.sides.flat().sort(), game.people.slice().sort());
      if (game.selection !== 'all') game.people.forEach((p, i) => assert(r.book.members[i].includes(p)));
    }
    const last = g.at(-1);
    assert.equal(last.people.length, layout.players);
    for (const s of last.stats) {
      assert.equal(s.appearances, 24 + s.automatic + s.nominated);
      assert.equal(s.wins, g.filter((x) => x.winners.includes(s.player)).length);
    }
    assert.deepEqual(
      r.competition.checkpoints.map((x) => x.round),
      [10, 20, 30],
    );
    assert.deepEqual(
      r.competition.before.coins,
      r.competition.beforeFinalGame.coins.map((v, i) => v + (last.teams.includes(i) ? 6 : 0)),
    );
    assert.deepEqual(
      r.competition.data[5].values,
      r.book.members.map(
        (_, i) =>
          r.encounterLog.filter((x) => ['duel', 'challenge'].includes(x.kind) && x.winner === i).length,
      ),
    );
  }
});
test('trio nominations respect membership, automatic selection is separate and odd lengths replay', () => {
  const args = { rounds: 17 },
    r = lab(args),
    g = r.frames.find((f) => f.mini?.selection === 'nominated').mini;
  const member = r.book.members.at(-1)[2];
  const use = (p) => lab({ ...args, competition: { nominations: { [g.round]: { 4: p } } } });
  const v = use(member);
  assert.equal(v.frames[g.round * 5].mini.people[4], member);
  assert.throws(() => use(1));
  assert.deepEqual(replay(JSON.parse(JSON.stringify(v.record))).competition, v.competition);
  assert.throws(() => lab({ competition: { skills: [1] } }));
});
test('awards are secret during play and cannot feed back into the board or the final prize', () => {
  const [a, b, c] = [0, 3, 5].map((limit) => lab({ competition: { limit } }));
  assert.deepEqual(a.frames, c.frames);
  assert.deepEqual(a.book, c.book);
  assert.deepEqual(c.competition.cards.slice(0, 3), b.competition.cards);
  assert.equal(a.competition.cards.length, 0);
  assert.deepEqual(a.competition.before, c.competition.before);
  assert.equal(a.record.version, '39.5');
});
test('one team can abstain while other spectators still bet, or bypass the optional detour', () => {
  const a = lab({ competition: { abstain: [0] } }),
    b = lab({ competition: { skipDetour: [0] } });
  const slips = a.encounterLog.flatMap((e) => e.market?.slips ?? []);
  assert(slips.length && slips.every((s) => s.team !== 0));
  assert(!b.frames.some((f) => f.owner === 0 && f.visits.some((v) => v.type === 'casino')));
});
test('eleven-player turning points remain reproducible from plain settings', () => {
  const at = (seed) => lab({ trio: false, seed });
  const tie = at(50).competition;
  assert.deepEqual(tie.final.top, [4, 5]);
  assert.equal(tie.death.victor.player, 11);
  const swing = at(4).competition;
  assert.deepEqual(swing.before.top, [3]);
  assert.equal(swing.winner, 2);
  const short = lab({ trio: false, rounds: 10, seed: 26, competition: { limit: 5 } });
  assert.equal(short.competition.cards.length, 4);
  assert.deepEqual(
    short.competition.data.filter((x) => !x.leaders.length).map((x) => x.name),
    ['Casino Ace', 'Duelist'],
  );
});
test('each mixed strategy occupies each team once per rotation block', () => {
  const { strategies } = require('./policy.cjs');
  for (const d of layouts) {
    const block = strategies.map((_, i) => settings(d, 'mixed', 21, i).strategy);
    for (const team of block[0].keys())
      assert.deepEqual(new Set(block.map((row) => row[team])), new Set(strategies));
  }
});
