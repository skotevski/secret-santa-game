'use strict';
const fs = require('node:fs'),
  assert = require('node:assert/strict');
const read = (k) =>
  fs
    .readFileSync(require.resolve('./stage6-' + k + '.jsonl'), 'utf8')
    .trim()
    .split('\n')
    .map(JSON.parse);
function sum(a) {
  const target = {};
  for (const r of a)
    for (const [k, v] of Object.entries(r)) {
      if (typeof v === 'number') target[k] = (target[k] ?? 0) + v;
      else if (v && typeof v === 'object' && !Array.isArray(v) && !['examples', 'best'].includes(k))
        target[k] = sum([target[k] ?? {}, v]);
    }
  return target;
}
const pct = (x, n) => (n ? ((100 * x) / n).toFixed(1) + '%' : '—');
const avg = (x, n) => (n ? (x / n).toFixed(2) : '—');
const label = (d) => d.players + (d.trio ? ' trio' : d.players % 2 ? ' solo' : '');
const line = (...v) => console.log('| ' + v.join(' | ') + ' |');
const title = (s, c) => {
  console.log('\n## ' + s + '\n');
  line(...c.split('|'));
  line(...c.split('|').map(() => '---'));
};
const count = (bits) => [...bits].filter((x) => x === '1').length;
function ci(rows, fn) {
  const d = Array.from({ length: 100 }, (_, i) => rows.reduce((n, r) => n + fn(r, i), 0) / rows.length);
  const mean = d.reduce((a, b) => a + b) / 100;
  const e = 1.96 * Math.sqrt(d.reduce((n, x) => n + (x - mean) ** 2, 0) / 9900);
  return [mean - e, mean + e].map((x) => (100 * x).toFixed(1)).join(' to ');
}
const aggregate = (k) => {
  const rows = read(k);
  assert.equal(rows.length, 12);
  return sum(rows.map((r) => r.out));
};
const fair = read('fairness'),
  casino = aggregate('casino'),
  confirm = read('confirm'),
  bet = aggregate('betting'),
  skills = aggregate('skills'),
  stress = aggregate('pressure');
const lengths = read('lengths').concat(read('presets')),
  at = (n) => lengths.filter((d) => d.rounds === n);
assert.equal(fair.length, 12);
assert.equal(confirm.length, 12);
assert.equal(lengths.length, 105);
console.log(
  '# Stage 6 comparison tables\n\n[Summary, simulation assumptions and commands](STAGE-6.md). Team win shares include sudden death. Unless specified, runs use 40 rounds and three awards. Approximate 95% ranges in points compare paired wins, grouping repeated layouts by seed.',
);
title(
  '1 · Team size and scoring, 300 matches per cell',
  'Roster|Equal|Stage 5 mix|More team|More reps|Team only|Average|Same prize count|Payout per game, mix / team|Opening seat wins in mix',
);
for (const d of fair) {
  const n = d.trio ? d.players >> 1 : Math.ceil(d.players / 2);
  const t = d.totals;
  assert.equal(t.mixed.supply, t.quota.supply);
  line(
    label(d),
    pct(1, n),
    ...Object.values(t).map((x) => pct(x.wins, x.matches)),
    [t.mixed, t.team].map((r) => avg(r.supply, r.matches)).join(' / '),
    Array.from({ length: n }, (_, i) => t.mixed.seats[i] ?? 0).join(', '),
  );
}
console.log(
  '\nThe measured team is the solo or trio, or the last team ID for even rosters. Same prize count randomises team eligibility after each all-player draw as an analytical control. The rightmost column lists wins by opening position.',
);
title(
  '2 · Casino strategy, 1,200 team appearances each',
  'Policy|Visits|Coins staked|Casino net|Stars bought|Awards from wagers / earnings|Win % at 0 / 3 / 5|95% change vs normal at three (points)',
);
const casRows = read('casino');
for (const [k, r] of Object.entries(casino)) {
  line(
    k,
    r.visits,
    r.stake,
    r.profit,
    r.sales,
    [r.aw0 + r.aw1, r.aw2 + r.aw3].join(' / '),
    [0, 3, 5].map((i) => pct(r['wins' + i], r.matches)).join(' / '),
    ci(casRows, (d, i) => d.out[k].bits[i] - d.out.normal.bits[i]),
  );
}
title(
  'Casino findings on fresh seeds, wins out of 1,200',
  'Policy|Official|No High Roller|Separate casino earnings|Both changes|95% change vs normal, official (points)',
);
for (const mode of Object.keys(confirm[0].out)) {
  line(
    mode,
    ...['official', 'noRoller', 'separate', 'both'].map((k) =>
      confirm.reduce((s, d) => s + count(d.out[mode][k]), 0),
    ),
    ci(confirm, (d, i) => d.out[mode].official[i] - d.out.normal.official[i]),
  );
}
console.log(
  '\nDiagnostics select replacements under the original cap. Separate removes positive casino, credit and ticket receipts from the two earnings rankings only. All other score and wallet changes stand.',
);
title(
  '3 · Random spectator behaviour, all teams',
  'Pricing|Contests|Total staked|Net|Return|Rejected attempts|Brier score|Brier, rounds 1–10 / 21–40|Test team wins / 1,200',
);
const br = (x) => (x.brier / x.n).toFixed(4);
for (const [m, { random: r }] of Object.entries(bet)) {
  const x = r.calibration;
  line(
    m,
    x?.all.n ?? '—',
    r.risk ?? 0,
    r.net ?? 0,
    pct(r.net, r.risk),
    r.rejected ?? 0,
    x ? br(x.all) : '—',
    x ? [br(x.early), br(x.last)].join(' / ') : '—',
    r.wins3,
  );
}
console.log(
  '\nA lower Brier score means a smaller average squared probability error. The model uses reciprocal prices normalised across the main sides. The separate special is excluded from prediction scoring and included in financial returns.',
);
title(
  'Forecast checks under the same live-market outcomes',
  'History|Form score|Difficulty alone|Live price score|Actual mean squared probability error, form / difficulty',
);
for (const m of ['random', 'reversal']) {
  const c = bet.live[m].calibration;
  line(
    m,
    br(c.form),
    br(c.prior),
    br(c.all),
    [c.form, c.prior].map((d) => (d.squaredError / d.n).toFixed(4)).join(' / '),
  );
}
title(
  'Test bettors, 1,200 appearances per policy and model',
  'Pricing|Policy|Bets|Stake|Net|Return|Wins at three|95% change vs random at three (points)',
);
const betRows = read('betting');
for (const [m, policies] of Object.entries(bet)) {
  if (m === 'off') continue;
  for (const [k, b] of Object.entries(policies)) {
    line(
      m,
      k,
      b.placed ?? 0,
      b.stake,
      b.profit,
      pct(b.profit, b.stake),
      b.wins3,
      ci(betRows, (d, i) => d.out[m][k].winBits[i] - d.out[m].random.winBits[i]),
    );
  }
}
title(
  'Manipulation check and exposure by team size',
  'Pricing|Pair of teams’ betting profit change from throwing|Joint victories, honest / throwing|Solo / pair / trio betting net per designated team under random play',
);
for (const [k, m] of Object.entries(bet))
  if (k !== 'off')
    line(
      k,
      m.throw.collusionDelta,
      [m.partner.anyWin, m.throw.anyWin].join(' / '),
      Object.values(m.random.sizes)
        .map((v) => avg(v.profit, v.n))
        .join(' / '),
    );
title(
  '4 · Awards by length, 1,200 matches per row',
  'Rounds|Sole leader displaced for caps 0 / 1 / 2 / 3 / 4 / 5|Two-star or larger lead lost at three|Multiple to one team at three|Sweep at three|Below cap at 4 / 5',
);
for (const n of [10, 20, 30, 40, 50, 60]) {
  const a = Array.from({ length: 6 }, (_, i) => sum(at(n).map((d) => d.limits[i]))),
    t = a[3];
  assert.equal(at(n).length, 12);
  line(
    n,
    a.map((v) => pct(v.lost, v.sole)).join(' / '),
    t.erased + ' / ' + t.margin,
    pct(t.stack, 1200),
    pct(t.sweep, 1200),
    [a[4].missing, a[5].missing].join(' / '),
  );
}
title(
  'Winner changes after excluding one award and refilling, 40 rounds',
  'High Roller|Casino Ace|Top Earner|Best Round|Minigame Champion|Duelist|Both wagers|Both earnings',
);
line(...Array.from({ length: 8 }, (_, i) => at(40).reduce((n, d) => n + d.removed[i], 0)));
title(
  '5 · Skill cases, 1,200 team appearances each',
  'Skill case|Scheduled wins per match|Win rate with 0 / 3 / 5|95% difference vs general at three (points)',
);
const skillRows = read('skills');
for (const [k, r] of Object.entries(skills))
  line(
    k,
    avg(r.scheduled, r.matches),
    [0, 3, 5].map((i) => pct(r['wins' + i], r.matches)).join(' / '),
    ci(skillRows, (d, i) => d.out[k].bits[i] - d.out.general.bits[i]),
  );
title(
  '6 · Pressure tests, 1,200 appearances each',
  'Policy|Wins|Direct attacks received|Rapid repeat games|Boss landings|Star checks short|Debt repaid / episodes|Moves to recovery|95% difference vs normal (points)',
);
const pressureRows = read('pressure');
for (const [k, r] of Object.entries(stress))
  line(
    k,
    r.wins3,
    r.attacks,
    r.repeat,
    r.boss,
    pct(r.short, r.offers),
    [r.recovered, r.debt].join(' / '),
    avg(r.moves, r.recovered),
    ci(pressureRows, (d, i) => d.out[k].bits[i] - d.out.normal.bits[i]),
  );
title(
  '7 · Full duration, 100 games per roster at 40 rounds',
  'Roster|Median / p95 minutes|Over 120|Median with +5s turn / full handoff / +5s ready / +15s play / longer pauses|Combined slow median|Combined slow over 120',
);
const min = (s) => (s / 60).toFixed(1);
for (const d of at(40)) {
  const t = d.lengths;
  line(
    label(d),
    [t.standard.p50, t.standard.p95].map(min).join(' / '),
    t.standard.over,
    ['slowTurn', 'fullWait', 'ready', 'longGame', 'interruptions'].map((k) => min(t[k].p50)).join(' / '),
    min(t.slow.p50),
    t.slow.over,
  );
}
title(
  'Individual longest gaps at 40 rounds, minutes',
  'Roster|People on team|Samples|Required actions, median / p95|Counting accepted bets, median / p95',
);
for (const d of at(40))
  for (const [k, v] of Object.entries(d.idle))
    line(
      label(d),
      k,
      v.required.n,
      ...[v.required, v.optional].map((z) => [z.p50, z.p95].map(min).join(' / ')),
    );
title(
  '8 · Rounds to try in playtests',
  'Roster|Trial rounds near 90|Reference median / p95 minutes|Slower group rounds|Slow median / p95 minutes|Slow over 120 per 100',
);
for (const d of at(40)) {
  const pool = lengths.filter((x) => label(x) === label(d));
  const test = pool.find((x) => x.rounds === [0, 0, 58, 48, 40, 36, 32][d.width]);
  const safe = pool.filter((x) => x.lengths.slow.p95 <= 7200).sort((a, b) => b.rounds - a.rounds)[0];
  const times = (t) => [t.p50, t.p95].map(min).join(' / ');
  line(
    label(d),
    test.rounds,
    times(test.lengths.standard),
    safe.rounds,
    times(safe.lengths.slow),
    safe.lengths.slow.over,
  );
}
