'use strict';
const assert = require('node:assert/strict');
const { authority, receive } = require('./foundation.cjs');
const { goods, isRare, shelfCount, stockFor } = require('./historical.cjs')(40);

// No bot policy in settlement. Packs store catalogue IDs. Matching timestamps follow
// the physical copy across both transfers and theft.
class Inventory {
  constructor(plan, book, packs, seed) {
    Object.assign(this, { plan, book, packs, seed });
    this.rounds = plan.moves[0].length;
    this.times = packs.map((b) => b.map(() => 0));
    this.history = [];
    this.deposits = [];
    this.spentSinceSale = plan.teams.map(() => 0);
    this.peek = new Set();
    this.traps = new Set();
    this.detours = new Map();
    this.batch = -1;
    for (const b of packs) assert(b.length <= 3 && b.every((i) => goods[i]));
  }
  begin(move) {
    this.move = move;
    this.rights = authority(this.plan, move.turn, move.team);
    this.phase = 'before';
    this.active = false;
    this.notices = [];
    const batch = Math.floor((move.round - 1) / 4);
    if (batch !== this.batch) {
      this.batch = batch;
      this.stock = [0, 1, 2].map(
        (i) =>
          new Map(stockFor(i, move.round, this.rounds, this.seed).map((id) => [id, shelfCount(id)])),
      );
    }
    for (const d of this.deposits)
      if (d.due === move.turn) {
        assert.equal(d.team, move.team);
        this.book.post({
          id: 'mature/' + d.turn,
          reason: 'maturity',
          to: d.team,
          amount: 15,
          principal: 5,
        });
        this.log('mature', { id: 25 });
      }
    this.deposits = this.deposits.filter((d) => d.due > move.turn);
  }
  log(type, fields = {}) {
    const { turn, team, pawn } = this.move;
    this.history.push({ turn, team, pawn, type, ...fields });
  }
  view(team, next) {
    return {
      bags: this.packs.map((b, i) => (i >> 1 === team ? b.slice() : b.length)),
      announcements: this.notices.slice(),
      privateNext: this.peek.has(team) ? next : null,
    };
  }
  remove(pawn, slot, type) {
    const bag = this.packs[pawn];
    assert(Number.isInteger(slot) && slot >= 0 && slot < bag.length);
    const [id] = bag.splice(slot, 1),
      [since] = this.times[pawn].splice(slot, 1);
    this.log(type, { pawn, id, since });
    return { id, since };
  }
  add(id, type, since = this.move.turn) {
    const { pawn } = this.move;
    assert(goods[id] && this.packs[pawn].length < 3);
    this.packs[pawn].push(id);
    this.times[pawn].push(since);
    this.log(type, { id });
    if (type === 'buy' || isRare(id)) this.notices.push({ pawn, id, type });
  }
  use(pawn, id) {
    if (goods[id][1] === 'Active') {
      assert(
        pawn === this.move.pawn && !this.active && ['before', 'after'].includes(this.phase),
        'active window closed',
      );
      assert(this.packs[pawn].includes(id));
      this.active = true;
    }
    this.remove(pawn, this.packs[pawn].indexOf(id), 'use');
  }
  send(action) {
    const { from, slot, answer } = action,
      to = from ^ 1;
    const result = receive(this.plan, this.move.turn, this.packs, action);
    if (result === this.packs) return false;
    if (this.packs[to].length === 3) this.remove(to, answer.discard, 'discard');
    const [since] = this.times[from].splice(slot, 1);
    this.times[to].push(since);
    this.packs[from] = result[from];
    this.packs[to] = result[to];
    this.log('send', { from, to, id: result[to].at(-1) });
    return true;
  }
  // A shared response may come from any teammate. Personal responses must
  // come from that pawn's controller. Only the first valid use consumes a copy.
  defend(target, id, shared, responses) {
    const team = target >> 1;
    const rights = authority(this.plan, this.move.turn, team);
    const holders = (shared ? [2 * team, 2 * team + 1] : [target]).filter((p) =>
      this.packs[p].includes(id),
    );
    if (!holders.length) return false;
    this.log('prompt', { kind: 'defend', target, id });
    const queue = responses ?? holders.map((pawn) => ({ pawn, player: rights.bags[pawn], ms: 0 }));
    for (const r of queue.slice().sort((a, b) => a.ms - b.ms)) {
      if (!(r.ms >= 0 && r.ms < 5000) || !holders.includes(r.pawn) || r.pass) continue;
      if (shared ? !rights.nominees.includes(r.player) : rights.bags[r.pawn] !== r.player) continue;
      this.use(r.pawn, id);
      this.log('block', { id, target, player: r.player });
      return true;
    }
    return false;
  }
  deposit() {
    const { turn, round, team } = this.move,
      due = this.plan.moves[team][round + 3];
    assert(due && this.book.available(team) >= 5);
    this.book.post({ id: 'deposit/' + turn, from: team, amount: 5, reason: 'deposit' });
    this.deposits.push({ team, turn, due: due.turn });
  }
  usableLater(id) {
    const { turn, team, round } = this.move;
    const future = this.plan.nextTeam(team, turn);
    // Once walking, an acquired active item needs another team move.
    // It can be sent to the other pawn before use.
    if (id === 25) return round + 5 <= this.rounds;
    if ([6, 23].includes(id)) return round + 2 <= this.rounds;
    if ([8, 10, 11].includes(id))
      return (
        !!future && this.plan.moves.some((moves, i) => i !== team && moves.at(-1).turn > future.turn)
      );
    if (goods[id][1] === 'Active') return !!future;
    if ([2, 24].includes(id)) return turn < this.plan.turns.length;
    if (id === 13 || id === 16)
      return !!future || this.stepsLeft > 0 || this.arrivalKind === (id === 13 ? 'red' : 'blue');
    if (id === 21 && this.stepsLeft === 0 && !future) return false;
    return !!future || this.stepsLeft > 0;
  }
  // A Market Day visit uses the live West shelf and its remaining quantities.
  arrive(shop, market, adjustment, stepsLeft, arrivalKind) {
    this.arrivalKind = arrivalKind;
    assert(this.phase === 'walk');
    this.visit = { shop, market, adjustment, bought: 0 };
    this.stepsLeft = stepsLeft;
  }
  offers() {
    const { shop, market, adjustment, bought } = this.visit;
    if (market && bought) return [];
    const coupon = this.packs[this.move.pawn].includes(14);
    return [...this.stock[shop]]
      .filter(([id]) => this.usableLater(id))
      .map(([id, left]) => ({
        id,
        left,
        price: Math.max(
          market ? 1 : 0,
          goods[id][2] - (market ? 3 : 0) - adjustment * 3 - (coupon ? 4 : 0),
        ),
      }));
  }
  acquire({ id, actor, replace, send }, free = false) {
    const { team, pawn, player, turn } = this.move;
    assert(actor === player, 'wrong buyer');
    const offer = free ? { id, left: 1, price: 0 } : this.offers().find((x) => x.id === id);
    if (!goods[id] || !offer?.left || offer.price > this.book.available(team)) return false;
    const coupon = !free && this.packs[pawn].includes(14);
    const full = this.packs[pawn].length === 3 && !coupon;
    if (full) {
      if (send) {
        if (send.from !== pawn || !this.send(send)) return false;
      } else if (Number.isInteger(replace) && replace >= 0 && replace < 3)
        this.remove(pawn, replace, 'discard');
      else return false;
    }
    if (!free) {
      if (coupon) this.use(pawn, 14);
      const { shop, market } = this.visit;
      this.book.post({
        id: 'buy/' + turn + '/' + this.history.length,
        reason: 'shop',
        from: team,
        amount: offer.price,
      });
      this.stock[shop].set(id, offer.left - 1);
      this.visit.bought++;
      this.spentSinceSale[team] += offer.price;
      this.log('spent', { id, amount: offer.price, shop, market });
    }
    this.add(id, free ? 'free' : 'buy');
    return true;
  }
}
module.exports = { Inventory, goods };
