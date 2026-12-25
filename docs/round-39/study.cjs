'use strict';
const assert = require('node:assert/strict');
const { run, replay } = require('./match.cjs');
const rounds = 40,
  n = 100;
for (let players = 3; players <= 11; players++) {
  for (const trio of [7, 9, 11].includes(players) ? [false, true] : [false]) {
    const teams = trio ? Math.floor(players / 2) : Math.ceil(players / 2);
    const turns = rounds * teams,
      window = teams * 4;
    const row = {
      players,
      trio,
      teams,
      turns,
      n,
      controlSales: 0,
      sales: 0,
      fewer: 0,
      same: 0,
      more: 0,
      events: {},
      charges: { toll: 0, trap: 0 },
      post200Pulls: 0,
      forced: 0,
      offers: 0,
      sold: 0,
      firstForcedSeed: null,
    };
    for (let seed = 1; seed <= n; seed++) {
      const settings = { players, trio, rounds, seed };
      const control = run({ ...settings, regional: false });
      const result = run(settings);
      const { frames, calendar, book } = result;
      assert.equal(frames.length, turns + 1);
      assert.equal(calendar.teams.length, teams);
      assert(calendar.byPawn.every((moves) => moves.length === 20));
      assert.equal(book.entries.filter((e) => e.reason === 'game').length, rounds);
      assert.equal(new Set(calendar.teams.flatMap((t) => t.controllers)).size, players);
      row.controlSales += control.star.activation - 1;
      row.sales += result.star.activation - 1;
      const delta = result.star.activation - control.star.activation;
      row[delta < 0 ? 'fewer' : delta > 0 ? 'more' : 'same']++;
      const income = Array(teams).fill(15);
      for (const e of book.entries) {
        if (e.from !== null) income[e.from] -= e.amount;
        if (e.to !== null) income[e.to] += e.amount;
        if (e.reason in row.charges) row.charges[e.reason]++;
      }
      assert.deepEqual(income, book.cash);
      for (let t = 1; t <= turns; t++) {
        const f = frames[t];
        assert.equal(f.die, control.frames[t].die);
        assert.deepEqual(f.mini, control.frames[t].mini);
        assert(f.coins.every((c) => Number.isInteger(c) && c >= -10));
        assert(f.pos.every(Boolean));
        for (const { kind } of f.changes) row.events[kind] = (row.events[kind] ?? 0) + 1;
        if (t > 200) row.post200Pulls += f.pulls - frames[t - 1].pulls;
      }
      if (seed === 1 || players === 11)
        assert.deepEqual(replay(JSON.parse(JSON.stringify(result.record))).frames, frames);
      // One conditional branch per eligible match, no automatic Boss outcome in the base arm.
      const t = frames.findIndex((f, i) => f.landed === 'boss' && i + window <= turns);
      if (t < 0) continue;
      row.forced++;
      row.firstForcedSeed ??= seed;
      const branch = run({ ...settings, scenario: { turns: { [t]: { after: [{ kind: 'surge' }] } } } });
      const checks = branch.frames.slice(t + 1, t + window + 1).flatMap((f) => f.starChecks);
      const doubled = checks.filter((c) => c.price === 2 * c.ordinary);
      if (doubled.length) row.offers++;
      if (doubled.some((c) => !c.short && !c.declined)) row.sold++;
      assert(doubled.filter((c) => !c.short && !c.declined).length <= 1);
      assert.equal(branch.frames[t].asking, frames[t].price * 2);
      if (t + window < turns) assert.equal(branch.frames[t + window + 1].surgeUntil, 0);
    }
    if (teams === 6) assert(row.post200Pulls > 0);
    console.log(JSON.stringify(row));
  }
}
