'use strict';
const assert = require('node:assert/strict');
const { run } = require('./match.cjs');
const { layouts } = require('./championship-study.cjs');
const { finish } = require('./competition.cjs');
const { timeline, measure, variants } = require('./timing.cjs');
const quant = (a, p) => a.slice().sort((a, b) => a - b)[Math.ceil(p * a.length) - 1];
const summary = (a) => ({
  n: a.length,
  p50: quant(a, 0.5),
  p90: quant(a, 0.9),
  p95: quant(a, 0.95),
  over: a.filter((x) => x > 7200).length,
});
for (const { players, trio } of layouts) {
  const width = trio ? players >> 1 : Math.ceil(players / 2);
  const preset = [0, 0, 52, 44, 40, 34, 30][width];
  const extra = process.argv[2] === 'extra';
  const grid = extra
    ? [[], [], [56, 58], [42, 48], [36, 38], [32, 36], [26, 28, 32]][width]
    : [10, 20, 30, 40, 50, 60, preset];
  for (const rounds of new Set(grid)) {
    const limits = Array.from({ length: 6 }, () => ({
      changed: 0,
      missing: 0,
      stack: 0,
      given: 0,
      sole: 0,
      lost: 0,
      sweep: 0,
      margin: 0,
      erased: 0,
    }));
    const removed = Array(8).fill(0),
      lengths = {},
      idle = {},
      times = [];
    const row = {
      players,
      trio,
      width,
      preset,
      rounds,
      limits,
      removed,
      paired: 0,
      casinoIncome: 0,
      sales: 0,
    };
    for (let seed = 1; seed <= 100; seed++) {
      const r = run({ players, trio, rounds, seed, competition: {} });
      const c = r.competition,
        board = r.frames.at(-1);
      row.sales += r.star.activation - 1;
      const award = (k, data = c.data) => finish(board, data, r.book.members, seed, k);
      const base = award(0);
      for (const [k, a] of limits.entries()) {
        const test = award(k);
        if (k === 3) assert.equal(c.winner, test.winner);
        a.changed += +(test.winner !== base.winner);
        a.missing += +(test.cards.length < k);
        a.given += test.cards.length;
        a.stack += +(Math.max(...test.bonus) > 1);
        a.sweep += +(k > 0 && Math.max(...test.bonus) === k);
        if (c.before.top.length === 1) {
          a.sole++;
          a.lost += +(base.winner !== test.winner);
        }
        if (c.before.scores[base.winner] - c.before.scores[c.before.rank[1]] >= 2) {
          a.margin++;
          a.erased += +(test.winner !== base.winner);
        }
      }
      if (rounds === 40) {
        for (let j = 0; j < 8; j++) {
          const data = c.data.map((d, i) =>
            (j === 6 ? i < 2 : j === 7 ? i === 2 || i === 3 : j === i) ? { ...d, leaders: [] } : d,
          );
          removed[j] += +(award(3, data).winner !== c.winner);
        }
        const wagers = c.cards.filter((x) => x.ix < 2),
          income = c.cards.filter((x) => x.ix >= 2 && x.ix < 4);
        if (wagers.length && income.length) {
          row.paired++;
          row.casinoIncome += +wagers.some((x) => income.some((y) => y.winner === x.winner));
        }
      }
      const segments = timeline(r);
      for (const [key, config] of Object.entries(variants)) {
        const z = measure(segments, players, config);
        (lengths[key] ??= []).push(z.clock);
        if (key === 'standard') {
          for (const m of r.book.members)
            for (const p of m) {
              const a = (idle[m.length] ??= { required: [], optional: [] });
              a.required.push(z.max[p]);
              a.optional.push(z.withBets[p]);
            }
          times.push({ seed, clock: z.clock, wait: Math.max(...z.max) });
        }
      }
    }
    for (const key in idle) for (const type in idle[key]) idle[key][type] = summary(idle[key][type]);
    for (const key in lengths) lengths[key] = summary(lengths[key]);
    console.log(
      JSON.stringify({
        ...row,
        idle,
        lengths,
        slowest: times.sort((a, b) => b.clock - a.clock)[0],
        longest: times.sort((a, b) => b.wait - a.wait)[0],
      }),
    );
  }
}
