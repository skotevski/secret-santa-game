'use strict';
const assert = require('node:assert/strict');
const { authority } = require('./foundation.cjs');
const { offers, chooseEdits, place } = require('./trial.cjs');
const { Betting, Auction } = require('./markets.cjs');
const { uniform } = require('./board.cjs');
const {
  tricks,
  dealBoss,
  revealOther,
  auctionPool,
  weightedIndex,
  legalExchange,
  drawItems,
  isRare,
  presets,
} = require('./historical.cjs')(40);
const pick = (a, r) => {
  assert(a.length);
  return a[Math.floor(r() * a.length)];
};
const pair = (i) => [2 * i, 2 * i + 1];
const bossNames = [
  'redistribute',
  'robbery',
  'tax',
  'survival',
  'shuffle',
  'surge',
  'bounty',
  'donation',
  'purge',
  'auction',
  'gift',
];
const trickNames = [
  'trade',
  'bags',
  'reverse',
  'mystery',
  'give',
  'lever',
  'signal',
  'crossed',
  'borrow',
  'coins',
  'boost',
];
const reel = [0, 1, 3, 2, 0, 4, 1, 0, 5, 2, 3, 0, 1, 4, 0, 2, 5, 1, 3, 0];

// Mix sequential seed, roster and stream number before starting the historical generator.
function initial(seed, layout, i) {
  let x = (seed * 997 + layout * 31 + i) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
  return (x ^ (x >>> 16)) >>> 0;
}
function exchangeStop(r, offered) {
  return pick(offered ? [...reel, 6] : reel, r);
}
// One instance per match. Pending consequences refer to pawns or teams, never seats.
class Encounters {
  constructor(inv, scores, rng, seed, betting = true) {
    Object.assign(this, { inv, scores, betting, book: inv.book, plan: inv.plan, packs: inv.packs });
    this.ids = scores.map((_, i) => i);
    this.reverse = new Set();
    this.borrow = new Map();
    this.skip = new Set();
    this.deck = [];
    this.log = [];
    this.draw = {};
    const layout =
      2 * this.book.members.flat().length + Number(this.book.members.some((m) => m.length === 3));
    for (const [i, key] of [
      'shortlist',
      'stakes',
      'format',
      'duel',
      'solo',
      'boss',
      'auction',
      'trick',
      'chance',
      'bets',
      'extra',
      'contest',
      'credit',
      'ticket',
      'policy',
      'inclusion',
    ].entries())
      this.draw[key] = rng('encounter/' + key, initial(seed, layout, i));
  }
  begin(ctx) {
    Object.assign(this, ctx);
    const { turn, team, pawn, round, player } = this.inv.move;
    Object.assign(this, { turn, team, pawn, round, player });
    this.serial = 0;
    if (this.bounty?.until < turn) this.bounty = null;
  }
  cash(i) {
    return this.book.available(i);
  }
  transfer(reason, from, to, amount) {
    if (amount) this.book.post({ id: this.turn + '/effect/' + this.serial++, reason, from, to, amount });
  }
  fine(reason, i, amount) {
    this.transfer(reason, i, null, Math.min(this.cash(i), amount));
  }
  leaders() {
    const {
      scores,
      book: { cash },
    } = this;
    return this.ids.filter(
      (i) =>
        !this.ids.some((j) => scores[j] > scores[i] || (scores[j] === scores[i] && cash[j] > cash[i])),
    );
  }
  record(kind, fn) {
    const askingBefore = this.asking(),
      before = this.leaders(),
      coins = this.book.cash.slice(),
      stars = this.scores.slice(),
      index = this.book.entries.length;
    const data = fn();
    const row = {
      turn: this.turn,
      team: this.team,
      kind,
      leadersBefore: before,
      leadersAfter: this.leaders(),
      cashBefore: coins,
      askingBefore,
      asking: this.asking(),
      index,
      end: this.book.entries.length,
      delta: coins.map((x, i) => this.book.cash[i] - x),
      stars: stars.map((x, i) => this.scores[i] - x),
      ...data,
    };
    this.log.push(row);
    return row;
  }
  take(p, r) {
    return this.inv.remove(p, uniform(r, 0, this.packs[p].length - 1), 'removed');
  }
  put(p, copy) {
    assert(this.packs[p].length < 3);
    this.packs[p].push(copy.id);
    this.inv.times[p].push(copy.since);
    this.inv.log('received', { pawn: p, id: copy.id });
    if (isRare(copy.id)) this.inv.notices.push({ pawn: p, id: copy.id, type: 'received' });
  }
  grant(id) {
    const { pawn, inv } = this;
    if (this.packs[pawn].length === 3) {
      if (this.packs[pawn ^ 1].length < 3) inv.send({ from: pawn, slot: 0, actor: this.player });
      else inv.remove(pawn, 0, 'discard');
    }
    inv.add(id, 'reward');
  }
  steal(a, b, r) {
    const from = pick(
      pair(a).filter((i) => this.packs[i].length),
      r,
    );
    const to = pair(b).sort((i, j) => this.packs[i].length - this.packs[j].length)[0];
    if (this.packs[to].length === 3) this.inv.remove(to, 0, 'discard');
    this.put(to, this.take(from, r));
  }
  forecast(lineups, prior, offset) {
    return this.form?.preview(lineups, (this.turn + offset) % 5, prior, this.round);
  }
  market(kind, teams, control, q) {
    if (!this.betting) return null;
    const r = this.draw.bets;
    const m = new Betting(this.book, this.turn + '/' + kind, this.price, teams, this.draw.extra() < 0.2);
    if (this.roundDraw) m.roundDraw = this.roundDraw;
    if (q && this.lab.odds && this.lab.odds !== 'live')
      m.quote = (pool) =>
        offers(
          this.lab.odds === 'prior' ? 'performance' : this.lab.odds,
          pool,
          this.lab.odds === 'prior' ? q.prior : q.forecast,
        );
    const eligible = m.players.filter((x) => this.cash(x.team) > 0);
    let edits =
      control.bets ??
      eligible.flatMap(({ team, player }) =>
        r() < 0.5
          ? [
              {
                player,
                side: m.extra && r() < 0.1 ? 2 : uniform(r, 0, 1),
                amount: Math.min(this.cash(team), m.unit * uniform(r, 1, 3)),
                ms: uniform(r, 0, 9999),
              },
            ]
          : [],
      );
    if (q && !control.bets)
      edits = chooseEdits(this.lab.bot, eligible, edits, m, q, this.lab.focus, this.lab.partner);
    let rejected = 0;
    for (const edit of edits.slice().sort((a, b) => a.ms - b.ms)) {
      if (!control.bets && this.abstain?.some((team) => this.book.members[team].includes(edit.player)))
        continue;
      if (place(edit, m, q) === false) rejected++;
    }
    m.lock(10000);
    return (win) => ({
      eligible,
      rejected,
      extra: m.extra,
      ...(q ? { locked: m.odds(), forecast: q.forecast, side: Number(!win) } : {}),
      slips: m.settle(win ? 0 : 1, m.extra && this.draw.extra() < 1 / 3),
    });
  }
  awardBounty(winner, loser) {
    if (!this.bounty?.marked.includes(loser) || this.bounty.marked.includes(winner)) return 0;
    this.transfer('bounty', null, winner, 10);
    return 10;
  }
  challenge(victim, resolve, control) {
    return this.record('challenge', () => {
      const q = this.form
        ? this.forecast([[this.player], [authority(this.plan, this.turn, victim).duel[0]]], 0.5, 1)
        : null;
      const bets = this.market('challenge', [this.team, victim], control, q);
      const result = resolve(q?.actual);
      if (q) this.form.close(q, result.winner === this.team);
      return {
        ...result,
        bounty: this.awardBounty(result.winner, result.loser),
        market: bets?.(result.winner === this.team),
      };
    });
  }
  // The dice loser gives up at most three effective steps. The next eligible
  // receiving turn gets the exact amount, even across controller changes.
  drain(pawn, roll, modifiers) {
    if (!this.borrow.has(pawn)) return roll;
    const receiver = this.borrow.get(pawn);
    this.borrow.delete(pawn);
    const amount = Math.min(3, roll - 1);
    modifiers[receiver] += amount;
    return roll - amount;
  }
  next(team) {
    return this.plan.nextTeam(team, this.turn);
  }
  dicePair(loser, winner) {
    const from = this.next(loser);
    const to = from && this.plan.nextTeam(winner, from.turn);
    return to && !this.borrow.has(from.pawn) ? [from.pawn, to.pawn] : null;
  }
  duel(c) {
    const { team: a, pawn: p, turn: t, price, plan, scores, draw, book } = this;
    if (!this.deck.length) this.deck = draw.format() < 0.5 ? [true, false] : [false, true];
    const teamDraw = this.deck.pop();
    const leads = this.leaders();
    const eligible = this.ids.filter((i) => i !== a && (book.cash[i] >= 5 || leads.includes(i)));
    const protectedOnly = !eligible.length;
    if (protectedOnly)
      eligible.push(this.ids.filter((i) => i !== a).sort((i, j) => book.cash[j] - book.cash[i])[0]);
    const options = [];
    while (eligible.length && options.length < 3) {
      const pool = eligible.flatMap((i) =>
        scores[i] > scores[a] || (scores[i] === scores[a] && book.cash[i] > book.cash[a]) ? [i, i] : [i],
      );
      const rival = pick(pool, draw.shortlist);
      eligible.splice(eligible.indexOf(rival), 1);
      const paired = teamDraw && book.members[a].length > 1 && book.members[rival].length > 1;
      options.push({
        rival,
        paired,
        representative: paired ? null : pick(book.members[rival], draw.shortlist),
      });
    }
    const spin = c.spin ?? draw.policy() < 0.5;
    const picked =
      this.lab?.stress === 'pile' && a !== this.lab.focus
        ? options.find((o) => o.rival === this.lab.focus)
        : null;
    const chosen =
      picked ??
      (c.rival === undefined
        ? spin
          ? pick(options, draw.policy)
          : (options.find((o) => leads.includes(o.rival)) ?? options[0])
        : options.find((o) => o.rival === c.rival));
    assert(chosen, 'invalid shortlisted opponent');
    const { rival: b, paired, representative } = chosen;
    const lineups = paired
      ? [authority(plan, t, a).duel, authority(plan, t, b).duel]
      : [[this.player], [representative]];
    const min = Math.min(book.cash[a], book.cash[b]),
      r = draw.stakes;
    const legal = ['swap', 'ticket'];
    if (this.levers().length) legal.push('lever');
    if (this.dicePair(a, b) && this.dicePair(b, a)) legal.push('dice');
    const stakes = [];
    if (!protectedOnly && min > -10) stakes.push('coins');
    const item =
      this.round > this.inv.rounds / 3 && [a, b].every((i) => pair(i).some((j) => this.packs[j].length));
    const star = this.round > (this.inv.rounds * 2) / 3 && scores[a] && scores[b];
    if (item && r() < 0.65) stakes.push('item');
    if (star && r() < 0.25) stakes.push('star');
    if (!stakes.length || (this.round > this.inv.rounds / 3 && r() < 0.15)) stakes.push(pick(legal, r));
    const stake = c.stake ?? pick(stakes, draw.policy);
    assert(
      stakes.includes(stake) ||
        legal.includes(stake) ||
        (stake === 'item' && item) ||
        (stake === 'star' && star),
      'unavailable stake',
    );
    let amount = 0,
      raise = null;
    if (stake === 'coins') {
      amount =
        min < 5
          ? Math.min(5, min + 10)
          : Math.min(min, Math.floor(price / 2), Math.max(1, Math.round(price * (0.2 + 0.1 * r()))));
      const ceiling = Math.min(price, min);
      if (ceiling > amount && (c.raise || draw.policy() < 0.35)) {
        const { by, ask, accept } = c.raise ?? {
          by: pick([a, b], draw.policy),
          ask: ceiling,
          accept: draw.policy() < 0.5,
        };
        assert(
          [a, b].includes(by) &&
            Number.isInteger(ask) &&
            ask > amount &&
            ask <= ceiling &&
            typeof accept === 'boolean',
        );
        raise = { by, ask, accept, base: amount };
        if (accept) amount = ask;
      }
    }
    const q = this.forecast(lineups, 0.5, 2);
    const bets = this.market('duel', [a, b], c, q);
    const win = c.win ?? draw.duel() < (q?.actual ?? 0.5),
      winner = win ? a : b,
      loser = win ? b : a;
    if (q) this.form.close(q, win);
    const forceCredit = this.lab?.focus === loser && this.lab.stress === 'credit';
    const before = book.cash[loser];
    let insured = false,
      rescue = null;
    switch (stake) {
      case 'coins':
        this.transfer('duel', loser, winner, amount);
        break;
      case 'item':
        this.steal(loser, winner, r);
        break;
      case 'star':
        insured = this.inv.defend(2 * loser, 24, true, c.responses);
        if (!insured) scores[loser]--;
        scores[winner]++;
        break;
      case 'swap':
        this.swap(plan.role(b, plan.moves[b].filter((m) => m.turn < t).length).pawn, winner === a);
        break;
      case 'lever':
        this.lever(pick(this.levers(), r), winner);
        break;
      case 'ticket': {
        const stake = presets(price)[0];
        if (draw.ticket() < 0.5) this.transfer('ticket', null, winner, stake);
        break;
      }
      case 'dice':
        this.borrow.set(...this.dicePair(loser, winner));
        break;
    }
    const after = book.cash[loser];
    if (
      stake === 'coins' &&
      before >= 0 &&
      after < 0 &&
      after > -10 &&
      (c.creditNow ?? (forceCredit || draw.policy() < 0.5))
    )
      rescue = this.credit(loser, forceCredit ? 2 : c.profile);
    const bounty = this.awardBounty(winner, loser);
    return {
      options,
      spin,
      rival: b,
      lineups,
      teamDraw,
      stake,
      amount,
      raise,
      insured,
      winner,
      loser,
      before,
      after,
      change: win ? amount : -amount,
      rescue,
      bounty,
      market: bets?.(win),
    };
  }
  solo(c) {
    const r = this.draw.solo,
      x = r();
    const offer = this.cash(this.team) >= 5 && (c.offer ?? r() < 0.2);
    const hard = offer && (c.hard ?? this.draw.policy() < 0.5);
    const requested = c.reward ?? (x < 0.5 ? 'coins' : x < 0.9 ? 'item' : 'move');
    const reward =
      requested === 'move' && !this.plan.nextPawn(this.pawn, this.turn) ? 'coins' : requested;
    const q = this.forecast([[this.player]], hard ? 0.35 : 0.6, 3);
    const bets = this.market('solo', [this.team], c, q);
    const win = c.win ?? this.draw.contest() < (q?.actual ?? (hard ? 0.35 : 0.6)),
      n = hard ? 2 : 1;
    if (q) this.form.close(q, win);
    if (!win && hard) this.fine('soloLoss', this.team, 5);
    if (win) {
      if (reward === 'coins') this.transfer('soloPrize', null, this.team, 10 * n);
      else if (reward === 'move') this.apply({ kind: 'bonus', target: this.pawn, amount: 3 * n });
      else for (let i = 0; i < n; i++) this.grant(drawItems(this.round, this.inv.rounds, r)[0]);
    }
    return { offer, hard, requested, reward, win, market: bets?.(win) };
  }
  auction(c) {
    const r = this.draw.auction;
    const penalty = c.penalty ?? weightedIndex(auctionPool, r);
    const lot = new Auction(this.book);
    const edits =
      c.bids ??
      this.ids.map((team) => ({
        team,
        player: pick(this.book.members[team], r),
        ms: uniform(r, 0, 14999),
        amount: uniform(r, 0, Math.min(15, this.cash(team))),
      }));
    for (const edit of edits.slice().sort((a, b) => a.ms - b.ms))
      assert(lot.edit(edit), 'bad auction bid');
    const result = lot.lock(15000, r),
      i = result.loser;
    const bags = pair(i).filter((p) => this.packs[p].length);
    const targets = pair(i).filter((p) => this.plan.nextPawn(p, this.turn));
    let fee = 0;
    switch (penalty) {
      case 0:
        fee = 15;
        break;
      case 1:
        fee = Math.floor(this.cash(i) / 2);
        break;
      case 2:
        if (bags.length) this.take(pick(bags, r), r);
        else fee = 15;
        break;
      case 3:
        if (this.scores[i]) this.scores[i]--;
        else fee = 10;
        break;
      case 4:
        if (targets.length) this.apply({ kind: 'cap', targets });
        else fee = 15;
        break;
      case 5:
        if (this.next(i)) this.skip.add(i);
        else fee = 15;
        break;
      case 6:
        break;
      default:
        throw Error('unknown auction penalty');
    }
    const fine = Math.min(fee, this.cash(i));
    this.fine('auction', i, fee);
    return { ...result, penalty, fine };
  }
  boss(c) {
    const {
      team,
      draw: { boss: r },
      scores,
      ids,
      book,
    } = this;
    const hand = dealBoss(r),
      initial = uniform(r, 0, hand.length - 1),
      shown = revealOther(hand, initial, r);
    const switched = c.switch ?? this.draw.policy() < 0.5;
    const chosen = switched
      ? pick(
          hand.map((_, i) => i).filter((i) => i !== initial && i !== shown),
          r,
        )
      : initial;
    const drawn = bossNames[hand[chosen]],
      marked = this.leaders();
    const eligible = (name) =>
      (name !== 'bounty' && name !== 'surge') ||
      (this.turn < this.plan.turns.length && (name !== 'bounty' || marked.length < ids.length));
    const requested = c.effect ?? drawn;
    const effect = eligible(requested) ? requested : pick(bossNames.slice(0, 10).filter(eligible), r);
    const detail = { hand, initial, shown, switched, chosen, drawn, requested, effect };
    switch (effect) {
      case 'redistribute': {
        const order = ids
          .slice()
          .sort((a, b) => scores[a] - scores[b] || book.cash[a] - book.cash[b] || b - a);
        const total = ids.reduce((sum, i) => sum + this.cash(i), 0);
        // Transfer net differences only. A team's own share earns nothing.
        const due = ids.map(
          (i) =>
            Math.floor(total / ids.length) +
            Number(order.indexOf(i) < total % ids.length) -
            this.cash(i),
        );
        for (const from of ids)
          for (const to of ids)
            if (due[from] < 0 && due[to] > 0) {
              const amount = Math.min(-due[from], due[to]);
              this.transfer(effect, from, to, amount);
              due[from] += amount;
              due[to] -= amount;
            }
        assert(due.every((x) => x === 0));
        break;
      }
      case 'robbery':
        if (scores[team]) scores[team]--;
        else this.fine(effect, team, 10);
        break;
      case 'tax':
        for (const i of ids) this.fine(effect, i, Math.floor(this.cash(i) / 2));
        break;
      case 'survival':
        detail.players = book.members.flat();
        detail.losers = c.losers ?? ids.filter(() => this.draw.contest() < 0.5);
        for (const i of new Set(detail.losers)) this.fine(effect, i, 8);
        break;
      case 'shuffle':
      case 'surge':
        this.apply({ kind: effect });
        break;
      case 'bounty':
        this.bounty = { marked, until: this.turn + 2 * ids.length };
        detail.bounty = this.bounty;
        break;
      case 'donation': {
        const high = Math.max(...book.cash),
          low = Math.min(...book.cash);
        detail.percent = c.percent ?? uniform(r, 20, 50);
        assert(detail.percent >= 20 && detail.percent <= 50);
        if (high > low && high > 0)
          this.transfer(
            effect,
            pick(
              ids.filter((i) => book.cash[i] === high),
              r,
            ),
            pick(
              ids.filter((i) => book.cash[i] === low),
              r,
            ),
            Math.floor((high * detail.percent) / 100),
          );
        break;
      }
      case 'purge':
        this.packs.forEach((b, i) => {
          if (b.length) this.take(i, r);
        });
        break;
      case 'auction':
        detail.auction = this.auction(c);
        break;
      case 'gift':
        scores[team]++;
        break;
      default:
        throw Error('unknown Boss effect');
    }
    return detail;
  }
  trick(c) {
    const {
      pawn: p,
      team: k,
      turn: t,
      draw: { trick: r },
      plan,
      packs,
    } = this;
    const requested =
      c.effect ??
      trickNames[
        weightedIndex(
          tricks.map((row) => [row[0], row[2]]),
          r,
        )
      ];
    const foes = packs.flatMap((b, i) => (i >> 1 !== k ? [i] : []));
    const targets = foes.filter((i) => packs[i].length || packs[p].length);
    const future = plan.nextPawn(p, t);
    const legal = {
      trade: true,
      bags: !!targets.length,
      reverse: !!future,
      mystery: this.cash(k) >= 5 && packs[p].length < 3,
      give: this.cash(k) > 0,
      lever: !!this.levers().length,
      signal: this.canSignal(),
      crossed: true,
      borrow: future && !this.borrow.has(p) && plan.nextPawn(p ^ 1, future.turn),
      coins: true,
      boost: !!future,
    };
    const group = tricks[trickNames.indexOf(requested)][3];
    const pool = trickNames.flatMap((name, i) =>
      tricks[i][3] === group && legal[name] ? Array(tricks[i][2]).fill(name) : [],
    );
    const effect = legal[requested] ? requested : pool.length ? pick(pool, r) : 'back';
    switch (effect) {
      case 'trade':
        this.swap(pick(foes, r), true);
        break;
      case 'bags': {
        const q = pick(targets, r),
          a = packs[p].length ? this.take(p, r) : null,
          b = packs[q].length ? this.take(q, r) : null;
        if (a) this.put(q, a);
        if (b) this.put(p, b);
        break;
      }
      case 'reverse':
        this.reverse.add(p);
        break;
      case 'mystery':
        this.fine(effect, k, 5);
        this.grant(uniform(r, 0, 2));
        break;
      case 'give':
        this.transfer(effect, k, pick(foes, r) >> 1, Math.min(4, this.cash(k)));
        break;
      case 'lever':
        this.lever(pick(this.levers(), r), k);
        break;
      case 'signal':
        this.signal();
        break;
      case 'crossed':
        this.swap(p ^ 1, true);
        break;
      case 'borrow':
        this.borrow.set(p, p ^ 1);
        break;
      case 'coins':
        this.transfer('trickPrize', null, k, 4);
        break;
      case 'boost':
        this.apply({ kind: 'bonus', target: p, amount: 3 });
        break;
      case 'back':
        this.back(r);
        break;
    }
    return { requested, effect };
  }
  chance(c) {
    const {
      draw: { chance: r },
      ids,
      book,
      packs,
      scores,
      inv,
    } = this;
    const offered = c.offered ?? this.draw.inclusion() < 0.01;
    const a = c.from ?? pick(ids, r);
    assert(ids.includes(a));
    const requested = c.exchange ?? exchangeStop(r, offered);
    assert(reel.includes(requested) || (requested === 6 && offered));
    const nominee = c.nominee ?? pick(book.members[a], r);
    assert(book.members[a].includes(nominee), 'invalid nominee');
    const b =
      c.to ??
      pick(
        ids.filter((i) => i !== a),
        r,
      );
    assert(ids.includes(b) && a !== b);
    const effect = legalExchange(
      { coins: book.cash, scores, counts: packs.map((b) => b.length) },
      a,
      b,
      requested,
      r,
    );
    switch (effect) {
      case 0:
        this.transfer('give10', a, b, Math.min(10, this.cash(a)));
        break;
      case 1:
        this.transfer('giveHalf', a, b, Math.floor(this.cash(a) / 2));
        break;
      case 2: {
        const diff = this.cash(a) - this.cash(b);
        this.transfer('walletSwap', diff > 0 ? a : b, diff > 0 ? b : a, Math.abs(diff));
        break;
      }
      case 3:
        this.steal(a, b, r);
        break;
      case 4:
        for (const j of [0, 1]) {
          const x = 2 * a + j,
            y = 2 * b + j;
          [packs[x], packs[y]] = [packs[y], packs[x]];
          [inv.times[x], inv.times[y]] = [inv.times[y], inv.times[x]];
          for (const pawn of [x, y])
            for (const id of packs[pawn])
              if (isRare(id)) inv.notices.push({ pawn, id, type: 'received' });
        }
        break;
      case 5:
        scores[a]--;
        scores[b]++;
        break;
      case 6:
        [scores[a], scores[b]] = [scores[b], scores[a]];
        break;
      case -1:
        break;
    }
    return {
      from: a,
      to: b,
      offered,
      requested,
      nominee,
      stoppers: [this.player, this.player, nominee],
      effect,
    };
  }
  land(kind, control = {}) {
    if (!['duel', 'solo', 'chance', 'boss', 'trick'].includes(kind)) return null;
    return this.record(kind, () => this[kind](control));
  }
}
module.exports = { initial, exchangeStop, Encounters, bossNames, trickNames };
