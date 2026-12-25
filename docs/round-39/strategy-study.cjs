'use strict';
const assert = require('node:assert/strict');
const { trial, setup, limits, compare, add, group, layouts } = require('./trials.cjs');
const { profiles } = require('./trial.cjs');
const { finish } = require('./competition.cjs');
const family = process.argv[2];
const modes = {
  casino: [
    'normal',
    'avoid',
    'rescue',
    'pass',
    'seek',
    'small',
    'large',
    'chase',
    'volume',
    'late',
    'stars',
  ],
  pressure: [
    'normal',
    'race',
    'camp',
    'pile',
    'boss',
    'hoard',
    'credit',
    'casual',
    'aggressive',
    'selective',
    'mixed',
  ],
  skills: [
    'general',
    ...Object.keys(profiles).filter((k) => k !== 'general'),
    'blend',
    'specialists',
    'social',
  ],
}[family];
assert(modes);
for (const d of layouts) {
  const out = {};
  for (let seed = 1501; seed <= 1600; seed++) {
    const s = setup(d, seed),
      { focus: k, n } = s;
    let base;
    for (const mode of modes) {
      const lab = { focus: k },
        options = {};
      if (family === 'casino') lab.casino = mode;
      if (family === 'pressure') {
        lab.stress = mode;
        const style = { casual: 'opportunistic', aggressive: 'aggressive', selective: 'selective' }[
          mode
        ];
        const styles = ['aggressive', 'movement', 'selective', 'opportunistic', 'support', 'saver'];
        options.strategy = Array.from({ length: n }, (_, i) =>
          mode === 'mixed' ? styles[(i + seed) % 6] : i === k && style ? style : 'balanced',
        );
        if (mode === 'mixed') {
          lab.profiles = s.roles;
          lab.form = true;
        }
      }
      if (family === 'skills') {
        lab.form = true;
        lab.profiles = s.roles.map((name, i) => {
          const own = Math.min(i >> 1, n - 1) === k;
          if (mode === 'blend') return name;
          if (mode === 'specialists')
            return ['gamer', 'thinker', 'observer', 'communicator'][(i + seed) % 4];
          if (mode === 'social') return own ? 'communicator' : name;
          return own ? mode : 'general';
        });
      }
      const r = trial(s, lab, options),
        c = r.competition,
        board = r.frames.at(-1),
        a = group(out, mode);
      base ??= c;
      compare(a, k, limits(r), base);
      a.bits = (a.bits ?? '') + Number(c.winner === k);
      const bySize = group(group(a, 'sizes'), r.book.members[k].length);
      add(bySize, 'n');
      add(bySize, 'wins', +(c.winner === k));
      const awards = c.cards.filter((d) => d.winner === k);
      for (let i = 0; i < 6; i++) add(a, 'aw' + i, +awards.some((x) => x.ix === i));
      if (family === 'casino') {
        // Leave one category or one group out and reselect using the original rules.
        for (let j = 0; j < 8; j++) {
          const data = c.data.map((d, i) =>
            (j === 6 ? i < 2 : j === 7 ? i === 2 || i === 3 : j === i) ? { ...d, leaders: [] } : d,
          );
          add(a, 'without' + j, +(finish(board, data, r.book.members, seed).winner === k));
        }
      }
      const stats = board.mini.stats;
      for (const p of r.book.members[k]) {
        const name = lab.profiles?.[p - 1] ?? 'general',
          g = group(group(a, 'types'), name);
        add(g, 'people');
        add(g, 'appearances', stats[p - 1].appearances);
        add(g, 'wins', stats[p - 1].wins);
        add(g, 'champion', +(c.winner === k));
      }
      for (const [i, key] of ['stake', 'profit', 'fresh', 'best', 'scheduled', 'duels'].entries())
        add(a, key, c.data[i].values[k]);
      const visits = r.frames
        .filter((f) => f.owner === k)
        .flatMap((f) => f.visits)
        .filter((v) => v.type === 'casino');
      add(a, 'visits', visits.length);
      add(
        a,
        'bets',
        visits.reduce((x, v) => x + v.bets.length, 0),
      );
      add(a, 'starOffers', visits.filter((v) => v.offer).length);
      add(a, 'starSessions', visits.filter((v) => v.target).length);
      add(
        a,
        'starDelta',
        visits.reduce((x, v) => x + v.starChange, 0),
      );
      add(a, 'sends', r.itemLog.filter((x) => x.type === 'send' && x.team === k).length);
      add(a, 'used', r.itemLog.filter((x) => x.type === 'use' && x.team === k).length);
      const targets = r.itemLog.filter((x) => x.type === 'attack' && x.target >> 1 === k);
      add(a, 'attacks', targets.length);
      add(a, 'repeat', +targets.some((x, j) => j && x.turn - targets[j - 1].turn <= n));
      add(a, 'boss', r.encounterLog.filter((e) => e.team === k && e.kind === 'boss').length);
      add(a, 'challenged', r.encounterLog.filter((e) => e.rival === k).length);
      const checks = r.frames.filter((f) => f.owner === k).flatMap((f) => f.starChecks);
      add(a, 'offers', checks.length);
      add(a, 'short', checks.filter((x) => x.short).length);
      let cash = 15,
        start = null,
        credit = false;
      for (const e of r.book.entries) {
        if (e.from !== k && e.to !== k) continue;
        cash += e.to === k ? e.amount : -e.amount;
        if (cash < 0 && start === null) {
          assert.equal(e.reason, 'duel');
          start = e.turn;
          add(a, 'debt');
        }
        if (e.reason === 'credit') {
          assert(!credit && start !== null);
          credit = true;
          add(a, 'credits');
          add(a, 'creditNet', e.to === k ? e.amount : -e.amount);
        }
        if (cash >= 0 && start !== null) {
          add(a, 'recovered');
          add(a, 'moves', e.turn - start);
          start = null;
          credit = false;
        }
        if (e.reason === 'star') add(a, 'sales');
      }
      assert.equal(cash, r.book.cash[k]);
      const ex = group(a, 'examples');
      for (const [name, score] of Object.entries({
        stake: c.data[0].values[k],
        attacks: targets.length,
        profit: c.data[1].values[k],
        endDebt: -cash,
      })) {
        if (score > (ex[name]?.score ?? 0))
          ex[name] = { seed, k, score, win: c.winner === k, bonus: c.bonus[k] };
      }
    }
  }
  console.log(JSON.stringify({ players: d.players, trio: d.trio, out }));
}
