'use strict';
const assert = require('node:assert/strict');
const { run, replay } = require('./match.cjs');
const { strategies } = require('./policy.cjs');
const { finish } = require('./competition.cjs');
const controls = require('node:fs')
  .readFileSync(require.resolve('./stage4.jsonl'), 'utf8')
  .trim()
  .split('\n')
  .map(JSON.parse);
const plus = (o, k, n = 1) => (o[k] = (o[k] ?? 0) + n);
const group = (o, k) => (o[k] ??= {});
const layouts = controls.filter((c) => c.strategy === 'balanced');
function settings({ players, trio }, mode, seed, rotation = 0) {
  const n = trio ? players >> 1 : Math.ceil(players / 2),
    focus = (seed - 1) % n;
  const competition = {};
  const rounds = mode === 'short' ? 10 : mode === 'long' ? 60 : 40;
  let strategy = strategies.includes(mode) ? mode : 'balanced';
  if (mode === 'mixed') {
    // Seeded permutation, then all cyclic shifts. Every policy occupies each team once per seed.
    const pool = strategies.slice(),
      random = new (require('./foundation.cjs').Streams)().draw('rotation', seed * 314159);
    for (let i = 7; i; i--) {
      const j = Math.floor(random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    strategy = Array.from({ length: n }, (_, i) => pool[(i + rotation) % 8]);
  }
  if (mode === 'team' || mode === 'individual') competition.model = mode;
  if (mode === 'skill')
    competition.skills = Array.from({ length: players }, (_, i) =>
      Math.min(i >> 1, n - 1) === focus ? 2 : 1,
    );
  if (mode === 'skip') competition.skipDetour = [focus];
  if (mode === 'abstain') competition.abstain = [focus];
  return { players, trio, seed, rounds, strategy, competition };
}
function collect(out, r, rotation) {
  const { book, competition: c, calendar, frames, record, encounterLog } = r;
  const { rounds, seed, strategy, competition } = record.settings,
    n = book.cash.length;
  const focus = (seed - 1) % n;
  const final = frames.at(-1);
  const games = frames.filter((f) => f.mini).map((f) => f.mini);
  assert.equal(games.length, rounds);
  assert.equal(games.filter((g) => g.selection === 'all').length, Math.round(rounds * 0.6));
  assert.equal(games.at(-1).selection, 'all');
  assert.equal(book.round, rounds + 1);
  assert.equal(book.holds.size, 0);
  assert.equal(
    c.data[5].values.reduce((a, b) => a + b),
    encounterLog.filter((e) => ['duel', 'challenge'].includes(e.kind)).length,
  );
  const balances = book.cash.map(() => 15),
    income = balances.map(() => 0),
    paid = balances.map(() => 0);
  const episodes = balances.map(() => 0);
  const casino = balances.map(() => 0),
    bet = balances.map(() => 0),
    shops = balances.map(() => 0);
  for (const e of book.entries) {
    if (e.from !== null) {
      if (balances[e.from] >= 0 && balances[e.from] < e.amount) episodes[e.from]++;
      balances[e.from] -= e.amount;
      assert(balances[e.from] >= -10);
    }
    if (e.to !== null) {
      balances[e.to] += e.amount;
      income[e.to] += e.fresh;
    }
    if (e.reason === 'game') {
      paid[e.to]++;
      assert.equal(e.amount, e.round === rounds ? 6 : 4);
      assert(games[e.round - 1].teams.includes(e.to));
      plus(out, 'prizes', e.amount);
    }
    if (e.reason === 'bet') bet[e.from] -= e.amount;
    if (e.reason === 'payout') bet[e.to] += e.amount;
    if (e.reason === 'shop') shops[e.from] += e.amount;
  }
  assert.deepEqual(balances, book.cash);
  assert.deepEqual(income, book.earned);
  assert.deepEqual(paid, c.data[4].values);
  assert.equal(
    paid.reduce((a, b) => a + b),
    games.reduce((a, g) => a + new Set(g.teams).size, 0),
  );
  plus(out, 'matches');
  plus(out, 'sales', r.star.activation - 1);
  const buys = balances.map(() => 0);
  for (const f of frames.slice(1)) {
    for (const check of f.starChecks) {
      plus(out, 'offers');
      if (check.short) plus(out, 'short');
    }
    for (const v of f.visits) if (v.type === 'casino') casino[f.owner]++;
  }
  for (const e of book.entries) if (e.reason === 'star') buys[e.from]++;
  const examples = group(out, 'examples');
  function example(k, test) {
    if (test) examples[k] ??= { seed, rotation };
  }
  const order = calendar.order;
  const awards = [0, 3, 5].map((limit) =>
    limit === 3 ? c : finish(final, c.data, book.members, seed, limit, competition),
  );
  for (const trial of awards) {
    const a = group(group(out, 'limits'), trial.limit);
    assert.equal(
      trial.cards.length,
      Math.min(trial.limit, c.data.filter((d) => d.leaders.length).length),
    );
    assert.equal(new Set(trial.cards.map((d) => d.ix)).size, trial.cards.length);
    assert.deepEqual(trial.cards.slice(0, 3), c.cards.slice(0, trial.cards.length));
    plus(a, 'shortage', +(trial.cards.length < trial.limit));
    plus(a, 'ties', +!!trial.death);
    plus(a, 'sole', +(c.before.top.length === 1));
    plus(a, 'flips', +(c.before.top.length === 1 && c.before.top[0] !== trial.winner));
    plus(a, 'changed', +(trial.winner !== awards[0].winner));
    plus(a, 'repeat', +(Math.max(...trial.bonus) >= 2));
    plus(a, 'triple', +(Math.max(...trial.bonus) >= 3));
    plus(a, 'preLeaderAwards', trial.cards.filter((d) => c.before.top.includes(d.winner)).length);
    plus(a, 'given', trial.cards.length);
    plus(a, 'focus', +(trial.winner === focus));
    for (const card of trial.cards) {
      const cat = group(group(a, 'categories'), card.name);
      plus(cat, 'n');
      plus(cat, 'draw', +card.tied);
      plus(cat, 'toLeader', +c.before.top.includes(card.winner));
    }
  }
  example('forcedTie', c.death);
  example('shortage', awards[2].cards.length < 5);
  example('lateFlip', c.before.top.length === 1 && c.winner !== c.before.top[0]);
  example('sweep', Math.max(...awards[2].bonus) >= 4);
  example(
    'debt',
    book.cash.some((v) => v < 0),
  );
  example('betWindfall', Math.max(...bet) >= 60);
  example('runaway', c.final.scores[c.winner] - c.final.scores[c.order[1]] >= 5);
  example('rally', Math.max(...c.checkpoints[1].scores) - c.checkpoints[1].scores[c.winner] >= 3);
  example('finalGame', !c.beforeFinalGame.top.some((i) => c.before.top.includes(i)));
  plus(out, 'lastGameChanges', +!c.beforeFinalGame.top.some((i) => c.before.top.includes(i)));
  const targets = balances.map(() => 0);
  for (const f of frames.slice(1))
    for (const item of f.items) if (item.type === 'attack') targets[item.target >> 1]++;
  example('targeted', Math.max(...targets) >= 10);
  const stats = final.mini.stats;
  for (const s of stats) {
    const team = book.members.findIndex((m) => m.includes(s.player));
    const g = group(group(out, 'people'), book.members[team].length);
    plus(g, 'n');
    for (const k of ['appearances', 'wins', 'automatic', 'nominated']) plus(g, k, s[k]);
    g.longest = Math.max(g.longest ?? 0, s.longestGap);
  }
  for (const [i, m] of book.members.entries()) {
    const win = +(c.winner === i),
      style = Array.isArray(strategy) ? strategy[i] : strategy;
    for (const [key, id] of [
      ['size', m.length],
      ['seat', order.indexOf(i) + 1],
      ['policy', style],
      ['team', i],
      ...(i === focus ? [['focus', 'row']] : []),
    ]) {
      const row = group(group(out, key), id);
      plus(row, 'n');
      plus(row, 'wins', win);
      plus(row, 'base', +(awards[0].winner === i));
      plus(row, 'five', +(awards[2].winner === i));
      plus(row, 'games', paid[i]);
      plus(row, 'bonus', c.bonus[i]);
      plus(row, 'stars', buys[i]);
      plus(row, 'cash', book.cash[i]);
      plus(row, 'debt', episodes[i]);
      plus(row, 'bets', bet[i]);
      plus(row, 'visits', casino[i]);
      plus(row, 'shop', shops[i]);
      if (key === 'policy' && out.mode === 'mixed') {
        plus(group(row, 'seedWins'), seed, win);
        for (const card of c.cards) if (card.winner === i) plus(group(row, 'awards'), card.name);
      }
    }
    c.checkpoints.forEach((p, j) => {
      const gap = Math.min(3, Math.max(...p.scores) - p.scores[i]);
      const row = group(group(group(out, 'comeback'), j), gap);
      plus(row, 'n');
      plus(row, 'wins', win);
      plus(row, 'base', +(awards[0].winner === i));
    });
  }
  if (out.mode !== 'mixed') out.decisions.push([focus, c.winner, awards[0].winner, awards[2].winner]);
}
function study() {
  for (const layout of layouts) {
    const { players, trio } = layout;
    const dice = [];
    for (const mode of [
      ...strategies,
      'mixed',
      'short',
      'long',
      'team',
      'individual',
      'skill',
      'abstain',
      'skip',
    ]) {
      const out = { players, trio, mode, decisions: [] };
      for (let seed = 1; seed <= 100; seed++)
        for (let j = 0; j < (mode === 'mixed' ? 8 : 1); j++) {
          const args = settings(layout, mode, seed, j);
          try {
            const r = run(args);
            if (args.rounds === 40) {
              const values = r.frames
                .slice(1)
                .map((f) => f.die)
                .join(',');
              dice[seed] ??= values;
              assert.equal(dice[seed], values);
            }
            if (seed === 1 && j === 0) {
              const copy = replay(JSON.parse(JSON.stringify(r.record)));
              for (const k of ['competition', 'book', 'frames', 'encounterLog'])
                assert.deepEqual(copy[k], r[k]);
            }
            collect(out, r, j);
          } catch (e) {
            console.error(args);
            throw e;
          }
        }
      console.log(JSON.stringify(out));
    }
  }
}
if (require.main === module) study();
module.exports = { settings, controls, layouts };
