'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { run, replay } = require('./match.cjs');
const { Form, offers, place } = require('./trial.cjs');
const { Inventory } = require('./inventory.cjs');
const { schedule, Ledger } = require('./foundation.cjs');
const { Betting } = require('./markets.cjs');
const { timeline, measure } = require('./timing.cjs');
const { sensitivity } = require('./casino-check.cjs');
const { casinoPolicy } = require('./risk.cjs');
const { trial, setup } = require('./trials.cjs');
const args = { players: 11, trio: true, rounds: 40, seed: 50 };
test('opt-in preserves the prior board, payouts, champion and random live bets under equal skill', () => {
  for (const trio of [true, false]) {
    const base = run({ ...args, trio, competition: {} });
    assert.equal(base.record.version, '39.5');
    for (const lab of [{}, { form: true, odds: 'live', bot: 'random', focus: 0 }]) {
      const r = run({ ...args, trio, competition: { lab } });
      assert.equal(r.record.version, '39.6');
      assert.deepEqual(r.book, base.book);
      assert.deepEqual(r.competition, base.competition);
      assert.deepEqual(r.pawns, base.pawns);
    }
  }
});
test('odds only read prior results, reset each game, distinguish categories and discount small samples', () => {
  const h = new Form({ profiles: ['gamer', 'casual'] }),
    p = () => h.preview([[1], [2]], 0, 0.5, 1);
  const first = p();
  assert.equal(first.forecast, 0.5);
  assert(first.actual > 0.5);
  assert.equal(h.preview([[1]], 1, 0.6, 1).forecast, 0.6);
  h.close(first, true);
  assert.equal(first.forecast, 0.5);
  assert(p().forecast > 0.5 && p().forecast < 0.65);
  assert(p().forecast > h.preview([[1], [2]], 1, 0.5, 2).forecast);
  assert.equal(new Form({}).preview([[1], [2]], 0, 0.5, 1).forecast, 0.5);
  assert.equal(
    h.preview(
      [
        [1, 2],
        [1, 2],
      ],
      0,
      0.5,
      1,
    ).forecast,
    0.5,
  );
});
test('an unrelated 3x special cannot trigger late bets at even main prices', () => {
  const m = new Betting(new Ledger(schedule({ ...args }), 15), 'test', 15, [0, 1], true);
  assert.deepEqual(m.odds(), [2, 2, 3]);
  for (const bot of ['late', 'coordinated', 'early'])
    assert.equal(place({ bot, player: 5, side: 0, amount: 2, ms: 9997 }, m, {}), null);
  assert.equal(m.slips.size, 0);
});
test('coordinated cancellation can move a live quote, flat and performance quotes resist it', () => {
  for (const model of ['live', 'hybrid', 'fixed', 'performance']) {
    const b = new Ledger(schedule(args), 15),
      m = new Betting(b, 'q', 15, [0, 1]);
    m.quote = (pool) => offers(model, pool, 0.6);
    assert(m.edit({ player: 5, amount: 6, side: 0, ms: 1 }));
    const quote = m.view(7, 9996).odds[1];
    assert(m.edit({ player: 7, amount: 2, side: 1, ms: 9997 }));
    assert(m.edit({ player: 5, amount: 0, side: 0, ms: 9999 }));
    const locked = m.lock(10000);
    assert.equal(locked.length, 1);
    assert.equal(quote > m.odds()[1], ['live', 'hybrid'].includes(model));
    m.settle(1);
    assert.equal(b.cash[2], 15);
    assert.equal(b.holds.size, 0);
  }
});
test('three teammates can edit at the deadline without creating funds or duplicate revenue', () => {
  const b = new Ledger(schedule(args), 15),
    m = new Betting(b, 'trio', 15, [0]);
  for (const p of [9, 10]) assert(m.edit({ player: p, amount: 6, side: 0, ms: 9997 }));
  assert(!m.edit({ player: 11, amount: 6, side: 1, ms: 9997 }));
  assert(m.edit({ player: 11, amount: 3, side: 1, ms: 9998 }));
  assert.equal(b.available(4), 0);
  assert(!m.edit({ player: 11, amount: 0, side: 1, ms: 10000 }));
  m.lock(10000);
  m.settle(1);
  assert.equal(b.held[4], 0);
  assert.throws(() => m.settle(1));
});
test('every pricing model replays without access to hidden profiles by the betting policy', () => {
  const s = setup(args, 1502);
  for (const odds of ['performance', 'hybrid', 'prior', 'fixed', 'live']) {
    const r = trial(s, { form: true, profiles: s.roles, focus: s.focus, odds, bot: 'favorite' });
    assert.deepEqual(replay(JSON.parse(JSON.stringify(r.record))).book, r.book);
    assert.equal(r.predictions.length, r.encounterLog.filter((x) => x.market).length);
  }
});
test('100 transfers across trio controllers conserve cash, credit and item count', () => {
  const plan = schedule(args),
    book = new Ledger(plan, 15),
    bags = plan.byPawn.map(() => []);
  bags[8] = [17];
  const inv = new Inventory(plan, book, bags, args.seed);
  inv.begin(plan.moves[4][0]);
  for (let i = 0; i < 100; i++) {
    const from = 8 + (i % 2);
    assert(inv.send({ from, slot: 0, actor: inv.rights.bags[from] }));
  }
  assert.deepEqual(inv.packs.flat(), [17]);
  assert.equal(book.entries.length, 0);
  assert.equal(book.cash[4], 15);
  assert.equal(book.earned[4], 0);
});
test('casino diagnostic leaves official scores, prices and eligibility untouched', () => {
  const r = run({ ...args, competition: { lab: { focus: 2, casino: 'large' } } });
  const before = structuredClone(r.competition);
  assert.equal(sensitivity(r).official, r.competition.winner);
  assert.deepEqual(r.competition, before);
  const h = require('./historical.cjs')(40);
  for (const policy of ['normal', 'late', 'volume', 'large', 'small', 'chase', 'stars']) {
    const visit = casinoPolicy(h, policy, () => 0.95, 3, 0, 35, 0, true, 40);
    assert.equal(visit.bets[0].stake, 3);
    assert.equal(visit.after, 0);
  }
});
test('five-second handoff is counted exactly once and accepted bets only reduce gaps', () => {
  const r = run({ ...args, competition: {} }),
    segments = timeline(r),
    a = measure(segments, 11),
    b = measure(segments, 11, { handoff: 5 });
  assert.equal(b.clock - a.clock, 3 * 200);
  assert.equal(measure(segments, 11, { play: 45 }).clock - a.clock, 15 * 40);
  assert.equal(measure(segments, 11, { ready: 11 }).clock - a.clock, 5 * 40);
  assert(a.withBets.every((x, i) => x <= a.max[i]));
});
test('equal prize supply control matches every round including the premium', () => {
  const a = run({ ...args, competition: {} }),
    b = run({ ...args, competition: { lab: { format: 'quota' } } });
  const prizes = (r) =>
    r.book.entries.filter((e) => e.reason === 'game').map((e) => [e.round, e.amount]);
  assert.deepEqual(prizes(a), prizes(b));
});
