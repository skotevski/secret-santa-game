'use strict';
const assert = require('node:assert/strict');

// Elapsed milliseconds are logical match time. An edit at the deadline is late.
class Betting {
  constructor(book, key, price, excluded, extra = false) {
    this.book = book;
    this.key = key;
    this.unit = Math.max(1, Math.round(price / 10));
    this.extra = extra;
    this.players = book.members.flatMap((members, team) =>
      excluded.includes(team) ? [] : members.map((player) => ({ team, player })),
    );
    this.slips = new Map();
    this.time = 0;
  }
  odds() {
    const pool = [2 * this.unit, 2 * this.unit];
    for (const { side, amount } of this.slips.values()) if (side < 2) pool[side] += amount;
    if (this.quote) return this.quote(pool);
    return [...pool.map((v) => Math.min(3, (pool[0] + pool[1]) / v)), 3];
  }
  view(player, ms) {
    assert(ms >= this.time);
    this.time = ms;
    if (ms >= 10000 && !this.locked) this.lock(ms);
    if (this.locked) return { locked: true, slips: this.locked };
    const slip = this.slips.get(player);
    return { locked: false, warning: ms >= 7000, odds: this.odds(), mine: slip ? { ...slip } : null };
  }
  edit({ player, amount, side, ms }) {
    const owner = this.players.find((p) => p.player === player);
    if (this.locked || !owner || !Number.isInteger(ms) || ms < this.time) return false;
    this.time = ms;
    if (ms >= 10000) return false;
    const { team } = owner,
      available = this.book.available(team) + (this.slips.get(player)?.amount ?? 0);
    if (
      amount !== 0 &&
      (![0, 1, ...(this.extra ? [2] : [])].includes(side) ||
        ![1, 2, 3].some((n) => Math.min(available, n * this.unit) === amount))
    )
      return false;
    const id = this.key + '/bet/' + player;
    this.book.reserve(id, team, player, amount);
    if (amount) this.slips.set(player, { id, player, team, amount, side });
    else this.slips.delete(player);
    return true;
  }
  lock(ms) {
    assert(ms >= 10000 && !this.locked);
    const odds = this.odds();
    this.locked = Object.freeze(
      [...this.slips.values()].map((s) =>
        Object.freeze({
          ...s,
          gross: this.roundDraw
            ? Math.floor(odds[s.side] * s.amount + this.roundDraw())
            : Math.round(odds[s.side] * s.amount),
        }),
      ),
    );
    return this.locked;
  }
  settle(side, special = false) {
    assert(this.locked && !this.done && [0, 1].includes(side));
    this.done = true;
    const results = [];
    for (const slip of this.locked) {
      const { id, team, player, amount, gross } = slip;
      this.book.post({ id, player, from: team, amount, stake: amount, reason: 'bet' });
      const paid = (slip.side === 2 ? special : slip.side === side) ? gross : 0;
      if (paid)
        this.book.post({ id: id + '/win', to: team, amount: paid, principal: amount, reason: 'payout' });
      results.push({ ...slip, paid });
    }
    return results;
  }
}

class Auction {
  constructor(book) {
    this.book = book;
    this.bids = book.cash.map(() => 0);
    this.time = 0;
  }
  edit({ team, player, amount, ms }) {
    if (this.locked || !Number.isInteger(ms) || ms < this.time) return false;
    this.time = ms;
    if (
      ms >= 15000 ||
      !this.book.members[team]?.includes(player) ||
      !Number.isSafeInteger(amount) ||
      amount < 0 ||
      amount > this.book.available(team)
    )
      return false;
    this.time = ms;
    this.bids[team] = amount;
    return true;
  }
  view(team, player) {
    assert(this.book.members[team]?.includes(player));
    return this.locked ? this.bids.slice() : this.bids[team];
  }
  lock(ms, draw) {
    assert(!this.locked && ms >= 15000);
    this.locked = true;
    const low = Math.min(...this.bids);
    let tied = this.bids.flatMap((v, i) => (v === low ? [i] : []));
    const flips = [];
    while (tied.length > 1) {
      const tails = tied.filter(() => draw() >= 0.5);
      flips.push({ tied, tails });
      if (tails.length) tied = tails;
    }
    const loser = tied[0];
    this.bids.forEach((amount, from) => {
      if (amount && from !== loser)
        this.book.post({ id: this.book.turn + '/bid/' + from, reason: 'bid', from, amount });
    });
    return { bids: this.bids.slice(), flips, loser };
  }
}
module.exports = { Betting, Auction };
