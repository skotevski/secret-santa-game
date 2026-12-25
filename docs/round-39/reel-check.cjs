'use strict';
// One first visit per independent seed, with both teams able to exchange stars.
const assert = require('node:assert/strict');
const { Streams } = require('./foundation.cjs');
const { Encounters } = require('./encounters.cjs');
const book = {
  members: [
    [1, 2],
    [3, 4],
  ],
  cash: [10, 15],
};
const visits = 100000;
let included = 0,
  stopped = 0;
for (let seed = 1; seed <= visits; seed++) {
  const streams = new Streams();
  const e = new Encounters({ book, packs: [[], [], [], []] }, [1, 2], streams.draw.bind(streams), seed);
  e.transfer = () => {};
  book.available = (i) => book.cash[i];
  const row = e.chance({});
  if (row.offered) included++;
  if (row.requested === 6) {
    assert(row.offered);
    assert.deepEqual(e.scores, [2, 1]);
    stopped++;
  }
}
console.log({ visits, included, stopped });
