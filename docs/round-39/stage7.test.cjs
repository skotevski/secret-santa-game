'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { schedule, Ledger } = require('./foundation.cjs');
const { categories } = require('./competition.cjs');
const { sample, light, candidate, prices } = require('./seventh.cjs');
const { layouts, setup } = require('./trials.cjs');
const { Form } = require('./trial.cjs');
const { Betting } = require('./markets.cjs');
const { replay } = require('./match.cjs');
const { sensitivity } = require('./casino-check.cjs');
const d = { players: 11, trio: true, seed: 7, rounds: 40 };
test('Q365 B removes ticket, credit and casino receipts from both earnings categories only', () => {
  const b = new Ledger(schedule({ players: 4, rounds: 2, seed: 17 }), 15);
  const post = (reason, from, to, amount, stake = 0, principal = 0) =>
    b.post({ id: String(b.entries.length), reason, from, to, amount, stake, principal });
  post('casino', 0, null, 15, 15);
  post('duel', 0, 1, 5);
  post('credit', null, 0, 10, 5);
  post('ticket', null, 0, 5);
  post('casino', null, 0, 30, 15);
  post('game', null, 0, 4);
  b.close(1);
  post('bet', 0, null, 5, 5);
  post('payout', null, 0, 15, 0, 5);
  post('maturity', null, 0, 15, 0, 5);
  post('refund', null, 0, 3);
  post('walletSwap', 0, 1, 16);
  post('game', null, 1, 6);
  b.close(2);
  const before = JSON.stringify(b),
    old = categories(b, [0, 1]),
    now = categories(b, [0, 1], true);
  assert.deepEqual(
    now.map((d) => d.values),
    [
      [35, 0],
      [25, 0],
      [24, 27],
      [20, 22],
      [1, 1],
      [0, 1],
    ],
  );
  assert.deepEqual(old[2].values, [69, 27]);
  assert.deepEqual(old[3].values, [49, 22]);
  for (const ix of [0, 1, 4, 5]) assert.deepEqual(now[ix], old[ix]);
  assert.equal(JSON.stringify(b), before);
});
test('an exclusively casino-funded wallet wins neither earnings category', () => {
  const b = new Ledger(schedule(d), 15);
  b.post({ id: 'test', reason: 'casino', to: 0, amount: 20, stake: 10 });
  b.close(1);
  const a = categories(
    b,
    b.cash.map(() => 0),
    true,
  );
  assert.deepEqual(
    a.slice(0, 4).map((x) => x.leaders),
    [[0], [0], [], []],
  );
});
test('Stage 6 independent Option B result equals new scoring on every roster without affecting play', () => {
  for (const d of layouts) {
    const s = setup(d, 1701);
    const lab = { focus: s.focus, casino: 'large' };
    const a = sample(s, 40, lab, 'balanced', false),
      b = sample(s, 40, lab);
    assert.equal(a.record.version, '39.6');
    assert.equal(b.record.version, '39.7');
    assert.deepEqual(a.frames, b.frames);
    assert.deepEqual(a.book, b.book);
    assert.equal(sensitivity(a).separate, b.competition.winner);
  }
});
test('a replay cannot silently switch between Q255 and Q365', () => {
  const r = sample(d, 40, candidate);
  r.record.settings.competition.stage7 = false;
  assert.throws(() => replay(r.record), /mismatched award/);
});
test('luck results have no effect, and fractional shared credit reaches threshold after six games', () => {
  const h = new Form({ refine: light });
  h.observe([1, 2], [1], 4, 0.5);
  assert.equal(h.records.size, 0);
  for (let i = 0; i < 5; i++) h.observe([1, 2], [1, 2], 0, 0.5, true);
  assert.equal(h.rating(1, 0), 1);
  h.observe([1, 2], [1, 2], 0, 0.5, true);
  assert(h.rating(1, 0) > 1);
  assert.equal(h.rating(1, 1), 1);
  assert.equal(h.rating(1, 4), 1);
  const solo = new Form({ refine: prices.individual.refine });
  solo.observe([1, 2], [1, 2], 0, 0.5, true);
  assert.equal(solo.records.size, 0);
});
test('moderate and light estimates diverge only after evidence, without inspecting hidden profiles', () => {
  const a = new Form({ refine: light, profiles: ['casual', 'gamer'] }),
    b = new Form({ refine: prices.moderate.refine });
  for (const h of [a, b]) {
    h.observe([1, 2], [1], 0, 0.5);
    assert.equal(h.preview([[1], [2]], 0, 0.5, 2).forecast, 0.5);
    h.observe([1, 2], [1], 0, 0.5);
  }
  assert(a.rating(1, 0) > 1 && a.rating(1, 0) < b.rating(1, 0));
});
test('wait priority leaves explicit nominations intact and keeps the 60/40 split', () => {
  const r = sample(d, 40, candidate);
  const g = r.frames.filter((f) => f.mini).map((f) => f.mini);
  assert.equal(g.filter((x) => x.selection === 'all').length, 24);
  assert(g.at(-1).finale);
  const m = g.find((x) => x.selection === 'nominated'),
    p = r.book.members[4].find((id) => id !== m.people[4]);
  const copy = require('./match.cjs').run({
    ...d,
    competition: { stage7: true, lab: candidate, nominations: { [m.round]: { 4: p } } },
  });
  assert.equal(copy.frames[5 * m.round].mini.people[4], p);
});
test('trial stochastic rounding is frozen once at lock and separately replayable', () => {
  const b = new Ledger(schedule(d), 15),
    m = new Betting(b, 'key', 15, [0, 1]);
  m.quote = () => [1.75, 2.33, 3];
  let calls = 0;
  m.roundDraw = () => {
    calls++;
    return 0.25;
  };
  assert(m.edit({ player: 9, amount: 2, side: 0, ms: 1 }));
  assert.equal(m.view(9, 7000).warning, true);
  assert.equal(calls, 0);
  assert.equal(m.lock(10000)[0].gross, 3);
  assert.equal(m.settle(0)[0].paid, 3);
  assert.equal(calls, 1);
  assert.throws(() => m.settle(0));
  assert.equal(b.earned[4], 1);
  sample(d, 40, { ...candidate, randomRound: true }, 'balanced', true, true);
});
test('odd-length and short greybox replays close all rounds, preserve bag bounds and apply price overrides', () => {
  for (const [players, trio, rounds] of [
    [4, false, 10],
    [11, true, 35],
    [11, false, 31],
  ]) {
    const r = sample(
      { players, trio, seed: 25 },
      rounds,
      { ...candidate, rise: 1 },
      'selective',
      true,
      true,
    );
    assert.equal(r.star.ordinary, 15 + r.star.activation - 1);
    assert.equal(r.frames.at(-1).mini.coins, 6);
  }
});
