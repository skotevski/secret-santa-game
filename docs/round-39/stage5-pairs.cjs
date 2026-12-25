'use strict';
const assert = require('node:assert/strict');
const { run } = require('./match.cjs');
const { controls, settings } = require('./championship-study.cjs');
const { categories, finish } = require('./competition.cjs');
for (const control of controls) {
  const { players, trio, strategy } = control;
  const row = {
    players,
    trio,
    strategy,
    base: 0,
    sales: 0,
    fewer: 0,
    same: 0,
    more: 0,
    leaderChanged: 0,
    winnerChanged: 0,
    stage4Flips: 0,
    stage4Sole: 0,
    prizeDelta: 0,
  };
  for (let seed = 1; seed <= 100; seed++) {
    const options = settings(control, strategy, seed);
    const a = run({ ...options, competition: null, encounters: true }),
      b = run(options);
    const before = finish(a.frames.at(-1), categories(a.book, a.duelWins), a.book.members, seed);
    assert.deepEqual(a.calendar.order, b.calendar.order);
    assert.deepEqual(
      a.frames.map((f) => f.die),
      b.frames.map((f) => f.die),
    );
    const delta = b.star.activation - a.star.activation;
    row.base += a.star.activation - 1;
    row.sales += b.star.activation - 1;
    row[delta < 0 ? 'fewer' : delta > 0 ? 'more' : 'same']++;
    row.leaderChanged += +!before.before.top.some((t) => b.competition.before.top.includes(t));
    row.winnerChanged += +(before.winner !== b.competition.winner);
    if (before.before.top.length === 1) {
      row.stage4Sole++;
      row.stage4Flips += +(before.winner !== before.before.top[0]);
    }
    row.prizeDelta +=
      b.book.entries.filter((e) => e.reason === 'game').reduce((t, e) => t + e.amount, 0) - 162;
  }
  assert.equal(row.base, control.full.sales);
  console.log(JSON.stringify(row));
}
