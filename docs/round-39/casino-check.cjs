'use strict';
const { trial, setup, add, group, layouts } = require('./trials.cjs');
const { finish } = require('./competition.cjs');
const assert = require('node:assert/strict');
// Offline sensitivity only. Leave the ledger, official ceremony and bot behaviour unchanged.
function sensitivity(r) {
  const c = r.competition,
    book = r.book;
  const income = book.cash.map(() => Array(book.round).fill(0));
  for (const e of book.entries)
    if (e.fresh && !['casino', 'credit', 'ticket'].includes(e.reason)) income[e.to][e.round] += e.fresh;
  const alternative = c.data.slice();
  for (const ix of [2, 3]) {
    const values = income.map((v) => (ix === 2 ? v.reduce((s, x) => s + x) : Math.max(...v))),
      high = Math.max(...values);
    alternative[ix] = {
      name: c.data[ix].name,
      values,
      leaders: values.flatMap((v, i) => (v === high && v > 0 ? [i] : [])),
    };
  }
  const omit = (d) => d.map((x, i) => (i ? x : { ...x, leaders: [] }));
  const award = (d) => finish(r.frames.at(-1), d, book.members, r.record.settings.seed, 3).winner;
  return {
    official: c.winner,
    noRoller: award(omit(c.data)),
    separate: award(alternative),
    both: award(omit(alternative)),
  };
}
if (require.main === module)
  for (const layout of layouts) {
    const out = {};
    for (let seed = 1701; seed <= 1800; seed++) {
      const s = setup(layout, seed),
        focus = s.focus;
      for (const mode of ['normal', 'avoid', 'large', 'chase', 'allLarge', 'normalVsLarge']) {
        const lab = {
          focus,
          casino: mode === 'normalVsLarge' ? 'normal' : mode === 'allLarge' ? 'large' : mode,
          otherCasino: ['allLarge', 'normalVsLarge'].includes(mode) ? 'large' : 'normal',
        };
        const r = trial(s, lab),
          a = group(out, mode);
        for (const [k, winner] of Object.entries(sensitivity(r))) {
          a[k] = (a[k] ?? '') + Number(winner === focus);
        }
        add(a, 'attack', r.itemLog.filter((e) => e.type === 'attack' && e.target >> 1 === focus).length);
        assert.equal(r.book.holds.size, 0);
      }
    }
    console.log(JSON.stringify({ players: layout.players, trio: layout.trio, out }));
  }
module.exports = { sensitivity };
