'use strict';
const assert = require('node:assert/strict');
const { run, replay } = require('./match.cjs');
const { layouts } = require('./championship-study.cjs');
const { finish } = require('./competition.cjs');
const { profiles } = require('./trial.cjs');
const { Streams } = require('./foundation.cjs');
const { initial } = require('./encounters.cjs');
const add = (r, k, n = 1) => (r[k] = (r[k] ?? 0) + n);
const group = (r, k) => (r[k] ??= {});
function setup(d, seed) {
  const { players, trio } = d,
    n = trio ? players >> 1 : Math.ceil(players / 2);
  const rng = new Streams().draw('roster', initial(seed + 2000000, players * 2 + Number(trio), 1));
  const focus = Math.floor(rng() * n),
    partner = (focus + 1) % n;
  const types = Object.keys(profiles);
  const roles = Array.from({ length: players }, () => types[Math.floor(rng() * types.length)]);
  return { players, trio, n, seed, focus, partner, roles };
}
function trial(s, lab = {}, options = {}) {
  const { players, trio, seed } = s;
  const args = { players, trio, seed, rounds: 40, competition: { lab }, ...options };
  try {
    const r = run(args);
    assert.equal(r.book.holds.size, 0);
    assert(r.book.cash.every((x) => x >= -10));
    assert.equal(r.book.round, 41);
    if (seed === 1101 || seed === 1501) {
      const other = replay(JSON.parse(JSON.stringify(r.record)));
      for (const k of ['book', 'competition', 'frames', 'predictions']) assert.deepEqual(other[k], r[k]);
    }
    return r;
  } catch (e) {
    console.error(args);
    throw e;
  }
}
function limits(r) {
  return Array.from({ length: 6 }, (_, k) =>
    k === 3
      ? r.competition
      : finish(
          r.frames.at(-1),
          r.competition.data,
          r.book.members,
          r.record.settings.seed,
          k,
          r.record.settings.competition,
        ),
  );
}
function compare(row, team, results, control) {
  const v = results.map((c) => +(c.winner === team));
  for (let i = 0; i < v.length; i++) add(row, 'wins' + i, v[i]);
  const delta = v[3] - Number(control.winner === team);
  add(row, 'gained', +(delta > 0));
  add(row, 'lost', +(delta < 0));
  add(row, 'matches');
}
module.exports = { trial, limits, compare, setup, add, group, layouts };
