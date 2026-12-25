'use strict';
const assert = require('node:assert/strict');

const version = '39.2';
const validAmount = (n) => Number.isSafeInteger(n) && n >= 0;

// Round 38's generator. Each named stream can be checkpointed independently.
class Streams {
  constructor(saved = {}) {
    this.state = structuredClone(saved);
  }
  draw(name, initial) {
    const s = (this.state[name] ??= { value: initial >>> 0, draws: 0 });
    return () => {
      s.value = (Math.imul(1664525, s.value) + 1013904223) >>> 0;
      s.draws++;
      return s.value / 4294967296;
    };
  }
}

function schedule({ players, trio = false, rounds, seed }, streams = new Streams()) {
  assert(Number.isInteger(players) && players >= 3 && players <= 11);
  assert(typeof trio === 'boolean' && (!trio || [7, 9, 11].includes(players)));
  assert(Number.isSafeInteger(rounds) && rounds > 0 && Number.isSafeInteger(seed));
  const width = trio ? Math.floor(players / 2) : Math.ceil(players / 2);
  const draw = streams.draw('opening', 1084487 + seed * 19739);
  const die = (rng) => 1 + Math.floor(rng() * 10);
  const teams = Array.from({ length: width }, (_, team) => {
    const size = team === width - 1 ? players - team * 2 : 2;
    const members = Array.from({ length: size }, (_, i) => team * 2 + i + 1);
    const extra = streams.draw('trio', 168901 * seed + 77011);
    const third = size === 3 ? members.splice(Math.floor(extra() * 3), 1)[0] : null;
    const dice = [0, 1].map((i) => ({
      player: members[i] ?? members[0],
      face: die(draw),
      scoring: true,
      pawn: team * 2 + i,
    }));
    const total = dice[0].face + dice[1].face;
    const heads = draw() < 0.5,
      tie = draw();
    const pawns = dice.map((d) => d.pawn);
    if (dice[0].face < dice[1].face || (dice[0].face === dice[1].face && !heads)) pawns.reverse();
    if (third) {
      // The historical tie shuffle starts with the two scoring dice in pawn order.
      if (dice[0].pawn !== pawns[0]) dice.reverse();
      dice.push({ player: third, face: die(extra), scoring: false });
      for (let j = 2; j > 0; j--) {
        const i = Math.floor(extra() * (j + 1));
        [dice[i], dice[j]] = [dice[j], dice[i]];
      }
      dice.sort((a, b) => b.face - a.face);
    }
    const controllers = third
      ? dice.map((d) => d.player)
      : size === 1
        ? members
        : pawns.map((p) => p + 1);
    return { team, total, tie, dice, controllers, pawns };
  });
  // Two independent tie draws give a fair coin for two teams and a shuffle for larger ties.
  const order = teams
    .slice()
    .sort((a, b) => b.total - a.total || b.tie - a.tie)
    .map((t) => t.team);
  const moves = teams.map(() => []);
  const byPawn = teams.flatMap(() => [[], []]);
  const events = [],
    turns = [];
  function role(team, index) {
    const { pawns, controllers } = teams[team];
    return { team, pawn: pawns[index % 2], player: controllers[index % controllers.length] };
  }
  for (let round = 1; round <= rounds; round++) {
    for (const team of order) {
      const move = { ...role(team, round - 1), round, turn: turns.length + 1, phase: 'move' };
      events.push(move);
      turns.push(move);
      moves[team].push(move);
      byPawn[move.pawn].push(move);
    }
    events.push({ phase: 'game', round, finale: round === rounds }, { phase: 'close', round });
  }
  const after = (list, turn) => list.find((m) => m.turn > turn);
  return {
    teams,
    order,
    events,
    turns,
    moves,
    byPawn,
    role,
    nextTeam: (team, turn) => after(moves[team], turn),
    nextPawn: (pawn, turn) => after(byPawn[pawn], turn),
  };
}

// Authority continues to rotate even when no further move can use a delayed effect.
function authority(plan, turn, team) {
  const active = plan.turns[turn - 1];
  assert(active && plan.teams[team]);
  const index = active.round - 1 + Number(plan.moves[team][active.round - 1].turn < turn);
  const first = plan.role(team, index),
    second = plan.role(team, index + 1);
  return {
    mover: team === active.team ? active.player : null,
    bags: { [first.pawn]: first.player, [second.pawn]: second.player },
    duel: [...new Set([first.player, second.player])],
    nominees: plan.teams[team].controllers.slice(),
  };
}

// Pure authority/overflow decision. Shop stock and item effects are outside Stage 1.
function receive(plan, turn, bags, { from, slot, actor, answer }) {
  const active = plan.turns[turn - 1];
  assert(active);
  const rights = authority(plan, turn, active.team);
  assert(rights.bags[from] === actor && Number.isInteger(actor), 'wrong sender');
  const to = from ^ 1;
  assert(Number.isInteger(slot) && slot >= 0 && slot < bags[from].length);
  if (bags[to].length === 3) {
    assert(answer?.player === rights.bags[to], 'wrong recipient');
    if (answer.discard === null) return bags;
    assert(Number.isInteger(answer.discard) && answer.discard >= 0 && answer.discard < 3);
  }
  const result = bags.map((bag) => bag.slice());
  if (result[to].length === 3) result[to].splice(answer.discard, 1);
  result[to].push(result[from].splice(slot, 1)[0]);
  return result;
}

// A single atomic post debits the source and credits the destination. null is the bank.
class Ledger {
  constructor(plan, start) {
    const count = plan.teams.length;
    this.members = plan.teams.map((t) => t.controllers.slice());
    assert(validAmount(start));
    this.cash = Array(count).fill(start);
    this.used = Array(count).fill(false);
    this.held = Array(count).fill(0);
    this.earned = Array(count).fill(0);
    this.current = Array(count).fill(0);
    this.best = Array(count).fill(0);
    this.holds = new Map();
    this.ids = new Set();
    this.entries = [];
    this.round = 1;
    this.turn = 0;
  }
  available(team) {
    assert(Number.isInteger(team) && team >= 0 && team < this.cash.length);
    return Math.max(0, this.cash[team] - this.held[team]);
  }
  reserve(id, team, player, amount) {
    assert(this.members[team]?.includes(player), 'not a teammate');
    const old = this.holds.get(id);
    assert(typeof id === 'string' && id && !this.ids.has(id) && validAmount(amount));
    assert(!old || (old.team === team && old.player === player), 'wrong owner');
    const change = amount - (old?.amount ?? 0);
    assert(change <= this.available(team), 'insufficient funds');
    this.held[team] += change;
    if (amount) this.holds.set(id, { team, player, amount });
    else this.holds.delete(id);
  }
  post({ id, reason, from = null, to = null, amount, principal = 0, stake = 0, player }) {
    assert(typeof id === 'string' && id && !this.ids.has(id), 'duplicate settlement');
    assert(
      reason &&
        from !== to &&
        validAmount(amount) &&
        validAmount(principal) &&
        principal <= amount &&
        validAmount(stake),
    );
    if (to !== null) this.available(to);
    const hold = this.holds.get(id);
    if (hold) assert(hold.team === from && hold.player === player && amount === hold.amount);
    if (reason === 'credit') {
      const team = from ?? to;
      assert(
        (from === null || to === null) &&
          this.cash[team] < 0 &&
          !this.used[team] &&
          stake > 0 &&
          stake <= Math.min(5, 10 + this.cash[team]) &&
          (from === null || amount === stake),
        'credit unavailable',
      );
    }
    if (from !== null) {
      const free = this.available(from) + (hold?.amount ?? 0);
      const forced = reason === 'duel' || reason === 'credit';
      assert(
        amount <= free || (forced && !this.held[from] && this.cash[from] - amount >= -10),
        'insufficient funds',
      );
      if (reason === 'duel') assert(to !== null);
    }
    if (hold) this.reserve(id, from, player, 0);
    if (reason === 'credit') this.used[from ?? to] = true;
    if (from !== null) this.cash[from] -= amount;
    const fresh = to === null || reason === 'refund' ? 0 : amount - principal;
    if (to !== null) {
      this.cash[to] += amount;
      if (this.cash[to] >= 0) this.used[to] = false;
      this.current[to] += fresh;
      this.earned[to] += fresh;
    }
    this.ids.add(id);
    this.entries.push({
      id,
      round: this.round,
      turn: this.turn,
      reason,
      from,
      to,
      amount,
      principal,
      stake,
      fresh,
    });
  }
  close(round) {
    assert.equal(round, this.round);
    assert.equal(this.holds.size, 0);
    this.best = this.best.map((v, i) => Math.max(v, this.current[i]));
    this.current.fill(0);
    this.round++;
  }
}

module.exports = { version, Streams, schedule, authority, receive, Ledger };
