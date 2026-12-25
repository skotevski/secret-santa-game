'use strict';
const assert = require('node:assert/strict');
const { initial } = require('./encounters.cjs');
const { Streams } = require('./foundation.cjs');
const { awardOrder } = require('./historical.cjs')(40);
const { ability } = require('./trial.cjs');
const names = ['High Roller', 'Casino Ace', 'Top Earner', 'Best Round', 'Minigame Champion', 'Duelist'];
function shuffle(values, r) {
  const a = values.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
function draw(values, weight, r) {
  const weights = values.map(weight);
  let target = r() * weights.reduce((a, b) => a + b, 0);
  return values.find((_, i) => (target -= weights[i]) < 0) ?? values.at(-1);
}
function settle(book, people, winners, round, finale) {
  assert(book.round === round && winners.length && new Set(winners).size === winners.length);
  assert(!book.entries.some((e) => e.round === round && e.reason === 'game'), 'game already settled');
  const teams = [
    ...new Set(
      winners.map((p) => {
        const i = book.members.findIndex((m) => m.includes(p));
        assert(i >= 0 && people.includes(p));
        return i;
      }),
    ),
  ];
  const coins = finale ? 6 : 4;
  for (const to of teams) assert(!book.ids.has('scheduled/' + round + '/' + to));
  for (const to of teams)
    book.post({ id: 'scheduled/' + round + '/' + to, to, amount: coins, reason: 'game' });
  return { teams, coins };
}
// Slot numbers stand in for distinct games. Refill each pool in the same order
// to keep repeat gaps even when the host extends a match.
function scheduleGames(book, rounds, rng, seed, options) {
  const { members } = book,
    all = members.flat().sort((a, b) => a - b);
  const layout = 2 * all.length + Number(members.some((m) => m.length === 3));
  const stream = (i) => rng('scheduled/' + i, initial(seed, layout, 17 + i));
  const mix = stream(0),
    select = stream(1),
    outcome = stream(2),
    nominate = stream(3),
    sides = stream(4);
  const sizes = [12, 18],
    pools = sizes.map((n) =>
      shuffle(
        Array.from({ length: n }, (_, i) => i),
        mix,
      ),
    );
  const lab = options.lab;
  const score = lab ? stream(5) : null;
  const count = Math.max(1, Math.round(rounds * (lab?.allShare ?? 0.6)));
  const flags = shuffle(
    Array.from({ length: rounds - 1 }, (_, i) => Number(i < count - 1)),
    mix,
  ).concat(1);
  const index = [0, 0],
    stats = all.map((player) => ({
      player,
      appearances: 0,
      last: 0,
      longestGap: 0,
      wins: 0,
      automatic: 0,
      nominated: 0,
    }));
  const skill = (p) => options.skills?.[p - 1] ?? 1;
  assert(
    !options.skills ||
      (options.skills.length === all.length &&
        all.every((p) => Number.isFinite(skill(p)) && skill(p) > 0)),
  );
  assert(['mixed', 'team', 'individual'].includes(options.model ?? 'mixed'));
  return ({ round, finale }) => {
    assert(round === book.round && round <= rounds && finale === (round === rounds));
    const everyone = flags[round - 1],
      slot = pools[everyone][index[everyone]++ % sizes[everyone]];
    const selection = everyone ? 'all' : slot < 6 ? 'automatic' : 'nominated';
    let format = !everyone
      ? 'representative'
      : options.model && options.model !== 'mixed'
        ? options.model
        : slot < 6
          ? 'team'
          : slot < 12
            ? 'individual'
            : slot < 16
              ? 'alliance'
              : 'asymmetric';
    const category = (slot + Number(!everyone) * 3) % 5;
    const weight = (p) => skill(p) * ability(lab, p, category, round);
    if (everyone && lab?.format === 'moreTeam' && slot % 2 === 0) format = 'team';
    if (everyone && lab?.format === 'average') format = 'team';
    const people = everyone
      ? all.slice()
      : members.map((group, i) => {
          if (selection === 'nominated') {
            const p = options.nominations?.[round]?.[i] ?? draw(group, weight, nominate);
            assert(group.includes(p), 'invalid nominee');
            return p;
          }
          if (lab?.waitPriority) {
            const oldest = Math.min(...group.map((p) => stats[p - 1].last));
            if (round - oldest > 2)
              return draw(
                group.filter((p) => stats[p - 1].last === oldest),
                () => 1,
                select,
              );
          }
          const high = Math.max(...group.map((p) => stats[p - 1].appearances));
          return draw(
            group,
            (p) => 1 + high - stats[p - 1].appearances + round - 1 - stats[p - 1].last,
            select,
          );
        });
    const shuffled = shuffle(people, sides);
    const cut = format === 'asymmetric' ? 1 : Math.floor(people.length / 2);
    const sidesInPlay =
      format === 'team'
        ? members.map((m) => m.slice())
        : ['individual', 'representative'].includes(format)
          ? people.map((p) => [p])
          : [shuffled.slice(0, cut), shuffled.slice(cut)];
    let winners = draw(
      sidesInPlay,
      (side) => {
        if (
          lab?.thrower !== undefined &&
          round <= 10 &&
          ['representative', 'individual'].includes(format) &&
          members[lab.thrower].includes(side[0])
        )
          return 0;
        return side.reduce((n, p) => n + weight(p), 0) / side.length;
      },
      outcome,
    );
    if (everyone && lab?.format === 'average') {
      // Each member contributes one independent uniform score.
      const means = members.map(
        (group) => group.reduce((a, p) => a + score() * weight(p), 0) / group.length,
      );
      winners = members[means.indexOf(Math.max(...means))].slice();
    }
    let quota;
    if (everyone && lab?.format === 'quota') {
      // Diagnostic only. Retain the count of winning teams from the original draw.
      quota = members.filter((g) => g.some((p) => winners.includes(p))).length;
      winners = shuffle(members, score).slice(0, quota).flat();
      format = 'quota';
    }
    const payment = settle(book, people, winners, round, finale);
    for (const p of people) {
      const row = stats[p - 1];
      row.longestGap = Math.max(row.longestGap, round - row.last - 1);
      row.last = round;
      row.appearances++;
      if (!everyone) row[selection]++;
      if (winners.includes(p)) row.wins++;
    }
    return {
      round,
      finale,
      selection,
      format,
      ...(lab ? { category, quota } : {}),
      slot: (everyone ? 'A' : 'R') + slot,
      people,
      sides: sidesInPlay,
      winners,
      ...payment,
      ...(finale ? { stats } : {}),
    };
  };
}
// Q365 B changes only these two rankings. Keep the original ledger for
// reconciliation and for pre-Q365 replays. Include profit on spectator slips.
function awardEarnings(book) {
  const totals = book.cash.map(() => 0),
    best = totals.slice(),
    current = totals.slice();
  let round = 0;
  for (const e of book.entries) {
    if (e.round !== round) {
      assert(e.round > round);
      round = e.round;
      current.fill(0);
    }
    if (!e.fresh || ['casino', 'credit', 'ticket'].includes(e.reason)) continue;
    totals[e.to] += e.fresh;
    current[e.to] += e.fresh;
    best[e.to] = Math.max(best[e.to], current[e.to]);
  }
  return [totals, best];
}
function categories(book, duelWins, q365 = false) {
  const zero = () => book.cash.map(() => 0);
  const stake = zero(),
    profit = zero(),
    wins = zero();
  for (const e of book.entries) {
    if (e.reason === 'game') wins[e.to]++;
    if (['casino', 'credit'].includes(e.reason)) {
      const i = e.from ?? e.to;
      stake[i] += e.stake;
      profit[i] += e.from === null ? e.amount : -e.amount;
    }
  }
  return [
    stake,
    profit,
    ...(q365 ? awardEarnings(book) : [book.earned.slice(), book.best.slice()]),
    wins,
    duelWins.slice(),
  ].map((values, i) => {
    const high = Math.max(...values);
    return {
      name: names[i],
      values,
      leaders: values.flatMap((x, j) => (x === high && high > 0 ? [j] : [])),
    };
  });
}
function standings({ scores, coins }) {
  const rank = scores.map((_, i) => i).sort((a, b) => scores[b] - scores[a] || coins[b] - coins[a]);
  const top = rank.filter((i) => scores[i] === scores[rank[0]] && coins[i] === coins[rank[0]]);
  return { scores: scores.slice(), coins: coins.slice(), rank, top };
}
function finish(frame, data, members, seed, limit = 3, options = {}) {
  assert(Number.isInteger(limit) && limit >= 0 && limit <= 5);
  const rolls = new Streams();
  const r = (i) =>
    rolls.draw(
      'end/' + i,
      initial(
        seed + 1000000,
        2 * members.flat().length + Number(members.some((m) => m.length === 3)),
        24 + i,
      ),
    );
  const before = standings(frame),
    cards = [],
    bonus = members.map(() => 0);
  const scores = before.scores.slice(),
    coins = before.coins;
  for (const ix of limit ? awardOrder(seed, data, true).slice(0, limit) : []) {
    const { name, leaders } = data[ix];
    const winner = draw(leaders, () => 1, r(ix));
    scores[winner]++;
    bonus[winner]++;
    cards.push({ ix, name, winner, tied: leaders.length > 1, after: standings({ scores, coins }) });
  }
  const final = cards.at(-1)?.after ?? before;
  let winner = final.top[0],
    death = null;
  if (final.top.length > 1) {
    const nominees = final.top.map((team) => {
      const player = options.representatives?.[team] ?? draw(members[team], () => 1, r(8 + team));
      assert(members[team].includes(player), 'invalid sudden death representative');
      return { team, player };
    });
    const victor = draw(nominees, (n) => options.skills?.[n.player - 1] ?? 1, r(7));
    winner = victor.team;
    death = { nominees, victor };
  }
  return {
    limit,
    before,
    cards,
    bonus,
    final,
    death,
    winner,
    order: [winner, ...final.rank.filter((i) => i !== winner)],
  };
}
module.exports = { names, settle, scheduleGames, categories, standings, finish };
