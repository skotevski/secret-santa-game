'use strict';
const assert = require('node:assert/strict');
const { run, replay } = require('./match.cjs');
const { strategies } = require('./policy.cjs');
const controls = require('node:fs')
  .readFileSync(require.resolve('./stage3.jsonl'), 'utf8')
  .trim()
  .split('\n')
  .map(JSON.parse)
  .filter((r) => r.rows);
const inc = (obj, key, n = 1) => (obj[key] = (obj[key] ?? 0) + n);
const leaders = (f) =>
  f.scores
    .map((_, i) => i)
    .filter(
      (i) => !f.scores.some((v, j) => v > f.scores[i] || (v === f.scores[i] && f.coins[j] > f.coins[i])),
    );
function collect(m, r) {
  const { book, calendar, frames, encounterLog, star } = r;
  const width = calendar.teams.length;
  inc(m, 'matches');
  inc(m, 'teams', width);
  inc(m, 'sales', star.activation - 1);
  const balance = book.cash.map(() => 15),
    debt = balance.map(() => null),
    targets = balance.map(() => 0);
  let floor = false,
    entered = false;
  const positive = balance.map(() => 0);
  for (const e of book.entries) {
    const { turn, from, to, amount, reason } = e;
    if (from === null) inc(m, 'in', amount);
    else if (to === null) inc(m, 'out', amount);
    else inc(m, 'transfers', amount);
    if (from !== null) {
      balance[from] -= amount;
      assert(balance[from] >= -10);
      if (balance[from] === -10) floor = true;
      if (balance[from] < 0 && debt[from] === null) {
        assert.equal(reason, 'duel');
        entered = true;
        inc(m, 'episodes');
        debt[from] = turn;
      }
    }
    if (to !== null) {
      balance[to] += amount;
      positive[to] += e.fresh;
      if (balance[to] >= 0 && debt[to] !== null) {
        inc(m, 'repaid');
        inc(m, 'recoveryTurns', turn - debt[to]);
        debt[to] = null;
      }
    }
    if (reason === 'credit') inc(m, 'credit');
    if (reason === 'shop') inc(m, 'spending', amount);
    if (reason === 'bet') inc(m, 'risk', amount);
    if (reason === 'payout') inc(m, 'returns', amount);
  }
  assert.deepEqual(balance, book.cash);
  assert.deepEqual(positive, book.earned);
  assert.equal(book.holds.size, 0);
  inc(m, 'floor', +floor);
  inc(m, 'debtGames', +entered);
  inc(m, 'endDebt', +debt.some((d) => d !== null));
  let prior = leaders(frames[0]),
    last = balance.map(() => -Infinity);
  const streak = balance.map(() => 0);
  let max = 0;
  for (let t = 1; t < frames.length; t++) {
    const f = frames[t];
    assert(
      f.scores.every((n) => Number.isInteger(n) && n >= 0) && f.counts.every((n) => n >= 0 && n <= 3),
    );
    const top = leaders(f);
    if (!top.some((i) => prior.includes(i))) inc(m, 'leaderChanges');
    prior = top;
    inc(m, 'offers', f.starChecks.length);
    inc(m, 'short', f.starChecks.filter((x) => x.short).length);
    inc(m, 'casino', f.visits.filter((v) => v.type === 'casino').length);
    for (const v of f.visits) if (v.type === 'casino') inc(m, 'casinoStarNet', v.starChange);
    for (const e of f.items) {
      if (e.type === 'buy') inc(m, 'buys');
      if (e.type === 'attack') {
        const i = e.target >> 1;
        targets[i]++;
        inc(m, 'attacks');
        if (leaders(frames[t - 1]).includes(i)) inc(m, 'leaderAttacks');
      }
      if (e.type === 'block') inc(m, 'blocks');
    }
  }
  const mid = frames[20 * width];
  inc(m, 'behindToTop', +prior.some((i) => mid.scores[i] < Math.max(...mid.scores)));
  inc(m, 'repeatTargets', targets.filter((n) => n >= 2).length);
  const kinds = (m.kinds ??= {}),
    effects = (m.effects ??= {}),
    groups = (m.groups ??= {});
  for (const e of encounterLog) {
    const row = (kinds[e.kind] ??= {});
    inc(row, 'n');
    inc(
      m,
      'seconds',
      { duel: 30, challenge: 30, solo: 20, boss: 10, trick: 5, chance: 10 }[e.kind] +
        (e.auction ? 15 : 0),
    );
    if (e.kind === 'chance' && e.requested === 6) inc(row, 'stopped');
    if (!e.leadersBefore.some((i) => e.leadersAfter.includes(i))) inc(row, 'lead');
    const key = e.stake ?? e.effect ?? e.reward ?? 'challenge';
    inc(effects, e.kind + '/' + key);
    if (e.kind === 'chance' && e.offered) inc(row, 'rare');
    if (e.kind === 'solo' && e.hard) inc(row, 'hard');
    if (e.kind === 'duel') {
      if (e.raise) {
        inc(row, 'proposed');
        if (e.raise.accept) inc(row, 'accepted');
      }
      if (e.leadersBefore.includes(e.rival)) inc(row, 'challengedLeader');
      if (e.lineups[0].length === 2) inc(row, 'paired');
    }
    if (e.kind === 'boss' && e.auction) inc(row, 'tie', +!!e.auction.flips.length);
    if (e.market) {
      inc(m, 'eligible', e.market.eligible.length);
      inc(m, 'rejected', e.market.rejected);
      inc(m, 'slips', e.market.slips.length);
      for (const { team } of e.market.eligible)
        inc((groups[book.members[team].length] ??= {}), 'eligible');
      for (const s of e.market.slips) {
        const group = groups[book.members[s.team].length];
        inc(group, 'bets');
        inc(group, 'stake', s.amount);
        inc(group, 'net', s.paid - s.amount);
      }
    }

    for (const [i, delta] of e.delta.entries()) {
      if (delta < 0 || e.stars[i] < 0) {
        streak[i] = e.turn - last[i] <= width ? streak[i] + 1 : 1;
        last[i] = e.turn;
        max = Math.max(max, streak[i]);
      }
      if (e.stars[i] > 0) inc(row, 'gain', e.stars[i]);
      if (e.stars[i] < 0) inc(row, 'loss', -e.stars[i]);
      inc(row, 'netCoins', delta);
      const start = e.cashBefore[i],
        end = start + delta;
      if (start < e.askingBefore && end >= e.asking) inc(row, 'enabled');
      if (start >= e.askingBefore && end < e.asking) inc(row, 'lostFunds');
    }
  }
  inc(m, 'badRun', +(max >= 3));
  inc(
    m,
    'endStars',
    frames.at(-1).scores.reduce((a, b) => a + b),
  );
}
for (const { players, trio, rows } of controls) {
  for (const strategy of strategies) {
    const result = {
      players,
      trio,
      strategy,
      full: {},
      noBets: {},
      base: 0,
      fewer: 0,
      equal: 0,
      more: 0,
    };
    for (let seed = 1; seed <= 100; seed++) {
      const settings = { players, trio, rounds: 40, strategy, seed };
      try {
        const base = run(settings);
        result.base += base.star.activation - 1;
        for (const betting of [false, true]) {
          const r = run({ ...settings, encounters: true, betting });
          for (let t = 1; t < r.frames.length; t++) {
            assert.equal(r.frames[t].die, base.frames[t].die);
            assert.equal(r.frames[t].mini?.team, base.frames[t].mini?.team);
          }
          if (seed === 1) {
            const copy = replay(JSON.parse(JSON.stringify(r.record)));
            for (const k of ['frames', 'book', 'encounterLog', 'pawns']) assert.deepEqual(copy[k], r[k]);
          }
          collect(betting ? result.full : result.noBets, r);
          if (betting) {
            const delta = r.star.activation - base.star.activation;
            result[delta < 0 ? 'fewer' : delta > 0 ? 'more' : 'equal']++;
          }
        }
      } catch (e) {
        console.error(settings);
        throw e;
      }
    }
    if (rows[strategy]) assert.equal(result.base, rows[strategy].sales);
    console.log(JSON.stringify(result));
  }
}
