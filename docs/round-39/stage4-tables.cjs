'use strict';
const data = require('node:fs')
  .readFileSync(require.resolve('./stage4.jsonl'), 'utf8')
  .trim()
  .split('\n')
  .map(JSON.parse);
const { strategies } = require('./policy.cjs');
const add = (rows) =>
  rows.reduce((out, row) => {
    for (const [k, v] of Object.entries(row)) {
      if (typeof v === 'number') out[k] = (out[k] ?? 0) + v;
      else if (typeof v === 'object') out[k] = add([out[k] ?? {}, v]);
    }
    return out;
  }, {});
const pct = (a, b) => ((100 * a) / b).toFixed(1) + '%';
const avg = (a, b) => (a / b).toFixed(2);
const print = console.log;
const line = (...args) => print('| ' + args.join(' | ') + ' |');
function header(title, cols) {
  print('\n## ' + title + '\n');
  line(...cols.split('|'));
  line(...cols.split('|').map(() => '---'));
}
const sums = strategies.map((s) => [s, add(data.filter((d) => d.strategy === s))]);
const all = add(data);
print(
  '# Stage 4 comparison tables\n\n[Interpretation and methods](STAGE-4.md) · [96 source rows](stage4.jsonl)\n\nEach policy covers 1,200 games. Each roster covers 100 games per policy. Full runs include spectator bets. Counts are totals unless labelled.',
);
header(
  'Shopping and stars',
  'Policy|Control sales|No bets|Full sales|Fewer / same / more vs control|Short / checks|Items bought|Shop coins per team|Physical casino visits|Casino net stars',
);
for (const [s, { base, full: f, noBets, fewer, equal, more }] of sums)
  line(
    s,
    base,
    noBets.sales,
    f.sales,
    [fewer, equal, more].join(' / '),
    f.short + ' / ' + f.offers + ' (' + pct(f.short, f.offers) + ')',
    f.buys ?? 0,
    avg(f.spending ?? 0, f.teams),
    f.casino,
    f.casinoStarNet,
  );
header(
  'Debt and spectator returns',
  'Policy|Games in debt at least once|Hit −10|Ended in debt|Repaid / episodes|Moves until repaid|Credit wagers|Bet slips|Staked|Net return|Return on stake',
);
for (const [s, { full: f }] of sums)
  line(
    s,
    f.debtGames,
    f.floor,
    f.endDebt,
    f.repaid + ' / ' + f.episodes,
    avg(f.recoveryTurns, f.repaid),
    f.credit,
    f.slips,
    f.risk,
    f.returns - f.risk,
    pct(f.returns - f.risk, f.risk),
  );
header(
  'Pressure and turnover',
  'Policy|Direct attacks|At leaders|Teams targeted twice or more|Games with clustered losses, bets off / on|Lead changes per game|Halfway trailer at top|Encounter minutes per game',
);
for (const [s, { full: f, noBets: n }] of sums)
  line(
    s,
    f.attacks,
    pct(f.leaderAttacks, f.attacks),
    pct(f.repeatTargets, f.teams),
    pct(n.badRun, n.matches) + ' / ' + pct(f.badRun, f.matches),
    avg(f.leaderChanges, f.matches),
    pct(f.behindToTop, f.matches),
    avg(f.seconds, 60 * f.matches),
  );
header(
  'Balanced and selective by roster',
  'Players|Teams|Policy|Control sales|Full sales|Short|Debt games|Bet net per team|Clustered losses|Encounter minutes per game',
);
for (const d of data.filter((x) => ['balanced', 'selective'].includes(x.strategy))) {
  const f = d.full;
  line(
    d.players + (d.trio ? ' trio' : d.players % 2 ? ' solo' : ''),
    f.teams / 100,
    d.strategy,
    d.base,
    f.sales,
    pct(f.short, f.offers),
    f.debtGames,
    avg(f.returns - f.risk, f.teams),
    f.badRun,
    avg(f.seconds, 6000),
  );
}
header(
  'Balanced encounter totals including simultaneous bets',
  'Kind|Count|Net coins|Net team star gains / losses|Newly funded / short|Lead changes',
);
for (const [k, f] of Object.entries(sums.find(([s]) => s === 'balanced')[1].full.kinds))
  line(
    k,
    f.n,
    f.netCoins,
    (f.gain ?? 0) + ' / ' + (f.loss ?? 0),
    (f.enabled ?? 0) + ' / ' + (f.lostFunds ?? 0),
    f.lead ?? 0,
  );
header(
  'Spectator results across all policies',
  'Roster|People on team|Eligible person opportunities|Accepted slips|Stake|Net|Return on stake|Net per opportunity',
);
for (const [label, rows] of [
  ['All', data],
  ['11 solo', data.filter((d) => d.players === 11 && !d.trio)],
  ['11 trio', data.filter((d) => d.players === 11 && d.trio)],
])
  for (const [size, g] of Object.entries(add(rows).full.groups))
    line(label, size, g.eligible, g.bets, g.stake, g.net, pct(g.net, g.stake), avg(g.net, g.eligible));
header('Resolved outcomes across all policies', 'Encounter|Outcome counts');
for (const k of Object.keys(all.full.kinds))
  line(
    k,
    Object.entries(all.full.effects)
      .filter(([name]) => name.startsWith(k + '/'))
      .map(([name, n]) => name.split('/')[1] + ' ' + n)
      .join(', '),
  );
print(
  '\nChance codes −1 and 0–6 mean no legal exchange, give ten, give half, swap positive balances, give an item, swap bags, give one star and swap all stars respectively. A code with no observations is omitted.',
);
