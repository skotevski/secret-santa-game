'use strict';
// Score every alternative on the same held-out contest outcomes. Never change
// the wallet or the game based on the shadow predictions.
const assert = require('node:assert/strict');
const { Form } = require('./trial.cjs');
const { sample, candidate, prices } = require('./seventh.cjs');
const { layouts, setup, add, group } = require('./trials.cjs');
function check(a, q, p) {
  add(a, 'n');
  add(a, 'brier', (p - Number(q.win)) ** 2);
  add(a, 'probability', p);
  add(a, 'observed', Number(q.win));
  add(a, 'actual', q.actual);
  add(a, 'error', (p - q.actual) ** 2);
  add(a, 'affected', +(Math.abs(p - q.prior) > 1e-7));
}
for (const { players, trio } of layouts) {
  const rows = {};
  for (let seed = 2701; seed <= 2800; seed++) {
    const s = setup({ players, trio }, seed);
    for (const reversal of [false, true]) {
      const stats = group(rows, reversal ? 'changing' : 'stable');
      const r = sample(
        s,
        40,
        { ...candidate, profiles: s.roles, reversal },
        'balanced',
        true,
        seed === 2701,
      );
      const forms = Object.entries(prices)
        .filter(([k]) => !['live', 'randomRound'].includes(k))
        .map(([id, o]) => [id, new Form({ ...o, profiles: s.roles, reversal })]);
      const turns = r.encounterLog.filter((e) => e.market).map((e) => e.turn);
      let j = 0;
      for (const [t, f] of r.frames.entries()) {
        while (turns[j] === t) {
          const q = r.predictions[j++];
          for (const [id, form] of forms) {
            const prediction = form.preview(q.lineups, q.category, q.prior, q.round);
            const p = id === 'prior' ? q.prior : prediction.forecast;
            if (id === 'light') assert.equal(p, q.forecast);
            const a = group(stats, id);
            check(a, q, p);
            for (const key of [
              q.round <= 10 ? 'early' : q.round > 20 ? 'last' : 'mid',
              q.lineups[1] ? 'duel' : 'solo',
            ])
              check(group(a, key), q, p);
            if (q.lineups[0].length === 1)
              check(group(group(a, 'profiles'), s.roles[q.lineups[0][0] - 1]), q, p);
            const delta = (p - Number(q.win)) ** 2 - (q.prior - Number(q.win)) ** 2;
            const b = group(group(a, 'seeds'), seed);
            add(b, 'delta', delta);
            add(b, 'n');
            form.close(prediction, q.win);
          }
        }
        if (f.mini)
          for (const [, form] of forms) {
            const m = f.mini;
            form.observe(
              m.people,
              m.winners,
              m.category,
              1 / m.sides.length,
              m.sides.some((x) => x.length > 1),
            );
          }
      }
      assert.equal(j, r.predictions.length);
    }
  }
  console.log(JSON.stringify({ players, trio, rows }));
}
