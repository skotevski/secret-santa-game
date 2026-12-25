'use strict';
const { run } = require('./match.cjs');
const { layouts, settings } = require('./championship-study.cjs');
const { finish } = require('./competition.cjs');
// Keep the same scheduled selection, IDs and draws. Change all-player formats only.
for (const d of layouts.filter((d) => d.players % 2)) {
  const { players, trio } = d;
  const teams = trio ? players >> 1 : Math.ceil(players / 2);
  const row = { players, trio, teams, matches: 1000, pre: 0, wins: 0, scheduled: 0, pair: 0 };
  for (let seed = 101; seed <= 1100; seed++) {
    const r = run(settings(d, 'team', seed)),
      c = r.competition;
    row.pre += +(finish(r.frames.at(-1), c.data, r.book.members, seed, 0).winner === teams - 1);
    row.wins += +(c.winner === teams - 1);
    row.scheduled += c.data[4].values.at(-1);
    row.pair += c.data[4].values.slice(0, -1).reduce((a, b) => a + b);
  }
  console.log(JSON.stringify(row));
}
