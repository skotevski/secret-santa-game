'use strict';
const fs = require('node:fs');
const assert = require('node:assert/strict');
const { run, replay } = require('./match.cjs');
const { goods } = require('./inventory.cjs');
const strategies = require('./policy.cjs').strategies.filter((s) => s !== 'selective');
const baseline = fs
  .readFileSync(require.resolve('./stage2.jsonl'), 'utf8')
  .trim()
  .split('\n')
  .map(JSON.parse);
const itemTotals = goods.map(([item]) => ({
  item,
  buy: 0,
  free: 0,
  use: 0,
  discard: 0,
  lost: 0,
  snatch: 0,
  stolen: 0,
  left: 0,
  holdTurns: 0,
}));
const totals = {};
const stats = () => ({
  matches: 0,
  teams: 0,
  sales: 0,
  starSpend: 0,
  shopSpend: 0,
  checks: 0,
  short: 0,
  covered: 0,
  direct: 0,
  discountSales: 0,
  visits: 0,
  buy: 0,
  free: 0,
  use: 0,
  discard: 0,
  send: 0,
  lost: 0,
  left: 0,
  affordable: 0,
  saved: 0,
  soldOut: 0,
  wantedSoldOut: 0,
  casino: 0,
  attack: 0,
  block: 0,
  repeatedTargets: 0,
  prompts: 0,
  shopPrompts: 0,
  activePrompts: 0,
  defencePrompts: 0,
  behindChecks: 0,
  behindShort: 0,
  fewer: 0,
  same: 0,
  more: 0,
  byShop: [0, 0, 0, 0],
  sold: [0, 0, 0, 0],
});
function add(m, r, control) {
  const { frames, book, itemLog, pawns, star } = r;
  const width = book.cash.length;
  m.matches++;
  m.teams += width;
  m.sales += star.activation - 1;
  const diff = star.activation - control.star.activation;
  m[diff < 0 ? 'fewer' : diff > 0 ? 'more' : 'same']++;
  const victims = book.cash.map(() => 0);
  const cash = book.cash.map(() => 15);
  for (const e of book.entries) {
    if (e.from !== null) cash[e.from] -= e.amount;
    if (e.to !== null) cash[e.to] += e.amount;
    if (e.reason === 'shop') m.shopSpend += e.amount;
    if (e.reason === 'star') m.starSpend += e.amount;
  }
  assert.deepEqual(cash, book.cash);
  for (let t = 1; t < frames.length; t++) {
    const f = frames[t],
      prev = frames[t - 1];
    assert.equal(f.die, control.frames[t].die);
    assert.equal(f.mini?.team, control.frames[t].mini?.team);
    assert(f.coins.every((n) => Number.isInteger(n) && n >= -10));
    assert(f.scores.every((n) => Number.isInteger(n) && n >= 0));
    assert(f.counts.every((n) => n >= 0 && n <= 3));
    m.casino += f.visits.filter((v) => v.type === 'casino').length;
    for (const c of f.starChecks) {
      m.checks++;
      const behind = prev.scores[f.owner] < Math.max(...prev.scores);
      if (behind) m.behindChecks++;
      if (c.short) {
        m.short++;
        if (behind) m.behindShort++;
        if (c.spend >= c.short) m.covered++;
      } else if (!c.declined && !c.caught) {
        if (['swap', 'portal'].includes(c.via)) m.direct++;
        if (c.counterfeit) m.discountSales++;
      }
    }
  }
  const balance = goods.map(() => 0);
  for (const e of itemLog) {
    if (e.type === 'visit') {
      m.visits++;
      m.affordable += +e.affordable;
      m.saved += +e.passForBudget;
      m.soldOut += +(e.sold.length > 0);
      m.wantedSoldOut += +e.unavailable;
      m.byShop[e.market ? 3 : e.shop]++;
      m.sold[e.market ? 3 : e.shop] += e.bought;
    }
    if (e.type === 'prompt') {
      m.prompts++;
      if (['shop', 'repeat'].includes(e.kind)) m.shopPrompts++;
      if (e.kind === 'use') m.activePrompts++;
      if (e.kind === 'defend') m.defencePrompts++;
    }
    if (e.type === 'attack') victims[e.target >> 1]++;
    if (['buy', 'free', 'use', 'discard', 'send', 'lost', 'attack', 'block'].includes(e.type))
      m[e.type]++;
    if (['buy', 'free', 'use', 'discard', 'lost', 'snatch', 'stolen'].includes(e.type)) {
      const stat = itemTotals[e.id];
      stat[e.type]++;
      if (e.type === 'use') stat.holdTurns += (e.turn - e.since) / width;
      balance[e.id] += ['buy', 'free', 'snatch'].includes(e.type) ? 1 : -1;
    }
  }
  m.repeatedTargets += victims.filter((v) => v >= 2).length;
  for (const { bag } of pawns)
    for (const id of bag) {
      m.left++;
      itemTotals[id].left++;
      balance[id]--;
    }
  assert(
    balance.every((n) => n === 0),
    'inventory mismatch',
  );
}

for (const { players, trio, n, sales } of baseline) {
  const rows = Object.fromEntries(strategies.map((name) => [name, stats()]));
  let base = 0,
    visits = 0;
  for (let seed = 1; seed <= n; seed++) {
    const settings = { players, trio, rounds: 40, seed };
    const control = run(settings);
    base += control.star.activation - 1;
    for (const f of control.frames.slice(1))
      visits += f.visits.filter((v) => v.type === 'casino').length;
    for (const strategy of strategies) {
      try {
        const r = run({ ...settings, strategy });
        if (seed === 1) assert.deepEqual(replay(JSON.parse(JSON.stringify(r.record))).frames, r.frames);
        add(rows[strategy], r, control);
      } catch (e) {
        console.error({ ...settings, strategy });
        throw e;
      }
    }
  }
  assert.equal(base, sales);
  for (const [name, row] of Object.entries(rows)) {
    const sum = (totals[name] ??= stats());
    for (const key of Object.keys(sum)) {
      if (Array.isArray(sum[key])) row[key].forEach((n, i) => (sum[key][i] += n));
      else sum[key] += row[key];
    }
  }
  console.log(JSON.stringify({ players, trio, base, visits, rows }));
}
console.log(JSON.stringify({ totals, itemTotals }));
