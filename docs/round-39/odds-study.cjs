'use strict';
const { trial, setup, limits, compare, add, group, layouts } = require('./trials.cjs');
const assert = require('node:assert/strict');
const models = ['live', 'performance', 'hybrid', 'fixed', 'prior', 'off'];
const bots = [
  'random',
  'favorite',
  'dog',
  'safe',
  'early',
  'late',
  'coordinated',
  'value',
  'partner',
  'throw',
  'reversal',
];
function forecast(row, q, p, truth) {
  add(row, 'n');
  add(row, 'predicted', p);
  add(row, 'wins', +q.win);
  add(row, 'brier', (p - Number(q.win)) ** 2);
  add(row, 'squaredError', (p - truth) ** 2);
}
for (const layout of layouts) {
  const { players, trio } = layout;
  if ((process.argv[2] === 'small' && players >= 5) || (process.argv[2] === 'large' && players < 5))
    continue;
  const out = {};
  for (let seed = 1501; seed <= 1600; seed++) {
    const s = setup(layout, seed),
      { focus, partner, roles } = s;
    let ref;
    for (const odds of models) {
      let base, partners;
      for (const mode of odds === 'off' ? ['random'] : bots) {
        const lab = {
          form: true,
          profiles: roles,
          odds,
          focus,
          partner,
          bot: mode === 'throw' ? 'partner' : mode === 'reversal' ? 'random' : mode,
        };
        if (mode === 'throw') lab.thrower = partner;
        if (mode === 'reversal') lab.reversal = true;
        const r = trial(s, lab, { betting: odds !== 'off' }),
          row = group(group(out, odds), mode);
        const results = limits(r);
        base ??= r.competition;
        ref ??= base;
        compare(row, focus, results, mode === 'random' ? ref : base);
        row.winBits = (row.winBits ?? '') + Number(r.competition.winner === focus);
        add(row, 'partnerWins', +(r.competition.winner === partner));
        add(row, 'anyWin', +[partner, focus].includes(r.competition.winner));
        const cohort = group(group(row, 'sizes'), r.book.members[focus].length);
        add(cohort, 'n');
        let net = 0,
          stake = 0,
          other = 0;
        const events = r.encounterLog.filter((e) => ['solo', 'duel', 'challenge'].includes(e.kind));
        assert.equal(events.length, r.predictions.length);
        for (const [j, e] of events.entries()) {
          const q = r.predictions[j],
            m = e.market;
          assert.equal(q.win, e.kind === 'solo' ? e.win : e.winner === e.team);
          if (!m) continue;
          assert.equal(m.forecast, q.forecast);
          add(row, 'markets');
          add(row, 'eligible', m.eligible.length);
          add(row, 'rejected', m.rejected);
          if (m.eligible.some((x) => x.team === focus)) add(row, 'opportunities');
          for (const x of m.slips) {
            add(row, 'risk', x.amount);
            add(row, 'net', x.paid - x.amount);
            if (x.team === partner) other += x.paid - x.amount;
            if (x.team !== focus) continue;
            stake += x.amount;
            net += x.paid - x.amount;
            add(row, 'placed');
            add(row, 'fresh', Math.max(0, x.paid - x.amount));
          }
          if (mode === 'random' || mode === 'reversal') {
            const [a, b] = m.locked,
              p = b / (a + b);
            const spread = group(row, 'calibration');
            for (const k of [
              'all',
              e.kind,
              q.round <= 10 ? 'early' : q.round <= 20 ? 'middle' : 'last',
              p < 0.45 ? 'low' : p <= 0.55 ? 'even' : 'high',
            ]) {
              forecast(group(spread, k), q, p, q.actual);
            }
            forecast(group(spread, 'prior'), q, q.prior, q.actual);
            forecast(group(spread, 'form'), q, q.forecast, q.actual);
          }
        }
        add(row, 'stake', stake);
        add(row, 'profit', net);
        add(row, 'partnerNet', other);
        add(row, 'lostCash', +(net < 0));
        add(cohort, 'profit', net);
        add(cohort, 'stake', stake);
        if (odds === 'fixed' && ['late', 'early', 'coordinated'].includes(mode)) assert.equal(stake, 0);
        if (mode === 'partner') partners = { net, other };
        if (mode === 'throw') add(row, 'collusionDelta', net + other - partners.net - partners.other);
        if (!row.best || net > row.best.net) row.best = { seed, net, stake, focus };
      }
    }
  }
  console.log(JSON.stringify({ players, trio, out }));
}
