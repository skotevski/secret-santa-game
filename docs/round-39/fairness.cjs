'use strict';
const { trial, setup, add, group, layouts } = require('./trials.cjs');
const assert = require('node:assert/strict');
const modes = {
  mixed: {},
  moreTeam: { format: 'moreTeam' },
  representatives: { allShare: 0.4 },
  team: { model: 'team' },
  average: { format: 'average' },
  quota: { format: 'quota' },
};
for (const d of layouts) {
  const totals = {};
  for (let seed = 1101; seed <= 1400; seed++) {
    const s = setup(d, seed),
      k = s.n - 1;
    let control;
    for (const [mode, lab] of Object.entries(modes)) {
      const r = trial(s, lab, { competition: { lab, model: lab.model ?? 'mixed' } });
      const a = group(totals, mode),
        c = r.competition;
      control ??= r;
      if (mode === 'quota')
        assert.deepEqual(
          r.frames.filter((f) => f.mini).map((f) => f.mini.teams.length),
          control.frames.filter((f) => f.mini).map((f) => f.mini.teams.length),
        );
      add(a, 'matches');
      add(a, 'wins', +(c.winner === k));
      add(a, 'scheduled', c.data[4].values[k]);
      add(a, 'bonus', c.bonus[k]);
      add(
        a,
        'allWins',
        c.data[4].values.reduce((x, y) => x + y),
      );
      add(
        a,
        'supply',
        r.book.entries.reduce((x, e) => x + (e.reason === 'game' ? e.amount : 0), 0),
      );
      add(a, 'pre', +c.before.top.includes(k));
      add(group(a, 'seats'), r.calendar.order.indexOf(c.winner));
      add(group(a, 'team'), c.winner);
      const delta = Number(c.winner === k) - Number(control.competition.winner === k);
      add(a, 'discordant', Math.abs(delta));
      const stats = r.frames.at(-1).mini.stats;
      for (const x of stats) {
        const b = group(group(a, 'people'), r.book.members.find((m) => m.includes(x.player)).length);
        add(b, 'n');
        add(b, 'appearances', x.appearances);
        add(b, 'wait', x.longestGap);
        b.max = Math.max(b.max ?? 0, x.longestGap);
      }
    }
  }
  console.log(JSON.stringify({ players: d.players, trio: d.trio, totals }));
}
