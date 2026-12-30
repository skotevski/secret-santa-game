import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { byShare, tossFor } from '../src/engine/auction';
import { stream } from '../src/engine/foundation/streams';
import type { MatchEngine } from '../src/engine/match';
import { AUCTION_RULES, PENALTIES, type Penalty } from '../src/shared/boss';
import { ITEM } from '../src/shared/items';
import { bossGives, coinsOf, inAuction, player, QUIET, quietTurn, starsOf, teamsOf } from './newSpaces';
import { kinds, ROSTERS, setUp, Table, valueFor } from './table';

const require = createRequire(import.meta.url);
const study = require('../docs/round-39/historical.cjs')(40);
const ok = { ok: true };
const no = (error: string) => ({ ok: false, error });
const last = (t: Table, type: string) => t.events.filter((e) => e.type === type).at(-1);
const WINDOW = AUCTION_RULES.windowMs;
const views = (m: MatchEngine) => [m.publicState(), ...m.publicState().players.map((p) => m.privateState(p.id))];

describe('the clock', () => {
  it('runs 15 seconds from when the screens have caught up, whatever anyone does', () => {
    const t = bossGives('auction');
    const { readyAt } = t.pub.turn!;
    expect(readyAt).toBeGreaterThan(t.m.clock);
    expect(t.pub).toMatchObject({ phase: 'auction', endsAt: readyAt! + WINDOW, choice: null, auction: { left: null } });
    // Nobody can bid before everyone has seen what this is about.
    expect(t.bid(player(t, 0), 1)).toEqual(no('still_moving'));
    t.show();
    for (const p of t.pub.players) {
      expect(t.me(p.id).actions).toEqual(['bid']);
      expect(t.bid(p.id, 2)).toEqual(ok);
    }
    expect(t.pub.endsAt).toBe(readyAt! + WINDOW);
    expect(t.m.tick(readyAt! + WINDOW - 1)).toBe(false);
    expect(t.pub.phase).toBe('auction');
    expect(t.m.tick(readyAt! + WINDOW)).toBe(true);
    expect(t.pub.phase).toBe('handoff');
    expect(t.pub.auction).toBeNull();
  });

  it('takes a bid up to the last millisecond and not after it, even if the clock hasn’t looked yet', () => {
    const at = (left: number) => {
      const t = inAuction('nothing');
      const { id } = t.pub.auction!;
      const result = t.m.playerCommand(player(t, 0), { commandId: 'late', command: { type: 'bid', auctionId: id, amount: 3 } }, t.pub.endsAt! - left);
      return [result, t.play.auction!.bids.some(Boolean)];
    };
    expect(at(1)).toEqual([ok, true]);
    expect(at(0)).toEqual([no('auction_closed'), false]);
    expect(at(-400)).toEqual([no('auction_closed'), false]);
  });

  it('stands still only while a whole team is gone (Q388 A), and gives the time back', () => {
    const t = inAuction('nothing', { players: 5 });
    const pair = t.pub.teams.findIndex((x) => x.members.length === 2);
    const [a, b] = t.pub.teams[pair].members;
    const { endsAt } = t.pub;
    t.m.tick(t.m.clock + 4000);
    // One of the two phones sleeps.
    t.m.setPlayerConnected(a, false, t.m.clock);
    expect(t.pub).toMatchObject({ endsAt, waitingFor: [], recovery: [], auction: { left: null } });
    expect(t.bid(b, 6)).toEqual(ok);
    t.m.setPlayerConnected(b, false, t.m.clock);
    expect(t.pub).toMatchObject({ endsAt: null, auction: { left: WINDOW - 4000 } });
    expect([...t.pub.waitingFor].sort()).toEqual([a, b].sort());
    expect(t.m.tick(t.m.clock + 3_600_000)).toBe(false);
    expect(t.bid(t.pub.players.find((p) => p.connected)!.id, 1)).toEqual(no('auction_held'));
    t.m.setPlayerConnected(a, true, t.m.clock);
    expect(t.pub.endsAt).toBe(t.m.clock + WINDOW - 4000);
    expect(t.me(a).auction).toMatchObject({ bid: 6, by: b });
  });

  it('the host can go on without that team, whose last bid stands', () => {
    const t = inAuction('nothing', { coins: [20, 20] });
    const [a, b] = t.pub.teams[teamsOf(t)[0]].members;
    expect(t.bid(a, 7)).toEqual(ok);
    for (const id of [a, b]) t.m.setPlayerConnected(id, false, t.m.clock);
    const go = (playerIds: string[], auctionId = t.pub.auction!.id) => t.m.hostCommand({ commandId: `${t.m.version}/${playerIds}`, command: { type: 'bidWithout', auctionId, playerIds } }, t.m.clock);
    expect(go([a, b], 'x')).toEqual(no('stale'));
    expect(go([player(t, 1)])).toEqual(no('player_is_back'));
    // Only the ones the host saw as missing.
    expect(go([a])).toEqual(ok);
    expect(t.pub.endsAt).toBeNull();
    expect(go([b])).toEqual(ok);
    expect(t.pub.endsAt).not.toBeNull();
    // Someone who comes back can bid, and is waited for again after that.
    t.m.setPlayerConnected(a, true, t.m.clock);
    expect(t.bid(a, 9)).toEqual(ok);
    t.m.setPlayerConnected(a, false, t.m.clock);
    expect(t.pub.waitingFor).toEqual([a]);
    t.closeAuction();
    expect(coinsOf(t)).toEqual([11, 20]);
  });

  it('a pause and a restart keep the bids and what was left', () => {
    const t = inAuction('nothing');
    t.m.tick(t.m.clock + 5000);
    expect(t.bid(player(t, 0), 4)).toEqual(ok);
    const { endsAt } = t.pub;
    t.host({ type: 'pause' });
    expect(t.bid(player(t, 0), 5)).toEqual(no('paused'));
    expect(t.m.tick(t.m.clock + 60_000)).toBe(false);
    t.host({ type: 'resume' });
    expect(t.pub.endsAt).toBe(endsAt! + 60_000);
    const back = t.restarted();
    expect(back.play.auction).toEqual(t.play.auction);
    expect(back.pub.endsAt! - back.m.clock).toBe(10_000);
    for (const x of [t, back]) x.closeAuction();
    expect(back.play.ledger).toEqual(t.play.ledger);
    expect(back.events).toEqual(t.events);
  });
});

describe('bids', () => {
  it('a team has one, which any of its players can change until time is up', () => {
    const t = inAuction('nothing', { players: 7, trio: true, team: 3 });
    const mates = t.pub.teams[teamsOf(t)[0]].members;
    expect(mates).toHaveLength(3);
    for (const [i, id] of mates.entries()) {
      expect(t.bid(id, 10 - i)).toEqual(ok);
      for (const m of mates) expect(t.me(m).auction).toMatchObject({ bid: 10 - i, by: id, most: 15 });
    }
    expect(t.bid(mates[0], 0)).toEqual(ok);
    expect(t.me(mates[1]).auction).toMatchObject({ bid: 0 });
  });

  it('only takes whole coins the team really has', () => {
    const t = inAuction('nothing', { coins: [12, -3] });
    const id = player(t, 0);
    const before = t.m.checkpoint();
    for (const amount of [13, 1e9]) expect(t.bid(id, amount)).toEqual(no('bid_too_high'));
    for (const amount of [-1, 1.5, NaN, Infinity, '5', null, undefined]) expect(t.bid(id, amount as number)).toEqual(no('invalid_bid'));
    expect(t.bid(player(t, 1), 1)).toEqual(no('bid_too_high'));
    expect(t.try(id, { type: 'bid', auctionId: 'other', amount: 1 })).toEqual(no('auction_closed'));
    expect(t.m.checkpoint()).toEqual(before);
    expect(t.bid(id, 12)).toEqual(ok);
    expect(t.bid(player(t, 1), 0)).toEqual(ok);
  });

  it('the same press sent again changes nothing, also after a teammate’s newer bid', () => {
    const t = inAuction('nothing');
    const [a, b] = [player(t, 0), player(t, 0, 1)];
    const send = () => t.m.playerCommand(a, { commandId: 'once', command: { type: 'bid', auctionId: t.pub.auction!.id, amount: 5 } }, t.m.clock);
    expect(send()).toEqual(ok);
    expect(t.bid(b, 8)).toEqual(ok);
    expect(send()).toEqual({ ok: true, duplicate: true });
    expect(t.me(a).auction!.bid).toBe(8);
  });

  it('a save that fails leaves the bid as it was, and the auction open', () => {
    const t = inAuction('nothing');
    t.bid(player(t, 0), 3);
    const before = t.m.checkpoint();
    t.m.onSave = () => {
      throw new Error('disk full');
    };
    expect(t.bid(player(t, 0), 9)).toEqual(no('save_failed'));
    expect(t.m.tick(t.pub.endsAt!)).toBe(false);
    expect(t.m.checkpoint()).toEqual(before);
    t.m.onSave = null;
    expect(t.m.tick(t.pub.endsAt!)).toBe(true);
    expect(t.pub.phase).toBe('handoff');
  });
});

describe('what rivals and the TV can notice', () => {
  it('nothing at all: not the version, the clock, the wallets or what anyone else’s phone shows', () => {
    const t = inAuction('star', { players: 6, coins: [15, 9, 4] });
    const team = teamsOf(t)[0];
    const mates = t.pub.teams[team].members;
    const outside = () => JSON.stringify([t.pub, ...t.pub.players.filter((p) => !mates.includes(p.id)).map((p) => t.me(p.id))]);
    const before = outside();
    const { endsAt } = t.pub;
    let now = t.m.clock;
    const press = (id: string, amount: number) => t.m.playerCommand(id, { commandId: `x${now}`, command: { type: 'bid', auctionId: t.pub.auction!.id, amount } }, (now += 700));
    for (const [id, amount] of [[mates[0], 5], [mates[1], 6], [mates[0], 99], [mates[1], 0]] as [string, number][]) {
      const result = press(id, amount);
      expect(result).toEqual(amount === 99 ? no('bid_too_high') : ok);
      if (result.ok) expect(t.m.privateTo).toBe(team);
      expect(outside()).toBe(before);
    }
    expect(t.pub.endsAt).toBe(endsAt);
    // The clock goes on for everyone at the same moments as without any bid.
    const plain = inAuction('star', { players: 6, coins: [15, 9, 4] });
    for (let k = now; k <= endsAt! + 100; k += 100) {
      t.m.tick(k);
      plain.m.tick(k);
      expect(t.pub.phase).toBe(plain.pub.phase);
      if (t.pub.phase === 'auction') expect(t.pub).toEqual(plain.pub);
    }
  });

  it('the penalty is drawn as it opens, and nobody is told which until the bids are open', () => {
    for (const penalty of Object.keys(PENALTIES) as Penalty[]) {
      const t = inAuction(penalty);
      t.bid(player(t, 0), 5);
      for (const x of [t, t.restarted()]) {
        const text = JSON.stringify(views(x.m));
        for (const secret of ['"penalty"', '"bids"', '"without"']) expect(text).not.toContain(secret);
        expect(text).not.toContain(PENALTIES[penalty].name);
      }
      t.closeAuction();
      expect(last(t, 'penalty')).toMatchObject({ penalty });
    }
  });

  it('a player who joins again sees their own team’s bid and nothing of the others', () => {
    const t = inAuction('nothing');
    t.bid(player(t, 0), 5);
    t.bid(player(t, 1), 11);
    const back = t.restarted();
    expect([back.me(player(t, 0, 1)).auction!.bid, back.me(player(t, 1, 1)).auction!.bid]).toEqual([5, 11]);
    expect(JSON.stringify(back.pub)).not.toContain('"bid"');
    expect(back.pub.log?.join?.() ?? '').not.toContain('11');
  });
});

describe('settling', () => {
  it('shows every bid at once, the lowest keeps its coins and gets the penalty, and all the others pay exactly once', () => {
    const t = inAuction('coins', { players: 8, coins: [30, 30, 30, 30] });
    [7, 3, 12, 9].forEach((amount, team) => expect(t.bid(player(t, team), amount)).toEqual(ok));
    t.closeAuction();
    expect(coinsOf(t)).toEqual([23, 15, 18, 21]);
    expect(kinds(t.events).slice(-4)).toEqual(['bids', 'coins', 'penalty', 'coins']);
    expect((last(t, 'bids') as { bids: number[] }).bids).toEqual(t.pub.order.map((_, team) => [7, 3, 12, 9][teamsOf(t).indexOf(team)]));
    expect(t.play.ledger.entries.filter((e) => e.reason === 'bid')).toHaveLength(3);
    const back = t.restarted();
    back.m.tick(back.m.clock + 1000);
    expect(coinsOf(back)).toEqual([23, 15, 18, 21]);
  });

  it('counts a team that never bid as 0. If nobody does, all of them are tied and nobody pays', () => {
    const one = inAuction('nothing', { players: 6, coins: [20, 20, 20] });
    one.bid(player(one, 0), 2);
    one.bid(player(one, 2), 1);
    one.closeAuction();
    expect([coinsOf(one), last(one, 'tosses')]).toEqual([[18, 20, 19], undefined]);
    const none = inAuction('nothing', { players: 6 });
    none.closeAuction();
    expect(coinsOf(none)).toEqual([15, 15, 15]);
    expect((last(none, 'tosses') as { tosses: { tied: number[] }[] }).tosses[0].tied).toEqual([0, 1, 2]);
  });

  it('tied lowest bids toss coins until one team is left. The others that tied pay their bid', () => {
    const loser = new Set<number>();
    for (let k = 0; k < 60; k++) {
      const t = inAuction('nothing', { players: 8, coins: [20, 20, 20, 20] }).with((_, s) => void (s.streams.auction = { value: k * 7919, draws: 0 }));
      [4, 9, 4, 4].forEach((amount, team) => t.bid(player(t, team), amount));
      t.closeAuction();
      const { tosses, loser: unlucky } = last(t, 'tosses') as { tosses: { tied: number[]; tails: number[] }[]; loser: number };
      expect(tosses[0].tied).toHaveLength(3);
      tosses.slice(1).forEach((x, i) => expect(x.tied).toEqual(tosses[i].tails.length ? tosses[i].tails : tosses[i].tied));
      expect(tosses.at(-1)!.tails).toEqual([unlucky]);
      const at = teamsOf(t).indexOf(unlucky);
      loser.add(at);
      expect(coinsOf(t)).toEqual([4, 9, 4, 4].map((bid, team) => (team === at ? 20 : 20 - bid)));
    }
    expect([...loser].sort()).toEqual([0, 2, 3]);
  });

  it('tosses again when everyone shows the same, as often as it takes, and every team is as likely to lose', () => {
    // Heads is below a half. Three times all heads, twice all tails, then one tail.
    const faces = [...Array(9).fill(0.1), ...Array(6).fill(0.9), 0.1, 0.9, 0.1];
    expect(tossFor([0, 2, 3], () => faces.shift()!)).toEqual([
      ...Array(3).fill({ tied: [0, 2, 3], tails: [] }),
      ...Array(2).fill({ tied: [0, 2, 3], tails: [0, 2, 3] }),
      { tied: [0, 2, 3], tails: [2] },
    ]);
    expect(tossFor([1], () => 0)).toEqual([]);
    for (const n of [2, 3, 5]) {
      const lost = Array(n).fill(0);
      const draw = stream({}, 'x', n);
      for (let k = 0; k < 20_000; k++) lost[tossFor(lost.map((_, i) => i), draw).at(-1)!.tails[0]]++;
      for (const x of lost) expect(Math.abs(x / 20_000 - 1 / n)).toBeLessThan(0.015);
    }
  });
});

describe('the penalties', () => {
  it('come by their approved shares, as in the study', () => {
    const names = Object.keys(PENALTIES) as Penalty[];
    expect(names.map((x) => PENALTIES[x].share)).toEqual(study.auctionPool.map((x: [string, number]) => x[1]));
    expect(names.reduce((n, x) => n + PENALTIES[x].share, 0)).toBe(100);
    const [a, b] = [stream({}, 'x', 3), stream({}, 'x', 3)];
    const met = names.map(() => 0);
    for (let i = 0; i < 20_000; i++) {
      const got = names.indexOf(byShare(PENALTIES, a));
      expect(got).toBe(study.weightedIndex(study.auctionPool, b));
      met[got]++;
    }
    met.forEach((n, i) => expect(Math.abs(n / 200 - PENALTIES[names[i]].share)).toBeLessThan(1.5));
  });

  /** The team that moves bids nothing and its rival 1, so it always gets the penalty. */
  const punished = (penalty: Penalty, place: Parameters<typeof inAuction>[1] = {}, before: (play: Table['play'], team: number) => void = () => {}) => {
    const t = inAuction(penalty, { ...place, coins: [15, 20, ...(place.coins ?? [])].map((n, i) => place.coins?.[i] ?? n) }).with((play) => before(play, play.opening.order[0]));
    for (const team of teamsOf(t).keys()) if (team) expect(t.bid(player(t, team), 1)).toEqual(ok);
    t.closeAuction();
    return t;
  };

  it.each([[40, 25], [15, 0], [4, 0], [0, 0], [-3, -3]])('coins: from %i to %i, never into debt', (coins, left) => {
    expect(coinsOf(punished('coins', { coins: [coins] }))).toEqual([left, 19]);
  });
  it.each([[15, 8], [1, 1], [0, 0], [-3, -3]])('half: from %i to %i', (coins, left) => {
    expect(coinsOf(punished('half', { coins: [coins] }))).toEqual([left, 19]);
  });

  it('item: one random item from either bag, or 15 coins', () => {
    const lost = new Set<number>();
    for (let k = 0; k < 30; k++) {
      const t = inAuction('item', { coins: [15, 20], bags: { 0: [ITEM.stride], 1: [ITEM.shield, ITEM.portal] } }).with((_, s) => void (s.streams.auction = { value: k * 7919, draws: 0 }));
      t.bid(player(t, 1), 1);
      t.closeAuction();
      const { pawn } = t.pub.turn!;
      const left = [...t.bag(pawn), ...t.bag(pawn ^ 1)];
      expect(left).toHaveLength(2);
      lost.add([ITEM.stride, ITEM.shield, ITEM.portal].find((id) => !left.includes(id))!);
      expect(JSON.stringify(t.pub)).not.toContain('Lost ');
      expect(t.me(t.mover).bagLog.at(-1)).toMatch(/^Lost .* in the Boss Auction$/);
    }
    expect(lost.size).toBe(3);
    const none = punished('item', { coins: [20] });
    expect([coinsOf(none)[0], last(none, 'penalty')]).toEqual([5, { type: 'penalty', team: teamsOf(none)[0], penalty: 'item', fine: 15 }]);
  });

  it('star: one star, or up to 10 coins, and no protection helps', () => {
    const t = punished('star', { stars: [2, 0], bags: { 0: [ITEM.insurance] } });
    expect([starsOf(t), coinsOf(t)[0], t.bag(t.pub.turn!.pawn)]).toEqual([[1, 0], 15, [ITEM.insurance]]);
    expect(coinsOf(punished('star'))[0]).toBe(5);
    expect(coinsOf(punished('star', { coins: [4] }))[0]).toBe(0);
  });

  it('nothing: the lucky one keeps everything', () => {
    const t = punished('nothing', { stars: [1, 0] });
    expect([coinsOf(t), starsOf(t)]).toEqual([[15, 19], [1, 0]]);
  });

  it('rolls: the next roll of each pawn is worth 3 at most, once, and the die is left as it fell', () => {
    let t = punished('rolls');
    const { team } = t.pub.turn!;
    expect(t.pub.teams[team].pawns.map((p) => p.slowed)).toEqual([true, true]);
    expect(t.pub.teams[1 - team].pawns.map((p) => p.slowed)).toEqual([false, false]);
    const rolls: (number | null)[] = [];
    for (let k = 0; k < 8; k++) {
      t.show();
      t.step();
      if (t.pub.phase === 'scheduledGame') t.step();
      t = t.with((play, s) => (play.race.pawns.fill('p39'), void (s.streams.dice = { value: valueFor(5, 6), draws: 0 })));
      const mine = t.pub.turn!.team === team;
      t.roll();
      if (mine) rolls.push(t.pub.turn!.roll);
      if (mine && rolls.length === 1) expect(t.events[0]).toMatchObject({ type: 'roll', face: 5, total: 3, slowed: true });
      while (t.pub.phase !== 'handoff') t.step();
    }
    expect(rolls).toEqual([3, 3, 5, 5]);
  });

  it('rolls: with one more roll only that pawn is slowed, and without any it costs 15 coins', () => {
    const one = punished('rolls', { turn: 38 });
    expect(one.play.inv.slowed.filter(Boolean)).toHaveLength(1);
    const none = punished('rolls', { last: true, coins: [20] });
    expect([coinsOf(none)[0], none.play.inv.slowed.some(Boolean)]).toEqual([5, false]);
    // Slowed already, so there is nothing left to slow.
    const again = punished('rolls', { coins: [20] }, (play) => void play.inv.slowed.fill(true));
    expect(coinsOf(again)[0]).toBe(5);
  });

  it('shop: the next shop is shut for the whole team, once', () => {
    const t = punished('shop');
    const { team } = t.pub.turn!;
    expect(t.pub.teams.map((x) => x.missesShop)).toEqual([0, 1].map((x) => x === team));
    // The South shop is beside the step onto Start.
    const past = (misses: boolean) => {
      const x = setUp({ at: 'p44', face: 1, star: 't7', cash: 30 }).with((play) => (play.inv.missShop.fill(misses), void (play.inv.shelves.southShop = [{ id: ITEM.stride, left: 1 }])));
      x.roll();
      return x;
    };
    expect(past(false).pub.choice?.kind).toBe('shop');
    const shut = past(true);
    expect([shut.pub.phase, last(shut, 'shop')]).toEqual(['handoff', { type: 'shop', shop: 'southShop', open: false, missed: true }]);
    // It was only that one, and only for the team that came past.
    expect(shut.pub.teams.map((x) => x.missesShop)).toEqual([0, 1].map((x) => x !== shut.pub.turn!.team));
    expect(coinsOf(punished('shop', { last: true, coins: [20] }))[0]).toBe(5);
    expect(coinsOf(punished('shop', { coins: [20] }, (play) => void play.inv.missShop.fill(true)))[0]).toBe(5);
  });

  it('a lost auction can leave the last turns shorter, but never a debt', () => {
    for (const penalty of Object.keys(PENALTIES) as Penalty[])
      for (const coins of [-10, -3, 0, 1, 14, 15, 16]) expect(coinsOf(punished(penalty, { coins: [coins] }))[0]).toBeGreaterThanOrEqual(Math.min(0, coins));
  });
});

it.each(ROSTERS)('settles for %i players (trio: %s) with everyone bidding', (players, trio) => {
  const t = inAuction('nothing', { players, trio });
  const before = coinsOf(t);
  t.pub.teams.forEach((team, i) => team.members.forEach((id) => expect(t.bid(id, 1 + i)).toEqual(ok)));
  t.closeAuction();
  expect(coinsOf(t).reduce((a, b) => a + b, 0)).toBe(before.reduce((a, b) => a + b, 0) - t.pub.teams.reduce((n, _, i) => n + 1 + i, 0) + 1);
  expect(quietTurn(t).play.race.pawns.every((p) => p === QUIET || p === 'p40')).toBe(true);
});
