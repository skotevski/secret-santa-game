'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { schedule, Ledger, Streams } = require('./foundation.cjs');
const { Inventory } = require('./inventory.cjs');
const { run, replay } = require('./match.cjs');
const { Betting, Auction } = require('./markets.cjs');
const { Encounters, bossNames, trickNames } = require('./encounters.cjs');
function lab({
  players = 4,
  trio = false,
  rounds = 10,
  seed = 1,
  setup = {},
  turns = {},
  strategy = 'saver',
  betting = true,
} = {}) {
  return run({
    players,
    trio,
    rounds,
    seed,
    encounters: true,
    betting,
    strategy,
    scenario: { setup, turns },
  });
}
function first(space, encounter, setup = {}, rounds = 10) {
  return lab({ rounds, setup: { ...setup, pos: { 2: space } }, turns: { 1: { die: 1, encounter } } })
    .frames[1];
}
function context(players = 6, turn = 1, trio = false) {
  const plan = schedule({ players, seed: 1, rounds: 10, trio });
  const book = new Ledger(plan, 15);
  book.turn = turn;
  const inv = new Inventory(
    plan,
    book,
    plan.byPawn.map(() => []),
    1,
  );
  inv.begin(plan.turns[turn - 1]);
  const scores = book.cash.map(() => 0),
    e = new Encounters(inv, scores, Streams.prototype.draw.bind(new Streams()), 1);
  const actions = [];
  const capture = (x) => actions.push(x);
  e.begin({
    price: 15,
    asking: () => 15,
    apply: capture,
    levers: () => [1, 2],
    lever: capture,
    swap: capture,
    canSignal: () => true,
    signal: capture,
    back: capture,
  });
  return { e, book, plan, inv, scores, actions };
}
test('choice precedes negotiated stake, either side can propose and an unfunded raise fails', () => {
  for (const by of [0, 1])
    for (const accept of [true, false]) {
      const d = first('p68', {
        stake: 'coins',
        raise: { by, ask: 12, accept },
        win: true,
        spin: false,
      }).duel;
      assert.equal(d.amount, accept ? 12 : d.raise.base);
      assert(d.raise.base <= 7);
      assert.deepEqual(d.delta, [-d.amount, d.amount]);
      assert.equal(d.spin, false);
      assert.equal(d.lineups[0][0], 3);
    }
  assert.throws(() => first('p68', { stake: 'coins', raise: { by: 0, ask: 16, accept: true } }));
});
test('weighted list without duplicates, format deck, solo fallback, trio roles and protected rivals', () => {
  const { e, book } = context(11, 1, true);
  const special = 4;
  e.deck = [false, true];
  book.cash.fill(0);
  book.cash[special] = 17;
  book.cash[e.team] = 15;
  const d = e.duel({ stake: 'ticket', win: true });
  assert.equal(d.rival, special);
  assert.deepEqual(d.lineups[1], book.members[special].slice(0, 2));
  assert.equal(e.duel({ stake: 'ticket' }).lineups[0].length, 1);
  const solo = context(3);
  solo.e.deck = [true];
  assert.equal(solo.e.duel({ stake: 'swap' }).lineups[1].length, 1);
  const z = context(11);
  assert.equal(new Set(z.e.duel({ stake: 'swap' }).options.map((o) => o.rival)).size, 3);
  z.book.cash.fill(2);
  z.book.cash[z.e.team] = 10;
  assert.throws(() => z.e.duel({ stake: 'coins' }), /unavailable/);
  const poor = context(4);
  poor.book.cash.fill(0);
  assert.equal(poor.e.duel({ stake: 'coins', creditNow: false }).amount, 5);
});
test('Duel debt stops at floor, no credit twice, deferred credit reaches a physical visit', () => {
  const { e, book } = context(4);
  book.cash[e.team] = -9;
  assert.equal(e.duel({ win: false, stake: 'coins' }).amount, 1);
  assert.equal(book.cash[e.team], -10);
  assert.throws(() => e.duel({ stake: 'coins' }));
  const immediate = first(
    'p68',
    { stake: 'coins', win: false, creditNow: true, profile: 2 },
    { cash: 0 },
  );
  assert.equal(immediate.duel.rescue.bets[0].stake, 5);
  // Pawn 3 reaches the casino after pawn 2 incurs the team's debt.
  const r = lab({
    setup: { cash: 0, pos: { 2: 'p68', 3: 'p28' } },
    turns: {
      1: { die: 1, encounter: { stake: 'coins', win: false, creditNow: false } },
      2: { die: 1 },
      3: { die: 1 },
    },
  });
  assert.equal(r.frames[1].duel.rescue, null);
  assert.equal(r.frames[3].visits[0].credit, true);
  assert.equal(r.book.entries.filter((e) => e.turn <= 3 && e.reason === 'credit').length, 1);
});
test('Duel item, dice, lever, ticket and insured star settlements', () => {
  const x = context(4, 15);
  x.inv.add(1, 'reward');
  x.e.put(0, { id: 5, since: 2 });
  x.e.duel({ stake: 'item', win: true });
  assert.equal(x.inv.packs[0].length, 0);
  const dice = context(4);
  dice.e.duel({ stake: 'dice', win: true });
  const [[pawn, to]] = dice.e.borrow;
  const mod = [0, 0, 0, 0];
  assert.equal(dice.e.drain(pawn, 2, mod), 1);
  assert.equal(mod[to], 1);
  assert.equal(dice.e.drain(pawn, 4, mod), 4);
  dice.e.duel({ stake: 'lever' });
  assert.equal(dice.actions.length, 1);
  dice.e.draw.ticket = () => 0;
  dice.e.duel({ stake: 'ticket' });
  assert.equal(dice.book.entries.at(-1).reason, 'ticket');
  const stars = context(4, 15);
  stars.scores.fill(1);
  stars.e.put(0, { id: 24, since: 1 });
  assert(stars.e.duel({ stake: 'star', win: true }).insured);
  assert.deepEqual(stars.scores, [1, 2]);
});
test('Solo base, double, loss, movement conversion and item capacity', () => {
  const solo = (o) => first('p62', o);
  assert.equal(solo({ reward: 'coins', win: true, offer: false }).encounter.delta[1], 10);
  assert.equal(solo({ reward: 'coins', win: true, offer: true, hard: true }).encounter.delta[1], 20);
  assert.equal(solo({ win: false, offer: true, hard: true }).encounter.delta[1], -5);
  assert.equal(solo({ win: false, offer: false }).encounter.delta[1], 0);
  assert.equal(solo({ reward: 'item', win: true, offer: true, hard: true }).counts[2], 2);
  assert.equal(first('p62', { reward: 'move', win: true }, {}, 1).encounter.reward, 'coins');
  const r = lab({
    setup: { pos: { 2: 'p62' } },
    turns: {
      1: { die: 1, encounter: { reward: 'move', offer: true, hard: true, win: true } },
      5: { die: 1 },
    },
  });
  assert.equal(r.frames[5].roll, 7);
});
test('Boss hand, reveal and switch, all outcomes, protection bypass and sale price', () => {
  for (const effect of bossNames) {
    const f = first(
      't1',
      { effect, switch: true },
      { scores: [0, 1], bags: { 2: [24] }, now: 't3', next: 't6' },
    );
    const h = f.encounter;
    assert.equal(h.effect, effect);
    assert.equal(new Set(h.hand).size, h.hand.length);
    assert(h.hand.length >= 3 && h.hand.length <= 5);
    assert.equal(new Set([h.initial, h.shown, h.chosen]).size, 3);
    if (effect === 'robbery') {
      assert.equal(f.scores[1], 0);
      assert.equal(f.counts[2], 1);
    }
    if (effect === 'purge') assert.equal(f.counts[2], 0);
    assert.equal(f.price, 15);
    assert.equal(f.asking, effect === 'surge' ? 30 : 15);
  }
});
test('redistribution keeps debt with original team, transfers net gains once and favours lower ranks', () => {
  const { book, e, scores } = context();
  book.cash.splice(0, 3, 20, 0, -3);
  scores[0] = 2;
  e.boss({ effect: 'redistribute' });
  assert.deepEqual(book.cash, [6, 7, 4]);
  assert.deepEqual(book.earned, [0, 7, 7]);
  e.boss({ effect: 'donation', percent: 50 });
  assert.deepEqual(book.cash, [6, 4, 7]);
  e.boss({ effect: 'tax' });
  assert.deepEqual(book.cash, [3, 2, 4]);
});
test('bounty marks tied leaders and expires after two circuits', () => {
  const { e, scores } = context();
  scores[1] = scores[2] = 1;
  e.boss({ effect: 'bounty' });
  assert.deepEqual(e.bounty.marked, [1, 2]);
  assert.equal(e.awardBounty(0, 1), 10);
  assert.equal(e.awardBounty(1, 2), 0);
  e.inv.begin(e.plan.turns[7]);
  e.begin({});
  assert.equal(e.awardBounty(0, 1), 0);
});
test('auction edits, tie repeats, loser exemption, secret penalty and expired actions', () => {
  const { book } = context(),
    a = new Auction(book);
  const bid = (team, amount, ms, person = 0) =>
    a.edit({ team, player: book.members[team][person], amount, ms });
  assert(bid(0, 3, 1));
  assert(bid(0, 1, 3, 1));
  assert(bid(1, 1, 5));
  assert(bid(2, 7, 7));
  assert(!bid(1, 12, 15000));
  assert.equal(a.view(0, book.members[0][1]), 1);
  const draws = [0, 0, 0.9, 0.9, 0, 0.9];
  const result = a.lock(15000, () => draws.shift());
  assert.equal(result.flips.length, 3);
  assert.equal(result.loser, 1);
  assert.deepEqual(book.cash, [14, 15, 8]);
  assert.throws(() => a.lock(15000, Math.random));
  for (let penalty = 0; penalty <= 6; penalty++) {
    const z = context(4, 20);
    z.book.cash[0] = 4;
    const res = z.e.auction({ penalty, bids: [{ team: 1, player: 3, ms: 1, amount: 1 }] });
    assert.equal(res.fine, [4, 2, 4, 4, 4, 4, 0][penalty]);
  }
});
test('Trickster wheel, legal group fallback and Borrowed Time on a solo team', () => {
  for (const effect of trickNames) {
    const x = context(3);
    x.inv.add(1, 'test');
    const d = x.e.trick({ effect });
    assert.equal(d.effect, effect);
    if (effect === 'borrow') {
      const m = [0, 0, 0, 0];
      assert.equal(x.e.drain(x.e.pawn, 6, m), 3);
      assert.equal(m[x.e.pawn ^ 1], 3);
    }
  }
  const end = context(4, 20);
  assert.equal(end.e.trick({ effect: 'boost' }).effect, 'coins');
  end.book.cash[end.e.team] = 0;
  assert.equal(end.e.trick({ effect: 'reverse' }).effect, 'back');
});
test('Chance nominees, fixed teams on redraw, signed wallets, real bag swaps and rare inclusion', () => {
  const { e, book, scores, inv } = context(7, 1, true);
  const from = 2,
    to = 0,
    nominee = book.members[2][2];
  const stop = (exchange) => e.chance({ from, to, nominee, exchange, offered: exchange === 6 });
  assert.throws(() => e.chance({ from, to, nominee: 1, exchange: 0 }));
  assert.throws(() => e.chance({ from, to, nominee, exchange: 6, offered: false }));
  book.cash[from] = -4;
  book.cash[to] = 20;
  stop(2);
  assert.deepEqual([book.cash[from], book.cash[to]], [16, 0]);
  e.put(4, { id: 6, since: 0 });
  stop(4);
  assert.deepEqual(inv.packs[0], [6]);
  stop(4);
  stop(3);
  assert(inv.packs[0].includes(6));
  scores[from] = 1;
  stop(5);
  stop(6);
  assert.equal(scores[from], 1);
  book.cash[from] = book.cash[to] = 0;
  scores[from] = 0;
  inv.remove(0, 0, 'test');
  const none = stop(1);
  assert.equal(none.effect, -1);
  assert.equal(none.nominee, nominee);
});
test('private betting, live odds, last edit, lock, payout principal and idempotence', () => {
  const { book } = context(6);
  book.cash[2] = 6;
  const m = new Betting(book, 'example', 35, [0, 1], true);
  const edit = (player, amount, side, ms) => m.edit({ player, amount, side, ms });
  assert(!edit(1, 4, 1, 0));
  assert(edit(5, 4, 0, 1));
  assert.equal(m.view(6, 2).mine, null);
  const odds = m.odds()[0];
  assert(!edit(6, 4, 1, 3));
  assert(edit(6, 2, 1, 4));
  assert(m.odds()[0] > odds);
  assert(edit(6, 0, 1, 5));
  assert(edit(6, 2, 2, 6));
  assert(m.view(5, 7000).warning);
  assert(!edit(6, 0, 0, 10000));
  const shown = m.view(6, 10000);
  assert.equal(shown.slips.length, 2);
  const settled = m.settle(0, true);
  assert.equal(
    book.earned[2],
    settled.reduce((n, b) => n + b.paid - b.amount, 0),
  );
  assert.equal(book.held[2], 0);
  assert.throws(() => m.settle(0, true));
});
test('selective shopper respects the shared inventory and buys at most once', () => {
  const r = lab({
    strategy: 'selective',
    setup: { cash: 60, pos: { 2: 'p21' }, bags: { 3: [2] } },
    turns: { 1: { die: 1, use: false } },
  });
  const f = r.frames[1];
  assert.equal(f.items.filter((x) => x.type === 'buy').length, 1);
  assert(!f.items.some((x) => x.type === 'buy' && x.id === 2));
});
test('combined auction during Surge, skip next shop, then a Chance exchange', () => {
  const r = lab({
    setup: { cash: 40, pos: { 2: 't1', 1: 't1', 3: 'p21', 0: 't0' }, now: 't4', next: 't5' },
    turns: {
      1: { die: 1, encounter: { effect: 'surge' } },
      2: {
        die: 1,
        encounter: { effect: 'auction', penalty: 5, bids: [{ team: 0, player: 1, ms: 500, amount: 3 }] },
      },
      3: { die: 1 },
      4: { die: 1, encounter: { from: 0, to: 1, exchange: 2 } },
    },
  });
  assert.equal(r.frames[2].asking, 30);
  assert.equal(r.frames[3].visits[0].skipped, true);
  assert.equal(r.frames[4].encounter.effect, 2);
  assert.deepEqual(replay(JSON.parse(JSON.stringify(r.record))).frames, r.frames);
});
test('mixed trio replay combines shopping, a lost Duel, three shared bets and repeated targeting', () => {
  const r = lab({
    players: 11,
    trio: true,
    rounds: 40,
    strategy: ['aggressive', 'selective', 'balanced', 'movement', 'aggressive'],
  });
  const entries = r.book.entries.filter((e) => e.turn === 29);
  assert.deepEqual(
    entries.filter((e) => e.from === 0).map((e) => [e.reason, e.amount]),
    [
      ['shop', 4],
      ['duel', 4],
    ],
  );
  assert.equal(r.frames[29].coins[0], 1);
  assert.deepEqual(
    entries.filter((e) => e.from === 4).map((e) => e.amount),
    [6, 6, 4],
  );
  for (const t of [26, 31])
    assert(r.frames[t].items.some((e) => e.type === 'attack' && e.target >> 1 === 3));
  const copy = replay(JSON.parse(JSON.stringify(r.record)));
  assert.deepEqual(copy.encounterLog, r.encounterLog);
  assert.deepEqual(copy.book, r.book);
});
test('inclusion adds a slot and still requires a stop', () => {
  const { e, scores } = context(4);
  scores[0] = 2;
  e.draw.inclusion = () => 0.009;
  const stop = () => e.chance({ from: 0, to: 1, nominee: 1 });
  e.draw.chance = () => 0;
  const ordinary = stop();
  assert(ordinary.offered && ordinary.effect === 0);
  e.draw.chance = () => 0.999;
  assert.equal(stop().effect, 6);
  assert.deepEqual(scores, [0, 2]);
  e.draw.inclusion = () => 0.01;
  assert.equal(stop().offered, false);
});
test('late spectator can profit in expectation on a lopsided trial market', () => {
  function profit(winner) {
    const { book } = context(8);
    const m = new Betting(book, 'late', 15, [0, 1]);
    assert(m.edit({ player: 5, amount: 6, side: 0, ms: 100 }));
    assert(m.view(7, 9900).odds[1] > 2);
    assert(m.edit({ player: 7, amount: 2, side: 1, ms: 9999 }));
    m.lock(10000);
    const s = m.settle(winner).find((x) => x.player === 7);
    return s.paid - s.amount;
  }
  assert.deepEqual([profit(0), profit(1)], [-2, 3]);
});
