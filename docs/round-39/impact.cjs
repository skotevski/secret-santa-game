'use strict';
// One example of each kind per seed/layout, chosen before looking at the alternate result.
const assert = require('node:assert/strict');
const { run } = require('./match.cjs');
const layouts = require('node:fs')
  .readFileSync(require.resolve('./stage2.jsonl'), 'utf8')
  .trim()
  .split('\n')
  .map(JSON.parse);
const total = {
  withActive: 0,
  withoutActiveNoSale: 0,
  shortAfterSpending: 0,
  skipBuyNowSale: 0,
  examples: {},
};
for (const { players, trio, n } of layouts) {
  for (let seed = 1; seed <= n; seed++) {
    const settings = { players, trio, rounds: 40, seed, strategy: 'balanced' };
    const { frames } = run(settings);
    const lastBuy = [];
    let active = false,
      short = false;
    for (let t = 1; t < frames.length && !(active && short); t++) {
      const f = frames[t];
      if (
        !active &&
        f.claim &&
        f.power.id !== undefined &&
        f.starChecks.some((c) => c.via !== 'waiting' && !c.caught && !c.short && !c.declined)
      ) {
        active = true;
        total.withActive++;
        const alt = run({ ...settings, scenario: { turns: { [t]: { use: false } } } }).frames;
        assert.deepEqual(alt[t - 1], frames[t - 1]);
        assert.equal(alt[t].die, f.die);
        if (!alt[t].claim) {
          total.withoutActiveNoSale++;
          total.examples.active ??= { ...settings, turn: t, id: f.power.id };
        }
      }
      if (f.items.some((e) => e.type === 'spent' && e.amount > 0)) lastBuy[f.owner] = t;
      if (
        !short &&
        f.starChecks.some((c) => c.short > 0 && c.spend >= c.short) &&
        !f.claim &&
        lastBuy[f.owner]
      ) {
        const buy = lastBuy[f.owner];
        short = true;
        total.shortAfterSpending++;
        // Skip every shop purchase on that one move. Allow subsequent choices to respond.
        const shops = frames[buy].items.filter((e) => e.type === 'visit').map(() => []);
        const alt = run({ ...settings, scenario: { turns: { [buy]: { shops } } } }).frames;
        assert.deepEqual(alt[buy - 1], frames[buy - 1]);
        if (alt[t].claim) {
          total.skipBuyNowSale++;
          total.examples.spending ??= { ...settings, buy, turn: t };
        }
      }
      if (f.claim) lastBuy[f.owner] = 0;
    }
  }
}
console.log(JSON.stringify(total, null, 2));
