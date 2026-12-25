'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Streams, schedule, authority, receive, Ledger } = require('./foundation.cjs');
const { run, replay } = require('./match.cjs');
const historical = require('./historical.cjs');
const example = { players: 7, trio: true, seed: 37, rounds: 7 };
const plan = schedule(example);
const ledger = (start) => new Ledger(plan, start);

test('fixed order, scoring dice and controllers agree with the host preview for all legal rosters', () => {
  for (let players = 3; players <= 10; players++) {
    for (const trio of [false, true]) {
      if (trio && ![7, 9].includes(players)) {
        assert.throws(() => schedule({ ...example, players, trio }));
        continue;
      }
      for (let seed = 1; seed <= 100; seed++) {
        const s = schedule({ players, trio, seed, rounds: 7 });
        const h = historical(7).hostPlan(players, trio, seed);
        assert.deepEqual(
          s.order,
          h.roll.teams.map((t) => t.id),
        );
        assert.deepEqual(
          s.teams.map((t) => t.controllers),
          h.controllers,
        );
        assert.equal(new Set(s.teams.flatMap((t) => t.controllers)).size, players);
        for (const team of s.teams) {
          const scoring = team.dice.filter((d) => d.scoring);
          assert.equal(scoring.length, 2);
          assert.equal(team.total, scoring[0].face + scoring[1].face);
        }
        for (const move of s.turns) {
          const { team, pawn, player, round, turn } = move;
          assert.deepEqual({ team, pawn, player }, h.move(team, round));
          const rights = authority(s, turn, team);
          assert.equal(rights.mover, player);
          assert.equal(rights.bags[pawn], player);
          assert.deepEqual(rights.duel, h.roles(team, round).duel);
        }
      }
    }
  }
});

test('trio A1 B2 C1 A2 B1 C2, challenged lineup and last-round eligibility', () => {
  const {
    controllers: [a, b, c],
    pawns: [one, two],
  } = plan.teams[2];
  assert.deepEqual(
    plan.moves[2].slice(0, 6).map((m) => [m.player, m.pawn]),
    [
      [a, one],
      [b, two],
      [c, one],
      [a, two],
      [b, one],
      [c, two],
    ],
  );
  const first = plan.moves[2][0];
  assert.deepEqual(authority(plan, first.turn + 1, 2).duel, [b, c]);
  assert.equal(plan.byPawn[one][2].round, first.round + 4);
  const last = plan.turns.at(-3);
  assert.equal(plan.nextTeam(last.team, last.turn), undefined);
  for (const m of plan.turns.slice(-2)) {
    assert.equal(plan.nextTeam(m.team, last.turn), m);
    assert.equal(plan.nextPawn(m.pawn, last.turn), m);
    assert.equal(plan.nextPawn(m.pawn ^ 1, last.turn), undefined);
  }
});

test('Q250 full bag needs its controller, decline is atomic, free slots accept automatically', () => {
  for (const trio of [true, false]) {
    const s = schedule({ ...example, trio }),
      team = s.teams.at(-1);
    const [from, to] = team.pawns,
      [actor, other = actor] = team.controllers;
    const turn = s.moves[team.team][0].turn;
    const bags = s.byPawn.map(() => []);
    bags[from] = [1, 2, 3];
    bags[to] = [4, 5, 6];
    const send = (player, discard) =>
      receive(s, turn, bags, { from, slot: 1, actor, answer: { player, discard } });
    assert.throws(() => send(trio ? actor : 1, 0), /wrong recipient/);
    assert.equal(send(other, null), bags);
    const result = send(other, 1);
    assert.deepEqual(result[from], [1, 3]);
    assert.deepEqual(result[to], [4, 6, 2]);
    assert.deepEqual(
      receive(s, turn, bags, { from: to, slot: 0, actor: other, answer: { player: actor, discard: 0 } })[
        from
      ],
      [2, 3, 4],
    );
    bags[to].pop();
    assert.deepEqual(receive(s, turn, bags, { from, slot: 1, actor })[to], [4, 5, 2]);
  }
});

test('private holds edit, cancel, reject overspend and settle exactly once', () => {
  const book = ledger(15);
  const [a, b] = plan.teams[0].controllers;
  book.reserve('a', 0, a, 10);
  assert.throws(() => book.reserve('b', 0, b, 6), /insufficient/);
  assert.throws(() => book.reserve('a', 0, b, 0), /owner/);
  assert.throws(() => book.reserve('c', 0, 7, 1), /teammate/);
  book.reserve('a', 0, a, 8);
  book.reserve('b', 0, b, 7);
  assert.equal(book.available(0), 0);
  assert.throws(() => book.post({ id: 'spend', from: 0, reason: 'shop', amount: 1 }));
  assert.throws(() => book.close(1));
  book.reserve('b', 0, b, 0);
  const payment = { id: 'a', player: a, from: 0, to: 1, reason: 'bet', amount: 8 };
  assert.throws(() => book.post({ ...payment, player: b }));
  book.post(payment);
  assert.throws(() => book.post(payment), /duplicate/);
  assert.deepEqual(book.cash, [7, 23, 15]);
  assert.equal(book.available(0), 7);
  assert.equal(book.entries.length, 1);
  book.close(1);
});

test('debt floor, one credit bet per episode and recovery through zero', () => {
  const book = ledger(0);
  const duel = { from: 0, to: 1, reason: 'duel', amount: 5 };
  const bet = { from: 0, reason: 'credit', amount: 2, stake: 2 };
  book.post({ ...duel, id: 'd1' });
  book.post({ ...bet, id: 'c1' });
  assert.throws(() => book.post({ ...bet, id: 'c2' }), /credit/);
  assert.throws(() => book.post({ ...duel, id: 'd2' }), /insufficient/);
  assert.throws(() => book.post({ id: 'red', from: 0, reason: 'red', amount: 1 }));
  book.post({ ...duel, id: 'd2', amount: 3 });
  assert.equal(book.cash[0], -10);
  book.post({ id: 'g', reason: 'game', to: 0, amount: 10 });
  assert.equal(book.used[0], false);
  book.post({ ...duel, id: 'd3' });
  book.post({ ...bet, id: 'c2' });
  assert.equal(book.cash[0], -7);
});

test('Q255 fresh receipts, principal, positive swap difference and explicit round close', () => {
  const book = ledger(40);
  book.post({ id: 'stake', reason: 'bet', from: 0, amount: 20 });
  book.post({ id: 'return', reason: 'bet', to: 0, amount: 40, principal: 20 });
  book.post({ id: 'buy', reason: 'shop', from: 0, amount: 5 });
  book.post({ id: 'deposit', reason: 'deposit', from: 0, amount: 5 });
  book.post({ id: 'refund', reason: 'refund', to: 0, amount: 5 });
  assert.deepEqual(book.earned, [20, 0, 0]);
  for (let round = 1; round <= 4; round++) book.close(round);
  book.post({ id: 'mature', reason: 'maturity', to: 0, amount: 15, principal: 5 });
  book.post({ id: 'spend', reason: 'shop', from: 1, amount: 25 });
  book.post({ id: 'swap', reason: 'swap', from: 2, to: 1, amount: 25 });
  book.close(5);
  assert.deepEqual(book.earned, [30, 25, 0]);
  assert.deepEqual(book.best, [20, 25, 0]);
});

test('stream isolation, checkpointed draw and rejected stale replay input', () => {
  const streams = new Streams();
  streams.draw('stars', 9)();
  const restored = new Streams(streams.state);
  streams.draw('dice', 5)();
  assert.equal(streams.draw('stars', 9)(), restored.draw('stars', 9)());
  const { record } = run({ ...example, rounds: 40 });
  assert(record.inputs.length);
  record.inputs[0].player = 99;
  assert.throws(() => replay(record), /unauthorized/);
});

test('all ten configurations replay across short, odd, default and longer schedules', () => {
  for (const players of [3, 4, 5, 6, 7, 8, 9, 10]) {
    for (const trio of [7, 9].includes(players) ? [true, false] : [false]) {
      for (const rounds of [1, 7, 40, 47]) {
        const result = run({ players, trio, rounds, seed: 37 });
        const { calendar, book, frames, record, pawns, star } = result;
        const again = replay(JSON.parse(JSON.stringify(record)));
        for (const key of ['frames', 'book', 'pawns', 'star', 'record'])
          assert.deepEqual(again[key], result[key]);
        const width = calendar.teams.length;
        assert.equal(frames.length, rounds * width + 1);
        assert.equal(calendar.events.length, rounds * (width + 2));
        assert.equal(pawns.length, 2 * width);
        assert.equal(book.round, rounds + 1);
        assert.equal(book.entries.filter((e) => e.reason === 'game').length, rounds);
        assert.equal(frames.at(-1).mini.coins, 6);
        assert.equal(star.activation, 1 + book.entries.filter((e) => e.reason === 'star').length);
        for (const moves of calendar.byPawn) assert(Math.abs(moves.length - rounds / 2) <= 0.5);
        for (const pawn of pawns) assert.equal(pawn.trail.at(-1), pawn.position);
        for (const m of calendar.turns) {
          const f = frames[m.turn];
          assert.deepEqual([f.player, f.p, f.owner], [m.player, m.pawn, m.team]);
          assert.equal(!!f.mini, m.turn % width === 0);
          assert(f.coins.every((c) => c >= -10));
        }
        const bank = book.entries.reduce(
          (n, e) => n + (e.from === null ? e.amount : e.to === null ? -e.amount : 0),
          0,
        );
        assert.equal(
          book.cash.reduce((a, b) => a + b),
          15 * width + bank,
        );
      }
    }
  }
});
