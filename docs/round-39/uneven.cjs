'use strict';
const { candidate, sample } = require('./seventh.cjs');
const { setup, layouts, group, add } = require('./trials.cjs');
for (const { players, trio } of layouts.filter((d) => [9, 11].includes(d.players))) {
  const out = {};
  for (let seed = 3001; seed <= 4000; seed++) {
    const s = setup({ players, trio }, seed);
    for (const mode of ['baseline', 'combined', 'team']) {
      const lab = mode === 'baseline' ? {} : { ...candidate };
      // Team as the limiting case. Keep the representative games intact.
      if (mode === 'team') lab.format = 'teamScored';
      const r = sample(s, 40, lab, 'balanced', mode !== 'baseline', seed === 3001);
      const a = group(out, mode),
        k = s.n - 1,
        c = r.competition;
      add(a, 'n');
      add(a, 'wins', +(c.winner === k));
      add(a, 'scheduled', c.data[4].values[k]);
      add(a, 'bonus', c.bonus[k]);
      add(
        a,
        'pairs',
        c.data[4].values.slice(0, k).reduce((x, y) => x + y),
      );
      add(
        a,
        'pairBonus',
        c.bonus.slice(0, k).reduce((x, y) => x + y),
      );
      add(group(a, 'seats'), r.calendar.order.indexOf(c.winner));
    }
  }
  console.log(JSON.stringify({ players, trio, out }));
}
