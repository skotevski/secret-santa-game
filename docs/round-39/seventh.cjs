'use strict';
const assert = require('node:assert/strict');
const { run, replay } = require('./match.cjs');
const { categories, finish } = require('./competition.cjs');
const { layouts, setup, add, group, limits } = require('./trials.cjs');

const { sensitivity } = require('./casino-check.cjs');

const near = [0, 0, 58, 48, 40, 36, 32],
  slow = [0, 0, 52, 44, 36, 32, 28];
const light = { team: 1 / 3, minimum: 2, strength: 0.2 };
const candidate = {
  format: 'moreTeam',
  waitPriority: true,
  form: true,
  odds: 'performance',
  refine: light,
};
const quant = (a, p) => a.slice().sort((a, b) => a - b)[Math.ceil(p * a.length) - 1];
function sample(s, rounds, lab = {}, strategy = 'balanced', stage7 = true, verify = false) {
  const { players, trio, seed } = s;
  const args = {
    players,
    trio,
    seed,
    rounds,
    strategy,
    competition: {
      lab,
      ...(lab.format === 'teamScored' ? { model: 'team' } : {}),
      ...(stage7 ? { stage7: true } : {}),
    },
  };
  try {
    const r = run(args),
      b = r.book;
    assert.equal(b.holds.size, 0);
    assert.equal(b.round, rounds + 1);
    assert(b.cash.every((x) => Number.isSafeInteger(x) && x >= -10));
    assert(r.pawns.every((p) => p.bag.length <= 3));
    assert.equal(r.frames.at(-1).mini.people.length, players);
    assert.equal(
      b.entries.filter((e) => e.reason === 'game').length,
      r.competition.data[4].values.reduce((a, b) => a + b),
    );
    assert.equal(
      r.competition.data[5].values.reduce((a, b) => a + b),
      r.encounterLog.filter((x) => ['challenge', 'duel'].includes(x.kind)).length,
    );
    if (verify) {
      const copy = replay(JSON.parse(JSON.stringify(r.record)));
      for (const key of ['competition', 'frames', 'book', 'pawns', 'predictions', 'encounterLog'])
        assert.deepEqual(copy[key], r[key]);
    }
    return r;
  } catch (e) {
    console.error(JSON.stringify(args));
    throw e;
  }
}
function score(a, r, focus) {
  const l = limits(r);
  for (const [i, c] of l.entries()) {
    add(a, 'w' + i, +(c.winner === focus));
    add(a, 'shortage' + i, +(c.cards.length < i));
    add(a, 'lost' + i, +(c.before.top.length === 1 && c.before.top[0] !== c.winner));
  }
  const c = r.competition;
  add(a, 'sole', +(c.before.top.length === 1));
  add(a, 'n');
  a.bits = (a.bits ?? '') + Number(c.winner === focus);
  for (const card of c.cards) if (card.winner === focus) add(a, 'award' + card.ix);
}
function casino(d) {
  const rows = {};
  for (const rounds of [10, 40, 60])
    for (let seed = 1901; seed <= 2000; seed++) {
      const s = setup(d, seed),
        k = s.focus;
      for (const policy of ['normal', 'avoid', 'large', 'chase', 'mixed', 'against']) {
        const lab = {
          focus: k,
          casino: policy === 'against' ? 'normal' : policy,
          otherCasino: policy === 'against' ? 'large' : 'normal',
        };
        if (policy === 'mixed')
          lab.casinoTeams = Array.from(
            { length: s.n },
            (_, i) => ['normal', 'avoid', 'large', 'chase', 'pass', 'rescue'][(i + seed) % 6],
          );
        const r = sample(s, rounds, lab, 'balanced', true, seed === 1901),
          a = group(group(rows, rounds), policy);
        const c = r.competition;
        const old = categories(r.book, r.duelWins);
        const control = finish(r.frames.at(-1), old, r.book.members, seed);
        const check = sensitivity({ ...r, competition: { ...control, data: old } });
        assert.equal(check.separate, c.winner);
        if (seed === 1901) {
          const b = sample(s, rounds, lab, 'balanced', false);
          assert.deepEqual(r.book, b.book);
          assert.deepEqual(r.frames, b.frames);
          assert.deepEqual(control.cards, b.competition.cards);
        }
        score(a, r, k);
        a.old = (a.old ?? '') + Number(control.winner === k);
        add(a, 'championChange', +(control.winner !== c.winner));
        add(a, 'profit', c.data[1].values[k]);
        add(a, 'bought', r.book.entries.filter((e) => e.reason === 'star' && e.from === k).length);
        add(a, 'excluded', old[2].values[k] - c.data[2].values[k]);
      }
    }
  return rows;
}
const prices = {
  live: { odds: 'live' },
  prior: { odds: 'prior' },
  original: {},
  light: { refine: light },
  moderate: { refine: { ...light, strength: 0.5 } },
  immediate: { refine: { ...light, minimum: 0 } },
  individual: { refine: { ...light, team: 0 } },
  equalWeight: { refine: { ...light, team: 1 } },
  randomRound: { refine: light, randomRound: true },
};
function pricing(d) {
  const rows = {};
  for (let seed = 2001; seed <= 2100; seed++) {
    const s = setup(d, seed),
      k = s.focus;
    for (const [price, patch] of Object.entries(prices)) {
      for (const bot of ['random', 'late', 'favorite']) {
        const lab = { ...candidate, refine: undefined, profiles: s.roles, focus: k, bot, ...patch };
        const r = sample(s, 40, lab, 'balanced', true, seed === 2001),
          a = group(group(rows, price), bot);
        add(a, 'n');
        a.bits = (a.bits ?? '') + Number(r.competition.winner === k);
        const events = r.encounterLog.filter((e) => e.market);
        assert.equal(events.length, r.predictions.length);
        for (const [j, e] of events.entries()) {
          const q = r.predictions[j],
            m = e.market,
            [x, y] = m.locked,
            p = y / (x + y);
          const win = Number(q.win);
          assert.equal(win, 1 - m.side);
          add(a, 'markets');
          add(a, 'brier', (win - p) ** 2);
          add(a, 'prior', (win - q.prior) ** 2);
          add(a, 'adjusted', +(Math.abs(p - q.prior) > 1e-6));
          add(a, 'error', (p - q.actual) ** 2);
          for (const slip of m.slips) {
            add(a, 'stake', slip.amount);
            add(a, 'profit', slip.paid - slip.amount);
            const prob = slip.side === 2 ? 1 / 3 : slip.side ? 1 - q.actual : q.actual;
            add(a, 'expected', prob * slip.gross - slip.amount);
            add(a, 'rounding', prob * (slip.gross - slip.amount * m.locked[slip.side]));
            const v = group(group(a, 'profiles'), s.roles[slip.player - 1]);
            add(v, 'stake', slip.amount);
            add(v, 'net', slip.paid - slip.amount);
            if (slip.team === k) {
              add(a, 'ownRisk', slip.amount);
              add(a, 'ownNet', slip.paid - slip.amount);
              add(a, 'ownExpected', prob * slip.gross - slip.amount);
              add(a, 'count');
            }
          }
        }
      }
    }
  }
  return rows;
}
module.exports = { candidate, light, near, slow, quant, prices, sample, score };
if (require.main === module)
  for (const { players, trio } of layouts) {
    const d = { players, trio };
    const fn = { casino, pricing }[process.argv[2]];
    assert(fn);
    console.log(JSON.stringify({ ...d, rows: fn(d) }));
  }
