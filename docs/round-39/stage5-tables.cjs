'use strict';
const assert = require('node:assert/strict');
const { strategies } = require('./policy.cjs');
const { names } = require('./competition.cjs');
const { layouts } = require('./championship-study.cjs');
const read = (file) =>
  require('node:fs').readFileSync(require.resolve(file), 'utf8').trim().split('\n').map(JSON.parse);
const rows = read('./stage5.jsonl'),
  pairs = read('./stage5-pairs.jsonl');
assert.equal(rows.length, 192);
assert.equal(pairs.length, 96);
function add(rows) {
  const total = {};
  for (const r of rows)
    for (const [k, v] of Object.entries(r)) {
      if (typeof v === 'number')
        total[k] = k === 'longest' ? Math.max(total[k] ?? 0, v) : (total[k] ?? 0) + v;
      else if (typeof v === 'object' && !Array.isArray(v) && k !== 'examples')
        total[k] = add([total[k] ?? {}, v]);
    }
  return total;
}
const mode = (m) => rows.filter((d) => d.mode === m);
const group = (m) => add(mode(m));
const avg = (a, b) => (a / b).toFixed(2);
const pct = (a, b) => ((a * 100) / b).toFixed(1) + '%';
const ratio = (a, b) => a + ' / ' + b + ' (' + pct(a, b) + ')';
const line = (...v) => console.log('| ' + v.join(' | ') + ' |');
function header(title, columns) {
  console.log('\n## ' + title + '\n');
  const keys = columns.split('|');
  line(...keys);
  line(...keys.map(() => '---'));
}
const label = (d) => d.players + (d.trio ? ' trio' : d.players % 2 ? ' solo' : '');
const n = (d) => (d.trio ? d.players >> 1 : Math.ceil(d.players / 2));
const balanced = group('balanced'),
  mixed = group('mixed');
function interval(values) {
  const mean = values.reduce((s, x) => s + x, 0) / values.length;
  const margin =
    1.96 *
    Math.sqrt(values.reduce((s, x) => s + (x - mean) ** 2, 0) / (values.length * (values.length - 1)));
  return [mean - margin, mean + margin].map((x) => (x * 100).toFixed(1)).join(' to ');
}
const hundred = (fn) => Array.from({ length: 100 }, (_, i) => fn(i + 1));
console.log(
  '# Stage 5 results\n\n[Methods, caveats and replay](STAGE-5.md) · [Study rows](stage5.jsonl) · [Stage 4 pairs](stage5-pairs.jsonl)\n\nWin shares include sudden death. Awards are capped at three unless specified. Interval estimates group repeated trials by seed.',
);
header(
  'Mixed strategies, 4,600 team appearances each',
  'Policy|Stars bought per appearance|Zero awards|Three awards|Approx. 95% range (%)|Five awards|Awards per appearance',
);
for (const s of strategies) {
  const p = mixed.policy[s];
  assert.equal(p.n, 4600);
  line(
    s,
    avg(p.stars, p.n),
    pct(p.base, p.n),
    ratio(p.wins, p.n),
    interval(hundred((i) => p.seedWins[i] / 46)),
    pct(p.five, p.n),
    avg(p.bonus, p.n),
  );
}
console.log(
  '\nSelective minus conservative, paired 95% interval in percentage points, ' +
    interval(
      hundred((i) => (mixed.policy.selective.seedWins[i] - mixed.policy.conservative.seedWins[i]) / 46),
    ) +
    '.',
);
header('Award counts by strategy at mixed tables', 'Policy|' + names.join('|') + '|Total');
for (const s of strategies) {
  const r = mixed.policy[s];
  line(s, ...names.map((k) => r.awards[k] ?? 0), r.bonus);
}
header(
  'Same policy at each table, 1,200 matches per row',
  'Strategy|Stage 4 sales|Stage 5 sales|Fewer / same / more|New scheduled coins per match|Short at offer|Different champion with same finale rules|Award flipped sole leader, Stage 4 / 5',
);
for (const s of strategies) {
  const r = group(s),
    p = add(pairs.filter((x) => x.strategy === s)),
    a = r.limits[3];
  assert.equal(r.sales, p.sales);
  assert.equal(r.prizes - 162 * r.matches, p.prizeDelta);
  line(
    s,
    p.base,
    p.sales,
    [p.fewer, p.same, p.more].join(' / '),
    avg(r.prizes, r.matches),
    pct(r.short, r.offers),
    pct(p.winnerChanged, r.matches),
    pct(p.stage4Flips, p.stage4Sole) + ' / ' + pct(a.flips, a.sole),
  );
}
header(
  'Award impact and match length',
  'Table|Cap|Given / requested|Below cap¹|Sole leader displaced|Winner changed vs zero|Multiple to one team|Three or more to one|Pre-leaders’ award share|Sudden deaths',
);
for (const [m, l] of [
  ['short', '10'],
  ['balanced', '40'],
  ['long', '60'],
  ['mixed', '40 mixed'],
]) {
  const r = group(m);
  for (const [cap, a] of Object.entries(r.limits))
    line(
      l,
      cap,
      a.given + ' / ' + cap * r.matches,
      a.shortage,
      ratio(a.flips, a.sole),
      pct(a.changed, r.matches),
      pct(a.repeat, r.matches),
      pct(a.triple, r.matches),
      a.given ? pct(a.preLeaderAwards, a.given) : '—',
      a.ties,
    );
}
console.log(
  '\n¹ Games with fewer qualifying categories than the host cap. Balanced tables have 1,200 games per length. The mixed sample has 9,600 games.',
);
header(
  'Awards at balanced tables, 40 rounds',
  'Award|Given at three|To an existing leader|Tied category draws|Given at five|Tied category draws',
);
for (const name of names) {
  const a = balanced.limits[3].categories[name],
    b = balanced.limits[5].categories[name];
  line(name, a.n, pct(a.toLeader, a.n), a.draw, b.n, b.draw);
}
header(
  'Balanced tables by roster, 100 matches per length',
  'Roster|Equal share|Opening seat wins in order (40)|Team wins in ID order (40)|Solo or trio wins, 10 / 40 / 60|Solo or trio wins, all-player team / individual variants (40)|Solo or trio scheduled wins per game vs pair (40)',
);
for (const [i, d] of layouts.entries()) {
  const b = mode('balanced')[i],
    special = d.trio ? 3 : 1;
  const specialRow = (m) => mode(m)[i].size[special];
  const wins = (ms) => ms.map((m) => specialRow(m).wins).join(' / ');
  line(
    label(d),
    pct(1, n(d)),
    Object.values(b.seat)
      .map((x) => x.wins)
      .join(', '),
    Object.values(b.team)
      .map((x) => x.wins)
      .join(', '),
    d.players % 2 ? wins(['short', 'balanced', 'long']) : '—',
    d.players % 2 ? wins(['team', 'individual']) : '—',
    d.players % 2 ? avg(b.size[special].games, 100) + ' / ' + avg(b.size[2].games, b.size[2].n) : '—',
  );
}
header(
  'Individual participation at balanced tables, 40 rounds',
  'Team size|People observed|Games per person|Automatic|Nominated|Maximum consecutive scheduled games missed',
);
for (const [k, p] of Object.entries(balanced.people))
  line(k, p.n, avg(p.appearances, p.n), avg(p.automatic, p.n), avg(p.nominated, p.n), p.longest);
header(
  'Comeback rates per team at balanced tables, 40 rounds',
  'Rounds completed|Stars behind|Team appearances|Won with zero awards|Won with three',
);
for (const [j, table] of Object.entries(balanced.comeback))
  for (const [gap, r] of Object.entries(table))
    line(10 * (1 + Number(j)), gap === '3' ? '3+' : gap, r.n, pct(r.base, r.n), ratio(r.wins, r.n));
header(
  'One team changes its behaviour, 1,200 paired games',
  'Test team|Wins at zero|Wins at three|Wins at five|Gained / lost wins at three|Paired 95% difference vs balanced (points)|Bet net per game|Casino visits per game|Scheduled wins per game',
);
for (const m of ['balanced', 'abstain', 'skip', 'skill']) {
  const r = group(m).focus.row;
  let gained = 0,
    lost = 0;
  const differences = hundred((seed) =>
    mode(m).reduce((v, d, i) => {
      const [t, w] = d.decisions[seed - 1],
        base = mode('balanced')[i].decisions[seed - 1][1];
      const delta = Number(w === t) - Number(base === t);
      if (delta > 0) gained++;
      if (delta < 0) lost++;
      return v + delta / 12;
    }, 0),
  );
  line(
    m,
    r.base,
    r.wins,
    r.five,
    gained + ' / ' + lost,
    interval(differences),
    avg(r.bets, r.n),
    avg(r.visits, r.n),
    avg(r.games, r.n),
  );
}
console.log(
  '\nAbstain skips spectator bets. Skip avoids casino seeking and the optional detour. Skill doubles the test team’s individual skill weights for scheduled contests and sudden death. Everyone else uses balanced play.',
);
const checks = read('./stage5-checks.jsonl'),
  teamOnly = read('./roster-control.jsonl');
assert.equal(checks.length, 11);
assert.equal(teamOnly.length, 8);
header(
  'Odd rosters, 1,000 additional games per layout and format',
  'Roster|Equal share|Mixed formats, no awards|Mixed formats, three|Approx. 95% range (%)|Team formats, three|Scheduled wins, special / pair|Average bonus, special / pair|Opening seat wins in order (mixed formats)',
);
for (const [i, r] of checks.slice(0, 8).entries()) {
  const ref = teamOnly[i];
  assert.equal(label(r), label(ref));
  const p = r.wins / r.matches,
    margin = 1.96 * Math.sqrt((p * (1 - p)) / r.matches);
  const pairN = r.matches * (r.teams - 1);
  line(
    label(r),
    pct(1, r.teams),
    pct(r.pre, r.matches),
    pct(r.wins, r.matches),
    [p - margin, p + margin].map((x) => (100 * x).toFixed(1)).join(' to '),
    pct(ref.wins, ref.matches),
    avg(r.scheduled, r.matches) + ' / ' + avg(r.pair, pairN),
    avg(r.awards, r.matches) + ' / ' + avg(r.pairAwards, pairN),
    r.bySeat.join(', '),
  );
}
console.log(
  '\nSpecial means solo or trio. Everyone shops with the balanced policy. Both conditions keep 16 representative games. The control uses one winning team for each of the 24 all-player games.',
);
header(
  'Test team award sources, 1,200 appearances',
  'Mode|Stars bought|Casino net|Bet net|Fresh bet income|' + names.join('|'),
);
for (const r of checks.slice(8)) {
  assert.equal(group(r.mode).focus.row.wins, r.wins);
  line(
    r.mode,
    r.starPurchases,
    r.casinoProfit,
    r.betProfit,
    r.betFresh,
    ...names.map((k) => r.awards[k]),
  );
}
