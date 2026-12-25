'use strict';
const { run } = require('./match.cjs');
const { settings, layouts } = require('./championship-study.cjs');
const { names, finish } = require('./competition.cjs');
const assert = require('node:assert/strict');
for (const d of layouts.filter((d) => d.players % 2)) {
  const { players, trio } = d;
  const n = trio ? players >> 1 : Math.ceil(players / 2);
  const row = {
    players,
    trio,
    teams: n,
    matches: 1000,
    pre: 0,
    wins: 0,
    scheduled: 0,
    pair: 0,
    awards: 0,
    pairAwards: 0,
    bySeat: Array(n).fill(0),
  };
  for (let seed = 101; seed <= 1100; seed++) {
    const r = run(settings(d, 'balanced', seed)),
      c = r.competition;
    row.pre += +(finish(r.frames.at(-1), c.data, r.book.members, seed, 0).winner === n - 1);
    row.wins += +(c.winner === n - 1);
    row.bySeat[r.calendar.order.indexOf(c.winner)]++;
    row.scheduled += c.data[4].values.at(-1);
    row.pair += c.data[4].values.slice(0, -1).reduce((a, b) => a + b);
    row.awards += c.bonus.at(-1);
    row.pairAwards += c.bonus.slice(0, -1).reduce((a, b) => a + b);
  }
  console.log(JSON.stringify(row));
}
for (const mode of ['balanced', 'abstain', 'skip']) {
  const row = {
    mode,
    wins: 0,
    before: 0,
    starPurchases: 0,
    cash: 0,
    casinoProfit: 0,
    casinoStake: 0,
    betProfit: 0,
    betFresh: 0,
    income: 0,
    awards: Object.fromEntries(names.map((name) => [name, 0])),
  };
  for (const layout of layouts)
    for (let seed = 1; seed <= 100; seed++) {
      const r = run(settings(layout, mode, seed)),
        c = r.competition;
      const i = (seed - 1) % r.book.members.length;
      row.wins += +(i === c.winner);
      row.before += +(i === finish(r.frames.at(-1), c.data, r.book.members, seed, 0).winner);
      row.cash += r.book.cash[i];
      row.income += r.book.earned[i];
      row.casinoProfit += c.data[1].values[i];
      row.casinoStake += c.data[0].values[i];
      for (const e of r.book.entries) {
        if (e.reason === 'star' && e.from === i) row.starPurchases++;
        if (e.reason === 'bet' && e.from === i) row.betProfit -= e.amount;
        if (e.reason === 'payout' && e.to === i) {
          row.betProfit += e.amount;
          row.betFresh += e.fresh;
        }
      }
      for (const card of c.cards) if (card.winner === i) row.awards[card.name]++;
    }
  if (mode === 'abstain') assert.equal(row.betFresh, 0);
  console.log(JSON.stringify(row));
}
