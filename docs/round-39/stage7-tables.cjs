'use strict';
const fs = require('node:fs');
const read = (k) =>
  fs
    .readFileSync(require.resolve('./stage7-' + k + '.jsonl'), 'utf8')
    .trim()
    .split('\n')
    .map(JSON.parse);
function sum(rows) {
  const t = {};
  for (const r of rows)
    for (const [k, v] of Object.entries(r)) {
      if (typeof v === 'number') t[k] = (t[k] ?? 0) + v;
      else if (v && typeof v === 'object' && !Array.isArray(v)) t[k] = sum([t[k] ?? {}, v]);
    }
  return t;
}
const out = console.log,
  f = (x, n = 2) => x.toFixed(n),
  pct = (a, b) => (b ? f((100 * (a || 0)) / b, 1) + '%' : '–'),
  line = (...v) => out('| ' + v.join(' | ') + ' |');
function table(title, desc, head) {
  out('\n## ' + title + '\n\n' + desc + '\n');
  const h = head.split('|');
  line(...h);
  line(...h.map(() => '---'));
}
const layout = (d) => d.players + (d.trio ? 'T' : d.players % 2 ? 'S' : 'P'),
  width = (d) => (d.trio ? d.players >> 1 : Math.ceil(d.players / 2));
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
function ci(a, n = 1) {
  const m = mean(a);
  return f(m, n) + ' ± ' + f(1.96 * Math.sqrt(mean(a.map((x) => (x - m) ** 2)) / (a.length - 1)), n);
}
const wins = (s) => [...s].filter(Number).length;
out(
  '# Stage 7 · Matched comparisons\n\n[Interpretation](STAGE-7.md) · [Reproduction and milestone review](MILESTONE-1.md)\n\nS denotes pairs plus a solo, T pairs plus a trio and P all pairs. Counts pool layouts equally unless specified. ± gives an approximate 95% margin across root seeds, pairing alternatives and grouping repeated layouts and rotations. These are exploratory comparisons.',
);
const casino = read('casino');
table(
  'Casino and ceremony',
  '1,200 matches per row. Old uses the same play scored under Stage 6 with three awards. Columns 0–5 show wins under Q365 B. Change counts any champion switch at three. Last column compares three-award win rates against normal under B in percentage points.',
  'Rounds|Policy|Old|0|1|2|3|4|5|Change|Star buys|Net coins|vs normal',
);
for (const l of [10, 40, 60])
  for (const k in casino[0].rows[l]) {
    const rows = casino.map((d) => d.rows[l][k]),
      a = sum(rows);
    line(
      l,
      k,
      rows.reduce((n, r) => n + wins(r.old), 0),
      ...Array.from({ length: 6 }, (_, i) => a['w' + i]),
      a.championChange,
      a.bought,
      a.profit,
      ci(
        Array.from(
          { length: 100 },
          (_, i) => 100 * mean(casino.map((d) => d.rows[l][k].bits[i] - d.rows[l].normal.bits[i])),
        ),
      ),
    );
  }
const fair = read('fair');
table(
  'Equal skill at 40 rounds',
  'Wins in 400 matches for the uneven team or last pair. Each column adds one change. Seats give all combined winners by opening order.',
  'Layout|Equal share|Stage 6|B|Team mix|Wait|Combined|Seats',
);
for (const d of fair)
  line(
    layout(d),
    pct(1, width(d)),
    ...Object.values(d.rows).map((a) => wins(a.bits)),
    Object.values(d.rows.combined.seat).join(' / '),
  );
table(
  'Additional uneven rosters',
  '1,000 fresh matches per cell. Team-only scoring still uses representative games. Prizes are scheduled wins per match for the uneven team and the mean pair.',
  'Layout|Mode|Wins|Equal share|Prizes|Pair prizes|Awards|Pair awards',
);
for (const d of read('uneven'))
  for (const [k, a] of Object.entries(d.out))
    line(
      layout(d),
      k,
      pct(a.wins, a.n),
      pct(1, width(d)),
      f(a.scheduled / a.n),
      f(a.pairs / a.n / (width(d) - 1)),
      f(a.bonus / a.n),
      f(a.pairBonus / a.n / (width(d) - 1)),
    );
table(
  'Participation',
  'Per player over 40 scheduled games. Long means missing at least four in a row.',
  'Mode|Team size|People in matches|Plays|Automatic|Nominated|Long|Worst missed',
);
for (const [id, r] of Object.entries(sum(fair.map((d) => d.rows))))
  for (const [k, v] of Object.entries(r.attendance))
    line(
      id,
      k,
      v.people,
      ...['games', 'automatic', 'nominated'].map((x) => f(v[x] / v.people)),
      pct(v.long, v.people),
      Math.max(...fair.map((d) => d.rows[id].attendance[k]?.max ?? 0)),
    );
table(
  'Spectator returns',
  '1,200 matches per model and behaviour. First four columns after model cover all random bettors. Returns are net per coin risked. Expected uses simulated win probabilities. Late and favourite columns cover the designated team only.',
  'Model|Staked|Net|Expected|Rounding contribution|Late slips|Late net|Late expected|Favourite net|Favourite expected',
);
for (const [k, { random: a, late: b, favorite: c }] of Object.entries(
  sum(read('pricing').map((d) => d.rows)),
))
  line(
    k,
    a.stake,
    pct(a.profit, a.stake),
    pct(a.expected, a.stake),
    pct(a.rounding, a.stake),
    b.count,
    pct(b.ownNet, b.ownRisk),
    pct(b.ownExpected, b.ownRisk),
    pct(c.ownNet, c.ownRisk),
    pct(c.ownExpected, c.ownRisk),
  );
table(
  'Held-out predictions',
  'All models see the same contests in each condition. Lower mean squared error is better. Delta averages each seed’s Brier score difference against difficulty alone. Hidden error compares with the simulator’s probabilities.',
  'Skills|Model|Events|Changed|Brier|Delta|Hidden error|First 10 Brier|After 20 Brier',
);
for (const [mode, models] of Object.entries(sum(read('forecast').map((d) => d.rows))))
  for (const [k, a] of Object.entries(models))
    line(
      mode,
      k,
      a.n,
      pct(a.affected, a.n),
      f(a.brier / a.n, 6),
      ci(
        Object.values(a.seeds).map((s) => s.delta / s.n),
        6,
      ),
      f(a.error / a.n, 6),
      f(a.early.brier / a.early.n, 6),
      f(a.last.brier / a.last.n, 6),
    );
const presets = read('presets');
table(
  'Duration and waiting',
  'Minutes, 100 matches per row. Slow clock applied to the same play. Wait is the 95th percentile of each person’s longest gap by team size, in seconds, with successful optional bets counted in the second number.',
  'Layout|Teams|Preset|Rounds|Median|95th|Over 120|Slow median|Slow over 120|Wait by size',
);
for (const d of presets)
  for (const [k, a] of Object.entries(d.rows))
    line(
      layout(d),
      width(d),
      k,
      a.rounds,
      f(a.time.median / 60, 1),
      f(a.time.p95 / 60, 1),
      a.time.over,
      f(a.slow.median / 60, 1),
      a.slow.over,
      Object.entries(a.idle)
        .map(([i, x]) => i + 'p ' + x.required.p95 + '/' + x.optional.p95)
        .join(', '),
    );
table(
  'Progression',
  '1,200 matches per preset. First sale averages rounds among games with a sale. Short uses star checks. Closing counts casino visits in the final six rounds, followed by star offers, selections and gains. Flips count displaced outright leaders at caps 0–5.',
  'Preset|No sale|First sale|Sales/game|Short|Rare buys/all|Closing|Offers|Picks|Gains|Sole leaders|Flips|Missing at 5',
);
for (const [k, a] of Object.entries(sum(presets.map((d) => d.rows))))
  line(
    k,
    a.n - a.sold,
    f(a.first / a.sold),
    f(a.sales / a.n),
    pct(a.short, a.offers),
    a.rare + '/' + a.bought,
    a.closing,
    a.starOffers,
    a.selected,
    a.starWins,
    a.sole,
    Object.values(a.flips).join('/'),
    a.missing[5],
  );
const mixed = sum(read('mixed').map((d) => d.rows));
table(
  'Mixed matches',
  '4,800 per row. Debt reports cleared episodes out of all episodes and mean turns to clear. Rally counts winners behind at halfway, deep by at least two stars. Encounters count resolved events.',
  'Rounds|Mode|Sales|Short/checks|Debt|Turns|Rally|Deep|Sudden death|Solo|Duel|Challenge|Trick|Chance|Boss',
);
for (const [l, b] of Object.entries(mixed))
  for (const [k, a] of Object.entries(b))
    line(
      l,
      k,
      a.sales,
      a.short + '/' + a.offers,
      a.cleared + '/' + a.episodes,
      f(a.elapsed / a.cleared),
      pct(a.comeback, a.n),
      pct(a.deep, a.n),
      a.ties,
      ...['solo', 'duel', 'challenge', 'trick', 'chance', 'boss'].map((x) => a.encounters[x] ?? 0),
    );
for (const key of ['policy', 'casinoPolicy', 'bettor']) {
  table(
    'Mixed matches by ' +
      { policy: 'board strategy', casinoPolicy: 'casino behaviour', bettor: 'spectator behaviour' }[key],
    'Team appearances per arm. Columns 0–5 show combined first-place rates by award cap. Baseline uses three. Only board strategies rotate evenly. Delta compares three-award board wins in percentage points.',
    'Rounds|Group|N|Baseline|0|1|2|3|4|5|Delta',
  );
  for (const [l, b] of Object.entries(mixed))
    for (const [k, a] of Object.entries(b.combined[key])) {
      const old = b.baseline[key][k];
      line(
        l,
        k,
        a.n,
        pct(old.wins3, old.n),
        ...Array.from({ length: 6 }, (_, i) => pct(a['wins' + i], a.n)),
        key === 'policy'
          ? ci(Object.keys(a.seeds).map((s) => (100 * (a.seeds[s] - old.seeds[s]) * 50) / a.n))
          : '–',
      );
    }
}
table(
  'Mixed results by roster',
  '400 matches per layout, length and arm. Numbers are wins by opening seat in the combined arm. Last team is the solo, trio or final pair.',
  'Layout|Rounds|Last team baseline|Last team combined|Opening seats',
);
for (const d of read('mixed'))
  for (const [l, b] of Object.entries(d.rows)) {
    const last = width(d) - 1;
    line(
      layout(d),
      l,
      b.baseline.team[last],
      b.combined.team[last],
      Array.from({ length: last + 1 }, (_, i) => b.combined.seat[i] || 0).join(' / '),
    );
  }
table(
  'Random betting by simulated bettor profile',
  'Net per coin staked in the random arm. The profile belongs to the spectator. Differences in exposure and opponents remain.',
  'Profile|Live|Difficulty|Light|Moderate',
);
const priceRows = sum(read('pricing').map((d) => d.rows));
for (const k in priceRows.live.random.profiles)
  line(
    k,
    ...['live', 'prior', 'light', 'moderate'].map((id) => {
      const a = priceRows[id].random.profiles[k];
      return pct(a.net, a.stake);
    }),
  );
