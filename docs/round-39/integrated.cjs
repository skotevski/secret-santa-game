'use strict';
const assert = require('node:assert/strict');
const { candidate, sample, near, slow, quant, score } = require('./seventh.cjs');
const { layouts, setup, add, group, limits } = require('./trials.cjs');
const { settings } = require('./championship-study.cjs');
const { timeline, measure, variants } = require('./timing.cjs');
const { isRare } = require('./historical.cjs')(40);
function track(a, r) {
  const { book: b, competition: c, frames, calendar, record } = r,
    n = b.cash.length;
  const seed = record.settings.seed;
  const balances = b.cash.map(() => 15),
    start = b.cash.map(() => null),
    credit = balances.map(() => false);
  const earn = balances.map(() => 0),
    eligible = balances.map(() => 0);
  let first = 0;
  for (const e of b.entries) {
    if (e.from !== null) {
      const i = e.from;
      balances[i] -= e.amount;
      assert(balances[i] >= -10);
      if (balances[i] < 0 && start[i] === null) {
        assert.equal(e.reason, 'duel');
        start[i] = e.turn;
        add(a, 'episodes');
      }
    }
    if (e.reason === 'credit') {
      const i = e.from ?? e.to;
      assert(start[i] !== null && !credit[i]);
      credit[i] = true;
    }
    if (e.to !== null) {
      const i = e.to;
      balances[i] += e.amount;
      earn[i] += e.fresh;
      if (!['casino', 'ticket', 'credit'].includes(e.reason)) eligible[i] += e.fresh;
      if (start[i] !== null && balances[i] >= 0) {
        add(a, 'cleared');
        add(a, 'elapsed', e.turn - start[i]);
        start[i] = null;
        credit[i] = false;
      }
    }
    if (e.reason === 'star') first ||= e.round;
    if (e.reason === 'game') add(a, 'supply', e.amount);
  }
  assert.deepEqual(balances, b.cash);
  assert.deepEqual(b.earned, earn);
  assert.deepEqual(c.data[2].values, record.settings.competition.stage7 ? eligible : earn);
  if (first) {
    add(a, 'first', first);
    add(a, 'sold');
  }
  add(a, 'sales', r.star.activation - 1);
  add(a, 'n');
  add(a, 'ties', +!!c.death);
  add(group(a, 'seat'), calendar.order.indexOf(c.winner));
  add(group(a, 'team'), c.winner);
  for (const f of frames.slice(1)) {
    add(a, 'offers', f.starChecks.length);
    add(a, 'short', f.starChecks.filter((x) => x.short).length);
    if (f.mini) add(group(a, 'formats'), f.mini.format);
    for (const v of f.visits)
      if (v.type === 'casino') {
        add(a, 'casino');
        if (v.closing) {
          add(a, 'closing');
          add(a, 'starOffers', +v.offer);
          add(a, 'selected', +!!v.target);
          add(a, 'starWins', +(v.starChange > 0));
        }
      }
    for (const x of f.items)
      if (x.type === 'buy') {
        add(a, 'bought');
        if (isRare(x.id)) add(a, 'rare');
      }
  }
  const encounters = group(a, 'encounters');
  for (const e of r.encounterLog) add(encounters, e.kind);
  const stats = frames.at(-1).mini.stats;
  for (const m of b.members)
    for (const p of m) {
      const u = group(group(a, 'attendance'), m.length),
        v = stats[p - 1];
      add(u, 'people');
      add(u, 'games', v.appearances);
      add(u, 'automatic', v.automatic);
      add(u, 'nominated', v.nominated);
      add(u, 'long', +(v.longestGap >= 4));
      u.max = Math.max(u.max ?? 0, v.longestGap);
    }
  const mid = c.checkpoints[1].scores;
  const deficit = Math.max(...mid) - mid[c.winner];
  add(a, 'comeback', +(deficit > 0));
  add(a, 'deep', +(deficit >= 2));
  add(a, 'displaced', +(c.before.top.length === 1 && c.before.top[0] !== c.winner));
  add(a, 'sole', +(c.before.top.length === 1));
  const ex = group(a, 'examples');
  if (deficit >= 3) ex.rally ??= seed;
  if (b.cash.some((v) => v < 0)) ex.debt ??= seed;
  if (c.death) ex.tie ??= seed;
}
function compare(d, mode) {
  const rows = {},
    width = d.trio ? d.players >> 1 : Math.ceil(d.players / 2);
  if (mode === 'fair') {
    for (let seed = 2101; seed <= 2500; seed++) {
      const s = setup(d, seed);
      let control;
      for (const [id, lab] of Object.entries({
        baseline: {},
        awards: {},
        team: { format: 'moreTeam' },
        wait: { format: 'moreTeam', waitPriority: true },
        combined: candidate,
      })) {
        const r = sample(s, 40, lab, 'balanced', id !== 'baseline', seed === 2101);
        control ??= r;
        if (id === 'awards') {
          assert.deepEqual(control.book, r.book);
          assert.deepEqual(control.frames, r.frames);
        }
        const a = group(rows, id);
        track(a, r);
        a.bits = (a.bits ?? '') + Number(r.competition.winner === width - 1);
      }
    }
  }
  if (mode === 'presets') {
    for (const [id, rounds] of Object.entries({
      intro: 10,
      standard: 40,
      near: near[width],
      slow: slow[width],
      long: 60,
      reduced: 60,
    })) {
      const a = group(rows, id),
        times = [],
        slower = [],
        waits = {},
        optional = {};
      a.rounds = rounds;
      for (let seed = 2501; seed <= 2600; seed++) {
        const s = setup(d, seed);
        const r = sample(
          s,
          rounds,
          { ...candidate, rise: id === 'reduced' ? 1 : 2 },
          'balanced',
          true,
          seed === 2501,
        );
        track(a, r);
        const seg = timeline(r),
          normal = measure(seg, d.players),
          high = measure(seg, d.players, variants.slow);
        times.push(normal.clock);
        slower.push(high.clock);
        if (!a.longest || a.longest.seconds < normal.clock) a.longest = { seed, seconds: normal.clock };
        for (const m of r.book.members)
          for (const p of m) {
            (waits[m.length] ??= []).push(normal.max[p]);
            (optional[m.length] ??= []).push(normal.withBets[p]);
          }
        const caps = limits(r);
        for (const c of caps) {
          add(group(a, 'missing'), c.limit, +(c.cards.length < c.limit));
          add(group(a, 'flips'), c.limit, +(c.before.top.length === 1 && c.winner !== c.before.top[0]));
        }
      }
      const summary = (v) => ({
        median: quant(v, 0.5),
        p95: quant(v, 0.95),
        over: v.filter((x) => x > 7200).length,
      });
      a.time = summary(times);
      a.slow = summary(slower);
      for (const k in waits)
        group(a, 'idle')[k] = { required: summary(waits[k]), optional: summary(optional[k]) };
    }
  }
  if (mode === 'mixed') {
    for (const rounds of [10, 40, 60])
      for (let seed = 2601; seed <= 2650; seed++) {
        const s = setup(d, seed);
        const casinoTeams = Array.from(
          { length: width },
          (_, i) => ['large', 'normal', 'chase', 'rescue', 'pass', 'avoid'][(i + seed) % 6],
        );
        const bot = ['random', 'favorite', 'late', 'safe', 'dog'][seed % 5];
        const common = { form: true, focus: s.focus, profiles: s.roles, casinoTeams, bot };
        for (let rotation = 0; rotation < 8; rotation++) {
          const style = settings(d, 'mixed', seed, rotation).strategy;
          let base;
          for (const [id, lab] of Object.entries({
            baseline: { ...common, odds: 'live' },
            combined: { ...common, ...candidate },
          })) {
            const r = sample(s, rounds, lab, style, id === 'combined', seed === 2601 && rotation === 0);
            base ??= r;
            assert.equal(r.record.streams.dice.value, base.record.streams.dice.value);
            const a = group(group(rows, rounds), id);
            track(a, r);
            const outcomes = limits(r);
            for (const [i, name] of style.entries()) {
              for (const [cat, label] of [
                ['policy', name],
                ['casinoPolicy', casinoTeams[i]],
                ['bettor', i === s.focus ? bot : 'other'],
              ]) {
                const p = group(group(a, cat), label);
                add(p, 'n');
                for (const c of outcomes) add(p, 'wins' + c.limit, +(c.winner === i));
                if (cat === 'policy') add(group(p, 'seeds'), seed, +(i === r.competition.winner));
              }
            }
          }
        }
      }
  }
  return rows;
}
for (const { players, trio } of layouts) {
  const mode = process.argv[2];
  assert(['mixed', 'fair', 'presets'].includes(mode));
  console.log(JSON.stringify({ players, trio, rows: compare({ players, trio }, mode) }));
}
