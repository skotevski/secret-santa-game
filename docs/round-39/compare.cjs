'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const historical = require('./historical.cjs');
const { run } = require('./match.cjs');
const baseline = fs
  .readFileSync(require.resolve('../round-38/results.jsonl'), 'utf8')
  .trim()
  .split('\n')
  .map(JSON.parse);
const fields = [
  'owner',
  'p',
  'die',
  'roll',
  'landed',
  'price',
  'now',
  'preview',
  'quarter',
  'mask',
  'paid',
  'delta',
];
let turns = 0;
for (const expected of baseline) {
  const { teams, rounds, n } = expected,
    players = teams * 2;
  const old = historical(rounds);
  const row = { teams, rounds, n, short3: 0, short4: 0, short5: 0, empty: Array(6).fill(0) };
  for (let seed = 1; seed <= n; seed++) {
    const settings = { players, rounds, seed, regional: false };
    const control = old.simulate(seed, 4, old.sampleDecisions(seed), {}, 2, false, null, {
      players,
      boost: 6,
      prize: 4,
    });
    const { frames, book } = run(settings);
    assert.equal(frames.length, control.length);
    for (let t = 1; t < frames.length; t++) {
      const a = frames[t],
        b = control[t];
      turns++;
      for (const key of fields)
        if (a[key] !== b[key])
          assert.fail(JSON.stringify({ settings, t, key, actual: a[key], expected: b[key] }));
      for (const key of ['pos', 'coins', 'scores', 'counts', 'path']) {
        if (a[key].length !== b[key].length || a[key].some((v, i) => v !== b[key][i]))
          assert.fail(JSON.stringify({ settings, t, key, actual: a[key], expected: b[key] }));
      }
    }
    const data = old.awardData(frames);
    assert.deepEqual(data, old.awardData(control), JSON.stringify(settings));
    assert.deepEqual(book.earned, data[2].row, JSON.stringify(settings));
    assert.deepEqual(book.best, data[3].row, JSON.stringify(settings));
    data.forEach((d, i) => {
      if (!d.leaders.length) row.empty[i]++;
    });
    for (const k of [3, 4, 5]) {
      const result = old.finaleResult(frames.at(-1), data, seed, k);
      if (result.cards.length < k) row['short' + k]++;
    }
  }
  assert.deepEqual(row, expected);
  console.log(JSON.stringify(row));
}
console.error(turns + ' turns matched');
