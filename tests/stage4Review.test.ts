import { afterEach, describe, expect, it, vi } from 'vitest';
import { stockFor } from '../src/engine/foundation/inventory';
import { MatchEngine } from '../src/engine/match';
import { moveAt } from '../src/engine/foundation/schedule';
import { choiceId as idOf, currentMove, sceneNow } from '../src/engine/play';
import { worthHaving } from '../src/engine/worth';
import { LEVERS, START, type LeverId, type SpaceId } from '../src/shared/board';
import { ITEM, ITEM_RULES, ITEMS } from '../src/shared/items';
import { atShop, draws, holding, into, setUp, spinning, sides, Table, valueFor } from './table';

/** The Boss, the Trickster and Chance can upset anything. A test that sets `quiet.on` asks what the older rules say when none of them is near. */
const quiet = vi.hoisted(() => ({ on: false }));
vi.mock('../src/engine/upsets', async (real) => (await import('./quiet')).quietly(quiet, await real()));
afterEach(() => void (quiet.on = false));

/** Regression tests for the independent review of Stage 4 (PR 14), finding by finding. */

const ok = { ok: true };
const no = (error: string) => ({ ok: false, error });
const FULL = [ITEM.shield, ITEM.payday, ITEM.rainBoots];
/** The same match again, so trying something out changes nothing. */
const copy = (t: Table) => t.with(() => {});
/** Passes a copy on exactly as a phone would, from what it was last sent. */
const sendOf = (t: Table, from: number, id: number, by = t.owner(from)) => {
  const { uid, item, ...version } = t.me(by).bags.find((b) => b.pawn === from)!.items.find((i) => i.item === id)!;
  return { type: 'sendItem', turnId: t.pub.turn!.turnId, from, uid, ...version };
};

// ---------- finding 1 ----------

describe('1 · the server keeps the deadline to defend', () => {
  /** An attack that is waiting for its answer, and how things stand once it is settled either way. */
  interface Attacked {
    t: Table;
    by: string;
    uid: number;
    blocked: (t: Table) => void;
    struck: (t: Table) => void;
  }
  const coins = (t: Table) => t.pub.teams.map((x) => x.coins);
  const paid = (t: Table, reason: string) => t.play.ledger.entries.filter((e) => e.reason === reason).length;
  const carries = (t: Table, uid: number) => t.play.inv.bags.flat().filter((c) => c.uid === uid).length;

  const ATTACKS: Record<string, () => Attacked> = {
    'coin theft': () => {
      const base = holding([ITEM.heist], { face: 1 });
      const { team, rival, first, defender } = sides(base);
      const t = base.carrying({ [first]: [ITEM.shield] });
      expect(t.use(ITEM.heist, `coins/${rival}`)).toEqual(ok);
      const after = (x: Table, mine: number, theirs: number, thefts: number) => {
        expect([coins(x)[team], coins(x)[rival], paid(x, 'theft')]).toEqual([mine, theirs, thefts]);
      };
      return { t, by: defender, uid: t.play.inv.bags[first][0].uid, blocked: (x) => after(x, 15, 15, 0), struck: (x) => after(x, 23, 7, 1) };
    },
    'star protection': () => {
      const base = holding([ITEM.heist], { face: 1, cash: 20 });
      const { team, rival, second, bench } = sides(base);
      const t = draws(base.carrying({ [second]: [ITEM.insurance] }).with((play) => play.stars.fill(1)), 'itemContests', 0.5, 1);
      expect(t.use(ITEM.heist, `star/${rival}`)).toEqual(ok);
      const after = (x: Table, mine: number, theirs: number) => {
        expect([x.pub.teams[team].stars, x.pub.teams[rival].stars, coins(x)[team], coins(x)[rival], paid(x, 'heist')]).toEqual([mine, theirs, 5, 20, 1]);
      };
      return { t, by: bench, uid: t.play.inv.bags[second][0].uid, blocked: (x) => after(x, 1, 1), struck: (x) => after(x, 2, 0) };
    },
    'a personal attack': () => {
      const base = holding([ITEM.deadWeight], { face: 1 });
      const { first, defender } = sides(base);
      const t = base.carrying({ [first]: [ITEM.shield] });
      expect(t.use(ITEM.deadWeight, `pawn/${first}`)).toEqual(ok);
      return { t, by: defender, uid: t.play.inv.bags[first][0].uid, blocked: (x) => expect(x.play.inv.bonus[first]).toBe(0), struck: (x) => expect(x.play.inv.bonus[first]).toBe(-2) };
    },
    'a trapped lever': () => {
      const t = holding([ITEM.shield], { at: into(LEVERS.platform), face: 2 }).with(({ inv }) => inv.traps.push({ lever: 'platform', team: 1 }));
      const { team, pawn } = t.pub.turn!;
      t.roll();
      t.answer('pull');
      const after = (x: Table, coinsNow: number, fines: number) => {
        // The lever works either way. The turn goes on to a Blue space.
        expect(x.pub.board).toMatchObject({ quarter: 1, locked: ['platform'] });
        expect([coins(x)[team], paid(x, 'sabotage'), x.play.inv.traps.length]).toEqual([coinsNow + 3, fines, 0]);
      };
      return { t, by: t.mover, uid: t.play.inv.bags[pawn][0].uid, blocked: (x) => after(x, 15, 0), struck: (x) => after(x, 10, 1) };
    },
  };
  const opened = (name: string) => {
    const a = ATTACKS[name]();
    expect(a.t.pub.choice?.kind).toBe('defend');
    a.t.show();
    const block = { commandId: 'block', command: { type: 'answer', choiceId: a.t.me(a.by).choice!.id, option: `block/${a.uid}` } };
    return { ...a, end: a.t.pub.endsAt!, block, press: (at: number, x = a.t) => x.m.playerCommand(a.by, block, at) };
  };

  describe.each(Object.keys(ATTACKS))('%s', (name) => {
    it('accepts an answer 1 ms before the deadline', () => {
      const { t, end, press, blocked, uid } = opened(name);
      expect(press(end - 1)).toEqual(ok);
      blocked(t);
      expect(carries(t, uid)).toBe(0);
      const settled = t.play;
      t.m.tick(end + 45);
      expect(t.play.ledger).toEqual(settled.ledger);
      expect(t.play.inv).toEqual(settled.inv);
    });

    it.each([['exactly at', 0], ['1 ms after', 1], ['45 ms after', 45], ['a minute after', 60_000]])('takes the timeout first %s the deadline, before the timer has run', (_, late) => {
      const { t, end, press, struck, uid } = opened(name);
      expect(press(end + late)).toEqual(no('stale'));
      struck(t);
      expect(carries(t, uid)).toBe(1);
      // Neither the timer nor another try settles it again.
      const settled = t.play;
      expect(press(end + late + 1)).toEqual(no('stale'));
      t.m.tick(end + late + 2);
      expect(t.play.ledger).toEqual(settled.ledger);
      expect(t.play.inv).toEqual(settled.inv);
      expect(t.play.stars).toEqual(settled.stars);
    });

    it('counts a repeated press once', () => {
      const { t, end, press, blocked } = opened(name);
      expect(press(end - 1)).toEqual(ok);
      const { play } = t.m.checkpoint();
      expect(press(end + 45)).toEqual({ ok: true, duplicate: true });
      blocked(t);
      expect(t.play.ledger).toEqual(play!.ledger);
    });

    it('keeps the time that was left through a pause, and a pause can’t rescue a late answer', () => {
      const { t, end, press, blocked, struck } = opened(name);
      const late = copy(t);
      late.m.hostCommand({ commandId: 'p', command: { type: 'pause' } }, end + 45);
      expect(late.pub.paused).toBe(true);
      struck(late);

      t.m.hostCommand({ commandId: 'p', command: { type: 'pause' } }, end - 1000);
      expect(press(end + 30_000)).toEqual(no('paused'));
      t.m.hostCommand({ commandId: 'r', command: { type: 'resume' } }, end + 59_000);
      expect(t.pub.endsAt).toBe(end + 60_000);
      const inTime = copy(t);
      expect(press(end + 59_999, inTime)).toEqual(ok);
      blocked(inTime);
      expect(press(end + 60_000)).toEqual(no('stale'));
      struck(t);
    });

    it('keeps the deadline through a restart just before it', () => {
      const { t, end, press, blocked, struck } = opened(name);
      t.m.tick(end - 1);
      const back = t.restarted();
      expect(back.pub.endsAt! - back.m.clock).toBe(1);
      const now = back.m.clock;
      const inTime = copy(back);
      expect(press(now, inTime)).toEqual(ok);
      blocked(inTime);
      expect(press(now + 1, back)).toEqual(no('stale'));
      struck(back);
    });

    it('changes nothing when the settlement can’t be saved, and settles once when it can', () => {
      const { t, end, press, struck } = opened(name);
      const before = t.m.checkpoint();
      const save = t.m.onSave;
      const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
      t.m.onSave = () => {
        throw new Error('disk full');
      };
      expect(press(end + 45)).toEqual(no('save_failed'));
      expect(t.m.tick(end + 100)).toBe(false);
      expect(t.m.checkpoint()).toEqual(before);
      quiet.mockRestore();
      t.m.onSave = save;
      expect(press(end + 200)).toEqual(no('stale'));
      struck(t);
    });
  });

  it('lets only one of two teammates block, and neither once time is up', () => {
    const base = holding([ITEM.heist], { face: 1 });
    const { first, second, rival, defender, bench } = sides(base);
    const t = base.carrying({ [first]: [ITEM.shield], [second]: [ITEM.shield] });
    t.use(ITEM.heist, `coins/${rival}`);
    t.show();
    const end = t.pub.endsAt!;
    const { bags } = t.play.inv;
    const choiceId = idOf(t.play);
    const press = (x: Table, by: string, pawn: number, at: number) =>
      x.m.playerCommand(by, { commandId: `b${pawn}`, command: { type: 'answer', choiceId, option: `block/${bags[pawn][0].uid}` } }, at);
    const race = copy(t);
    expect(press(race, defender, first, end - 1)).toEqual(ok);
    expect(press(race, bench, second, end - 1)).toEqual(no('stale'));
    expect([race.bag(first), race.bag(second)]).toEqual([[], [ITEM.shield]]);
    expect(coins(race)).toEqual([15, 15]);
    expect(press(t, defender, first, end)).toEqual(no('stale'));
    expect(press(t, bench, second, end)).toEqual(no('stale'));
    expect([t.bag(first), t.bag(second)]).toEqual([[ITEM.shield], [ITEM.shield]]);
    expect(coins(t).sort((a, b) => a - b)).toEqual([7, 23]);
  });

  it('saves the timeout by itself, so replaying the journal gives the same match', () => {
    const { t, end, press } = opened('coin theft');
    const start = t.m.checkpoint();
    t.saved = [];
    press(end + 45);
    expect(t.saved.map((x) => x.input.kind)).toEqual(['tick']);
    const again = new Table(new MatchEngine({ roomCode: 'TEST', seed: 1, state: start }));
    for (const { input } of t.saved) expect(again.m.apply(input)).toEqual(ok);
    expect(again.m.checkpoint()).toEqual(t.m.checkpoint());
  });

  it('holds the other automatic endings to the same rule', () => {
    // The end of a turn: a late transfer or a late press doesn't count, and only one turn passes.
    const t = holding([ITEM.shield], { face: 1 });
    const { turnId, pawn } = t.pub.turn!;
    t.roll();
    t.show();
    expect(t.pub.phase).toBe('handoff');
    const end = t.pub.endsAt!;
    const { mover } = t;
    const send = copy(t);
    expect(send.m.playerCommand(mover, { commandId: 's', command: sendOf(send, pawn, ITEM.shield) }, end)).toMatchObject({ ok: false });
    expect(send.bag(pawn)).toEqual([ITEM.shield]);
    expect(t.m.playerCommand(mover, { commandId: 'e', command: { type: 'endTurn', turnId } }, end + 45)).toEqual(no('stale'));
    expect(t.pub.turn!.turnId).toBe(turnId + 1);
    // The result of a round's game.
    while (t.pub.phase !== 'scheduledGame') t.step();
    const { round } = t.pub;
    expect(t.m.hostCommand({ commandId: 'f', command: { type: 'finishRound', round } }, t.pub.endsAt! + 45)).toMatchObject({ ok: false });
    expect(t.pub.round).toBe(round + 1);
  });
});

// ---------- finding 2 ----------

describe('2 · nothing is sold or given that could never be used (Q254)', () => {
  type Place = Partial<Parameters<typeof setUp>[0]> & { bag?: number[]; mate?: number[]; shop?: 'westShop' | 'southShop' };
  it('the South shop case: no Counterfeit Coin when no star is on the two steps left', () => {
    // Step by step as it was found: p44, Start, p46, nobody moves again.
    const t = atShop([[ITEM.counterfeit, 1]], { shop: 'southShop', face: 2, round: 20, last: true });
    expect(t.pub.choice).toBeNull();
    expect(t.events).toContainEqual({ type: 'shop', shop: 'southShop', open: false });
    expect(t.play.ledger.entries.some((e) => e.reason === 'shop')).toBe(false);
  });

  /** Rolls beside a shop with only these items out, on the last turn of round 20 of 20 unless told otherwise. */
  const started = new Map<string, Table>();
  const visit = (items: number[], place: Place = {}, change: (play: Table['play']) => void = () => {}) => {
    const { bag, mate, shop = 'westShop', cash = 30, ...rest } = place;
    const opening = { at: shop === 'westShop' ? 'p21' : 'p44', face: 3, star: 't7', round: 20, last: true, ...rest } as const;
    // Playing up to the last round takes a while, so each beginning is only made once.
    const name = JSON.stringify(opening);
    const base = started.get(name) ?? setUp(opening);
    started.set(name, base);
    const { pawn } = base.pub.turn!;
    const t = base
      .with((play) => {
        play.inv.shelves[shop] = items.map((id) => ({ id, left: 2 }));
        // Every bag starts empty, whatever happened on the way to the last round.
        play.inv.bags = play.inv.bags.map(() => []);
        play.stars.fill(0);
        play.ledger.cash.fill(cash);
        // The others stand where no Duel, Solo challenge or casino is within reach, so none of those matters here.
        // tests/encounterWorth.test.ts is about what they change.
        play.race.pawns = play.race.pawns.map((space, p) => (p === pawn ? space : 'p43'));
        play.race.trails = play.race.trails.map((trail, p) => (p === pawn ? trail : Array.from({ length: 15 }, (_, i) => `p${29 + i}` as SpaceId)));
        play.turn.before = sceneNow(play);
      })
      .carrying({ [pawn]: bag ?? [], [pawn ^ 1]: mate ?? [] })
      .with(change);
    t.roll();
    if (t.pub.choice?.kind === 'walk') t.answer('walk');
    const { choice } = t.me(t.mover);
    return { t, items: choice?.kind === 'shop' ? choice.offers.map((o) => o.item) : [] };
  };

  // West shop, then p22 (Red), fork B, p23 or p67 (Red), then star site t0.
  it.each<[string, number, Place, boolean]>([
    ['Counterfeit Coin, star on the way', ITEM.counterfeit, { face: 6, star: 't0' }, true],
    ['Counterfeit Coin, star at the last step', ITEM.counterfeit, { face: 4, star: 't0' }, true],
    // p23 is Lucky, which can bring one more roll (Stage 5E). Two steps end on the fork before it.
    ['Counterfeit Coin, star one step too far, but on Lucky', ITEM.counterfeit, { face: 3, star: 't0' }, true],
    ['Counterfeit Coin, star two steps too far', ITEM.counterfeit, { face: 2, star: 't0' }, false],
    ['Counterfeit Coin, not enough left for half a star', ITEM.counterfeit, { face: 6, star: 't0', cash: 17 }, false],
    ['Counterfeit Coin, just enough left', ITEM.counterfeit, { face: 6, star: 't0', cash: 18 }, true],
    ['Rain Boots, ending on Red', ITEM.rainBoots, { face: 1 }, true],
    ['Rain Boots, a road can end on Red', ITEM.rainBoots, { face: 3 }, true],
    ['Rain Boots, no Red to end on', ITEM.rainBoots, { face: 2 }, false],
    ['Payday, ending on Blue', ITEM.payday, { face: 2 }, true],
    ['Payday, ending on Red', ITEM.payday, { face: 1 }, false],
    ['Stride, after the last window', ITEM.stride, { face: 6 }, false],
    ['Loaded Dice, after the last window', ITEM.loadedDice, { face: 6 }, false],
    ['Shield, nobody left to attack', ITEM.shield, { face: 6 }, false],
    ['Shield, a lever ahead could be trapped', ITEM.shield, { shop: 'southShop', face: 5 }, true],
    ['Shield, the lever is one step too far', ITEM.shield, { shop: 'southShop', face: 4 }, false],
    ['Shield, that lever is locked', ITEM.shield, { shop: 'southShop', face: 5, board: { locked: ['platform'] } }, false],
    ['Insurance Policy, nobody left to attack', ITEM.insurance, { face: 6, star: 't0' }, false],
    ['Time Capsule', ITEM.timeCapsule, { face: 6 }, false],
  ])('on the last turn of the match: %s', (_, item, place, offered) => {
    expect(visit([item], place).items).toEqual(offered ? [item] : []);
  });

  it('a Loyalty Card needs something else worth buying, and the coins for it', () => {
    expect(visit([ITEM.loyaltyCard, ITEM.stride], { face: 2 }).items).toEqual([]);
    expect(visit([ITEM.loyaltyCard], { face: 2 }).items).toEqual([]);
    expect(visit([ITEM.loyaltyCard, ITEM.payday], { face: 2, cash: 7 }).items).toEqual([ITEM.loyaltyCard, ITEM.payday]);
    // 5 coins buy the card and leave 2, and a Payday costs 3 with the card.
    expect(visit([ITEM.loyaltyCard, ITEM.payday], { face: 2, cash: 5 }).items).toEqual([]);
    const { t } = visit([ITEM.loyaltyCard, ITEM.payday], { face: 2, cash: 6 });
    t.answer(`buy/${ITEM.loyaltyCard}`);
    t.answer(`buy/${ITEM.payday}`);
    expect(t.play.ledger.entries.filter((e) => e.reason === 'shop').map((e) => e.amount)).toEqual([3, 3]);
  });

  /** The case from the second review: p44, a 6, and a star at t2 that costs 17. Coins, bags and stock are given. */
  const secondCase = ({ cash = 10, stock = stockFor('southShop', 20, 20, 2), ...bags }: { cash?: number; stock?: number[]; bag?: number[]; mate?: number[] } = {}, change: (play: Table['play']) => void = () => {}) =>
    visit(stock, { shop: 'southShop', face: 6, star: 't2', cash, ...bags }, (play) => ((play.price = 17), change(play)));

  it('the second South shop case: a Payday that is only on the shelf pays for nothing', () => {
    expect(stockFor('southShop', 20, 20, 2)).toEqual(expect.arrayContaining([ITEM.counterfeit, ITEM.payday]));
    const { t, items } = secondCase();
    expect(items).not.toContain(ITEM.counterfeit);
    // Payday itself can still pay out, on the Blue space at the end.
    expect(items).toContain(ITEM.payday);
    // The server refuses it as well, and nothing is paid.
    const { choice } = t.me(t.mover);
    t.show();
    expect(t.try(t.mover, { type: 'answer', choiceId: choice!.id, option: `buy/${ITEM.counterfeit}` })).toEqual(no('invalid_option'));
    expect(t.pub.teams[t.pub.turn!.team].coins).toBe(10);
  });

  // The star is 9 with the coin, and Blue pays 6 first in the last rounds: 3 coins must be left, or none with a Payday.
  it.each<[string, Parameters<typeof secondCase>[0], boolean]>([
    ['Payday carried', { bag: [ITEM.payday] }, true],
    ['Payday in the other pawn’s bag, which can pass it over', { mate: [ITEM.payday] }, true],
    ['Payday carried in a full bag', { bag: [ITEM.payday, ITEM.shield, ITEM.rainBoots] }, true],
    ['3 coins left', { cash: 13 }, true],
    ['2 coins left', { cash: 12 }, false],
    ['enough for Payday as well', { cash: 17 }, true],
    ['1 coin short of Payday as well, but enough by itself', { cash: 16 }, true],
    ['a Loyalty Card that makes it cost 6', { cash: 9, bag: [ITEM.loyaltyCard] }, true],
    ['a Loyalty Card, and still 1 coin short', { cash: 8, bag: [ITEM.loyaltyCard] }, false],
  ])('Counterfeit Coin with %s', (_, have, offered) => {
    const { t, items } = secondCase(have);
    expect(items.includes(ITEM.counterfeit)).toBe(offered);
    if (!offered) return;
    // What is offered really does lead to the star.
    const { pawn } = t.pub.turn!;
    t.answer(`buy/${ITEM.counterfeit}${t.bag(pawn).length === 3 ? `/${t.play.inv.bags[pawn].find((c) => c.id !== ITEM.payday)!.uid}` : ''}`);
    if (t.bag(pawn ^ 1).includes(ITEM.payday)) expect(t.send(pawn ^ 1, ITEM.payday)).toEqual(ok);
    while (t.pub.choice && t.pub.choice.kind !== 'star') t.answer({ shop: 'leave', lever: 'pass', route: 'p16' }[t.pub.choice.kind as string]!);
    expect(t.me(t.mover).choice?.options).toContain('half');
  });

  it('counts a Payday from the shelf only when the coins cover both', () => {
    // Passing the star on the way pays nothing first, so the coin needs 9 left at t0. Ending there on Blue pays 6, or 12 with Payday.
    const west = (cash: number, face = 4) => visit([ITEM.counterfeit, ITEM.payday], { face, star: 't0', cash }, (play) => (play.price = 31)).items.includes(ITEM.counterfeit);
    // Half of 31 is 16. Alone: 10 for the coin and 10 left. With Payday: 17 for both and 4 left.
    expect([19, 20].map((cash) => west(cash))).toEqual([false, true]);
    // Half of 61 is 31. Alone: 35. Payday costs 7 and pays 6, so buying it doesn't help by itself.
    const dear = (cash: number, place: Place = {}) =>
      visit([ITEM.counterfeit, ITEM.payday], { face: 4, star: 't0', cash, ...place }, (play) => (play.price = 61)).items.includes(ITEM.counterfeit);
    expect([34, 35].map((cash) => dear(cash))).toEqual([false, true]);
    // The other pawn's Loyalty Card makes Payday 3, so 10 and 3 are paid and 12 comes in.
    expect([31, 32].map((cash) => dear(cash, { mate: [ITEM.loyaltyCard] }))).toEqual([false, true]);
  });

  it('an Insurance Policy doesn’t count a Counterfeit Coin or a Payday that the team can’t pay for as well', () => {
    // The rival can always pay for a Heist, so only the team's own coins matter.
    const armed = (play: Table['play']) => {
      play.ledger.cash[play.opening.order[1]] = 15;
      play.inv.bags[2 * play.opening.order[1]].push({ uid: ++play.inv.made, id: ITEM.heist, since: 1 });
    };
    const offered = (cash: number, stock: number[], bags: Place = {}) =>
      visit(stock, { last: false, face: 6, star: 't2', shop: 'southShop', cash, ...bags }, (play) => ((play.price = 17), armed(play))).items.includes(ITEM.insurance);
    // 14 for the policy. The star costs 17, and Blue pays 6 first.
    expect([24, 25].map((cash) => offered(cash, [ITEM.insurance]))).toEqual([false, true]);
    // The coin costs 10 and saves 8, so having it on the shelf doesn't help. Carrying it does: 9 for the star.
    expect([18, 24].map((cash) => offered(cash, [ITEM.insurance, ITEM.counterfeit, ITEM.payday]))).toEqual([false, false]);
    expect([16, 17].map((cash) => offered(cash, [ITEM.insurance], { bag: [ITEM.counterfeit] }))).toEqual([false, true]);
    expect([13, 14].map((cash) => offered(cash, [ITEM.insurance], { bag: [ITEM.counterfeit], mate: [ITEM.payday] }))).toEqual([false, true]);
    // An expensive star is another matter: 14 and 10 leave 25, and half of 61 is 31.
    const dear = (cash: number, stock: number[]) =>
      visit(stock, { last: false, face: 6, star: 't2', shop: 'southShop', cash }, (play) => ((play.price = 61), armed(play))).items.includes(ITEM.insurance);
    expect([48, 49].map((cash) => dear(cash, [ITEM.insurance, ITEM.counterfeit]))).toEqual([false, true]);
    expect(dear(49, [ITEM.insurance])).toBe(false);
  });

  describe('an Insurance Policy needs a star attack that the rules still allow', () => {
    type Change = (play: Table['play'], rivals: number[], me: number) => void;
    const arm = (play: Table['play'], team: number, items: number[]) => void (play.inv.bags[2 * team] = items.map((id) => ({ uid: ++play.inv.made, id, since: 1 })));
    /**
     * The reported case: the first of two teams in the last round, beside the South shop with a star of its own. Its
     * rivals each have 14 coins, no star and a Heist Contract. `change` makes it another case.
     */
    const look = (place: Place & { stock?: number[] } = {}, change: Change = () => {}) => {
      const { stock = [ITEM.insurance], ...rest } = place;
      return visit(stock, { last: false, shop: 'southShop', face: 2, ...rest }, (play) => {
        const { team: me } = currentMove(play);
        const rivals = play.opening.order.filter((x) => x !== me);
        play.stars[me] = 1;
        for (const rival of rivals) {
          play.ledger.cash[rival] = 14;
          arm(play, rival, [ITEM.heist]);
        }
        change(play, rivals, me);
      });
    };
    const sold = (place?: Parameters<typeof look>[0], change?: Change) => look(place, change).items.includes(ITEM.insurance);

    it('the reported case: 14 coins can’t pay for a Heist, and a Star Challenge needs two stars', () => {
      const stock = stockFor('southShop', 20, 20, 1);
      expect(stock).toContain(ITEM.insurance);
      const { t, items } = look({ stock });
      expect(t.pub).toMatchObject({ round: 20, turn: { turnId: 39 } });
      expect(items).not.toContain(ITEM.insurance);
      if (t.pub.choice?.kind === 'shop') {
        t.show();
        expect(t.try(t.mover, { type: 'answer', choiceId: t.me(t.mover).choice!.id, option: `buy/${ITEM.insurance}` })).toEqual(no('invalid_option'));
      }
      expect(t.pub.teams[t.pub.turn!.team].coins).toBe(30);
    });

    it.each<[string, Place, Change, boolean]>([
      ['a rival with 15 coins', {}, (play, [r]) => (play.ledger.cash[r] = 15), true],
      ['a rival without coins but with a star', {}, (play, [r]) => ((play.ledger.cash[r] = 0), (play.stars[r] = 1)), true],
      ['a rich rival with a star and nothing to use', {}, (play, [r]) => ((play.ledger.cash[r] = 40), (play.stars[r] = 1), arm(play, r, [])), false],
      ['no star of its own, and none on the way', {}, (play, [r], me) => ((play.ledger.cash[r] = 40), (play.stars[me] = 0)), false],
      ['no rival turns left', { last: true }, (play, [r]) => ((play.ledger.cash[r] = 40), (play.stars[r] = 1)), false],
      ['a Time Capsule that pays the rival as its turn begins', {}, (play, [r]) => ((play.ledger.cash[r] = 0), play.inv.capsules.push({ team: r, buried: 32, due: 40 })), true],
      ['a Time Capsule of its own', {}, (play, _, me) => play.inv.capsules.push({ team: me, buried: 32, due: 40 }), false],
    ])('with %s', (_, place, change, offered) => {
      expect(sold(place, change)).toBe(offered);
    });

    it('a rival that starts its turn on the star could buy it at half price, and then challenge', () => {
      const on = (items: number[], waiting: boolean, cash = 14): Change => (play, [r]) => {
        const { pawn } = moveAt(play.opening, 40);
        play.race.pawns[pawn] = play.race.star.site;
        play.race.star.waiting = waiting ? [pawn] : [];
        play.ledger.cash[r] = cash;
        arm(play, r, items);
      };
      const two = [ITEM.stride, ITEM.payday];
      expect(sold({}, on(two, true))).toBe(true);
      // It takes a Counterfeit Coin and a Star Challenge, so two items, and 8 coins for a star that costs 15.
      expect(sold({}, on([ITEM.heist], true))).toBe(false);
      expect([7, 8].map((cash) => sold({}, on(two, true, cash)))).toEqual([false, true]);
      // It was already asked about this star.
      expect(sold({}, on(two, false))).toBe(false);
    });

    it('counts what a rival could still earn before it attacks', () => {
      quiet.on = true;
      // The last team of round 19: the other one moves once more, after a game that can pay 4.
      const late: Place = { round: 19, turn: 38 };
      const has = (coins: number, items = [ITEM.heist]): Change => (play, [r]) => ((play.ledger.cash[r] = coins), arm(play, r, items));
      expect([10, 11].map((coins) => sold(late, has(coins)))).toEqual([false, true]);
      expect(sold(late, has(40, []))).toBe(false);
      // The first team of round 19: the other one still has a whole turn before its last one.
      const early: Place = { round: 19, turn: 37 };
      expect(sold(early, has(0))).toBe(true);
      expect(sold(early, has(15, []))).toBe(true);
      // With empty bags, one walk brings an item or the coins of a Blue space, not both.
      expect(sold(early, has(0, []))).toBe(false);
      // Earlier in the match nothing is ruled out.
      expect(sold({ round: 10, turn: 19 }, has(0, []))).toBe(true);
    });

    it('its own Star Challenge can cost it a star as well', () => {
      const late: Place = { round: 19, turn: 38 };
      const only = (star: number): Change => (play, [r]) => ((play.ledger.cash[r] = 0), arm(play, r, []), (play.stars[r] = star));
      expect(sold({ ...late, bag: [ITEM.starChallenge] }, only(1))).toBe(true);
      expect(sold({ ...late, mate: [ITEM.starChallenge] }, only(1))).toBe(true);
      expect(sold({ ...late, bag: [ITEM.starChallenge] }, only(0))).toBe(false);
      expect(sold(late, only(1))).toBe(false);
      // In the last round it has no turn left to use one.
      expect(sold({ bag: [ITEM.starChallenge] }, only(1))).toBe(false);
    });

    it('sells no more policies than there are attacks left, whichever pawn holds them', () => {
      quiet.on = true;
      const rich: Change = (play, rivals) => rivals.forEach((r) => (play.ledger.cash[r] = 15));
      const policy = [ITEM.insurance];
      expect(sold({}, rich)).toBe(true);
      expect(sold({ bag: policy }, rich)).toBe(false);
      expect(sold({ mate: policy }, rich)).toBe(false);
      // Three teams, so two attacks. With a bet won on the first rival's turn, the last one could pay for a Heist and still
      // buy a star to stake in a Duel, which is a third (Stage 5C).
      const three = { players: 6 };
      expect([{}, { bag: policy }, { mate: policy }, { bag: policy, mate: policy }, { bag: [...policy, ...policy], mate: policy }].map((have) => sold({ ...three, ...have }, rich))).toEqual([true, true, true, true, false]);
      // Only one of the two rivals has any coins. If it moves last it could first win a bet on the other one's Duel, and then
      // pay for a Heist and buy a star to stake as well (Stage 5C).
      const one = (i: number): Change => (play, rivals) => rivals.forEach((r, k) => (play.ledger.cash[r] = k === i ? 15 : 0));
      const have = [{}, { bag: policy }, { mate: policy }, { bag: policy, mate: policy }];
      expect(have.map((x) => sold({ ...three, ...x }, one(0)))).toEqual([true, false, false, false]);
      expect(have.map((x) => sold({ ...three, ...x }, one(1)))).toEqual([true, true, true, false]);
      // One rival with two turns left has two attacks.
      const early = { round: 19, turn: 37 };
      expect([{ bag: policy }, { bag: policy, mate: policy }].map((have) => sold({ round: 19, turn: 38, players: 4, ...have }, rich))).toEqual([false, false]);
      // It could also have bought a star by its last turn, and then stake it in a Duel. That is a third one.
      expect([{ bag: policy }, { bag: policy, mate: policy }, { bag: [ITEM.insurance, ITEM.insurance], mate: policy }].map((have) => sold({ ...early, ...have }, rich))).toEqual([true, true, false]);
    });

    it('buying one closes the offer when one was all it could use', () => {
      const { t } = look({ stock: [ITEM.insurance, ITEM.payday], cash: 40, face: 1 }, (play, [r]) => (play.ledger.cash[r] = 15));
      t.answer(`buy/${ITEM.insurance}`);
      const { choice } = t.me(t.mover);
      expect(choice?.kind === 'shop' ? choice.offers.map((o) => o.item) : []).not.toContain(ITEM.insurance);
      expect(t.play.inv.bags.flat().filter((c) => c.id === ITEM.insurance)).toHaveLength(1);
    });

    it('a Loyalty Card isn’t sold for a policy that would be no use', () => {
      const stock = [ITEM.loyaltyCard, ITEM.insurance];
      const card = (coins: number) => look({ stock, face: 5, bag: [ITEM.shield] }, (play, [r]) => (play.ledger.cash[r] = coins)).items;
      expect(card(14)).toEqual([]);
      expect(card(15)).toEqual(stock);
    });

    it('a free item follows the same rule', () => {
      const free = (change: Change, place: Place = {}) => {
        const { t } = look(place, change);
        // As on an Item space, where the walk is over.
        return t.with((play) => (play.turn.stepsLeft = 0)).play;
      };
      const policy = (change: Change, place?: Place) => worthHaving(free(change, place), ITEM.insurance);
      expect(policy(() => {})).toBe(false);
      expect(policy((play, [r]) => (play.ledger.cash[r] = 15))).toBe(true);
      expect(policy((play, [r]) => (play.stars[r] = 1))).toBe(true);
      expect(policy((play, [r]) => (play.ledger.cash[r] = 15), { mate: [ITEM.insurance] })).toBe(false);
    });

    it('says the same whatever rivals hide', () => {
      const cases: [Place, Change][] = [
        [{}, () => {}],
        [{}, (play, [r]) => (play.ledger.cash[r] = 15)],
        [{}, (play, [r]) => (play.stars[r] = 1)],
        [{ round: 19, turn: 38 }, () => {}],
        [{ players: 6, mate: [ITEM.insurance] }, (play, [r]) => (play.ledger.cash[r] = 15)],
        // The rival stands where the next star might appear.
        [{ face: 6, star: 't2', cash: 40 }, (play) => (play.race.pawns[moveAt(play.opening, 40).pawn] = 't5')],
      ];
      for (const [place, change] of cases)
        for (const size of [1, 2]) {
          const seen = (items: number[], hide: Change = () => {}) => {
            const { t, items: offers } = look({ ...place, stock: [ITEM.insurance, ITEM.payday, ITEM.rainBoots] }, (play, rivals, me) => {
              change(play, rivals, me);
              for (const r of rivals) arm(play, r, items.slice(0, size));
              hide(play, rivals, me);
            });
            return [offers, t.events, t.me(t.mover).choice];
          };
          const plain = seen([ITEM.heist, ITEM.starChallenge]);
          for (const other of [[ITEM.payday, ITEM.payday], [ITEM.starChallenge, ITEM.counterfeit], [ITEM.stride, ITEM.shield]]) expect(seen(other)).toEqual(plain);
          expect(seen([ITEM.heist, ITEM.starChallenge], (play, [r]) => void play.inv.traps.push({ lever: 'platform', team: r }))).toEqual(plain);
          expect(seen([ITEM.heist, ITEM.starChallenge], (play, [r]) => void play.inv.compass.push(r))).toEqual(plain);
          for (const next of ['t3', 'bendW'] as const) expect(seen([ITEM.heist, ITEM.starChallenge], (play) => (play.race.star.next = next))).toEqual(plain);
        }
    });

    it('agrees with what the real match lets the last rival do, whatever it might hold', () => {
      let x = 5;
      const random = (n: number) => ((x = (x * 1103515245 + 12345) & 0x7fffffff) >> 8) % n;
      const answers = new Set<boolean>();
      const kinds = [ITEM.heist, ITEM.starChallenge, ITEM.counterfeit];
      const hands = [[[]], kinds.map((a) => [a]), kinds.flatMap((a) => kinds.map((b) => [a, b]))];
      /** Whether some way of playing on lets the rival aim at one of our stars. */
      const threatened = (t: Table, me: number, done: Set<string>): boolean => {
        t.show();
        const { phase, turn, choice } = t.pub;
        if (!turn || phase === 'scheduledGame') return false;
        const { encounter, stars } = t.play;
        if (encounter) return encounter.next === 'end' ? false : t.play.contests.at(-1)!.type === 'duel' && Math.min(...stars) > 0;
        if (turn.team !== me && t.me(t.mover).usable.some((u) => u.targets.includes(`star/${me}`))) return true;
        const key = JSON.stringify([t.pub.board, t.pub.teams, turn.turnId, turn.stepsLeft, choice, t.play.inv.bags]);
        if (done.has(key)) return false;
        done.add(key);
        // Its last walk can still end in a Duel for the star, with any roll.
        if (turn.team !== me && phase === 'awaitRoll')
          return [1, 2, 3, 4, 5, 6].some((face) => {
            const next = t.with((_, s) => void (s.streams.dice = { value: valueFor(face, 6), draws: 0 }));
            next.roll();
            const fought = next.play.contests.at(-1);
            return (fought?.turn === turn.turnId && fought.type === 'duel' && Math.min(...next.play.stars) > 0) || threatened(next, me, done);
          });
        if (!choice) {
          const next = copy(t);
          next.step();
          return threatened(next, me, done);
        }
        return t.me(choice.playerId).choice!.options.some((option) => {
          // A Counterfeit Coin that isn't noticed.
          const next = draws(t, 'powers', 0.5, 1);
          next.answer(option);
          return threatened(next, me, done);
        });
      };
      for (let i = 0; i < 80; i++) {
        const [size, coins, theirs, ours] = [random(3), random(18), Number(random(4) === 0), Number(random(3) > 0)];
        const [face, cash, spot] = [1 + random(6), 14 + random(30), random(4)];
        const { t, items } = look({ face, cash, star: 't2' }, (play, [r], me) => {
          const { pawn } = moveAt(play.opening, 40);
          Object.assign(play.stars, { [me]: ours, [r]: theirs });
          play.ledger.cash[r] = coins;
          arm(play, r, []);
          play.inv.bags[pawn] = hands[size][0].map((id) => ({ uid: ++play.inv.made, id, since: 1 }));
          // Waiting on the star, on the next one, somewhere else, or on the star without waiting.
          play.race.pawns[pawn] = (['t2', 't5', 'p31', 't2'] as const)[spot];
          play.race.star.waiting = spot === 0 ? [pawn] : [];
          play.race.star.revealed = true;
        });
        const me = t.pub.turn!.team;
        const useful = hands[size].some((hand) => {
          const bought = t.with((play) => {
            const { pawn } = moveAt(play.opening, 40);
            play.inv.bags[pawn] = hand.map((id) => ({ uid: ++play.inv.made, id, since: 1 }));
            play.inv.bags[t.pub.turn!.pawn].push({ uid: ++play.inv.made, id: ITEM.insurance, since: 1 });
            play.ledger.cash[me] -= ITEMS[ITEM.insurance].price;
          });
          return threatened(bought, me, new Set());
        });
        // A star that is only bought on the way has to be there when the rival attacks, so both are needed.
        expect(items.includes(ITEM.insurance), JSON.stringify({ size, coins, theirs, ours, face, cash, spot })).toBe(useful);
        answers.add(useful);
      }
      expect(answers.size).toBe(2);
    }, 60_000);
  });

  describe('a Shield needs something left to block that the team’s other Shields can’t', () => {
    type Change = (play: Table['play'], rivals: number[]) => void;
    const arm = (play: Table['play'], team: number, items: number[]) => void (play.inv.bags[2 * team] = items.map((id) => ({ uid: ++play.inv.made, id, since: 1 })));
    const shields = (n: number) => Array<number>(n).fill(ITEM.shield);
    /**
     * The reported case: the first of two teams in the last round, beside the South shop. Its rival holds one item,
     * and no lever is near. `mine` and `mates` are the Shields that the moving pawn and its partner hold.
     */
    const look = ([mine, mates]: [number, number], place: Place & { stock?: number[] } = {}, change: Change = () => {}) => {
      const { stock = [ITEM.shield], ...rest } = place;
      return visit(stock, { last: false, shop: 'southShop', face: 2, bag: shields(mine), mate: shields(mates), ...rest }, (play) => {
        const rivals = play.opening.order.filter((x) => x !== currentMove(play).team);
        for (const rival of rivals) arm(play, rival, [ITEM.gust]);
        change(play, rivals);
      });
    };
    const sold = (have: [number, number], place?: Parameters<typeof look>[1], change?: Change) => look(have, place, change).items.includes(ITEM.shield);
    const disarmed: Change = (play, rivals) => rivals.forEach((r) => arm(play, r, []));
    const LEVER: Place = { face: 5 };

    it('the reported case: both pawns protected, one attack left and no lever to pull', () => {
      const { t, items } = look([1, 1], { stock: [ITEM.shield, ITEM.payday] });
      expect(t.pub).toMatchObject({ round: 20, turn: { turnId: 39 } });
      expect(items).toEqual([ITEM.payday]);
      t.show();
      expect(t.try(t.mover, { type: 'answer', choiceId: t.me(t.mover).choice!.id, option: `buy/${ITEM.shield}` })).toEqual(no('invalid_option'));
      expect(t.pub.teams[t.pub.turn!.team].coins).toBe(30);
    });

    it.each<[string, [number, number], Place, Change | undefined, boolean]>([
      ['no Shield yet', [0, 0], {}, undefined, true],
      ['one on the moving pawn, so its partner is open', [1, 0], {}, undefined, true],
      ['one on the partner, so the moving pawn is open', [0, 1], {}, undefined, true],
      // It can pass one over just as well as a new one.
      ['two on the moving pawn', [2, 0], {}, undefined, false],
      // Only the partner's controller can pass one back, and may not.
      ['two on the partner', [0, 2], {}, undefined, true],
      ['a rival with nothing to use', [0, 0], {}, disarmed, false],
      ['no rival turns left', [0, 0], { last: true }, undefined, false],
      ['a lever ahead and nobody left to attack', [0, 0], { ...LEVER, last: true }, undefined, true],
      ['a lever ahead that the moving pawn’s Shield covers', [1, 0], { ...LEVER, last: true }, undefined, false],
      ['a lever ahead that the partner’s Shield covers', [0, 1], { ...LEVER, last: true }, undefined, false],
      ['a lever ahead as well as an attack', [1, 1], LEVER, undefined, true],
      ['a third Shield for that lever', [2, 1], LEVER, undefined, false],
      ['a third Shield for that lever, with the partner', [1, 2], LEVER, undefined, false],
      ['that lever locked', [1, 1], { ...LEVER, board: { locked: ['platform'] } }, undefined, false],
      ['that lever ahead, and one coin left for a trap to take', [1, 1], { ...LEVER, cash: 6 }, undefined, true],
      ['that lever ahead, and no coins left', [1, 1], { ...LEVER, cash: 5 }, undefined, false],
    ])('with %s', (_, have, place, change, offered) => {
      expect(sold(have, place, change)).toBe(offered);
    });

    it('two attacks can need two Shields on each pawn', () => {
      quiet.on = true;
      const three = { players: 6 };
      const all: [number, number][] = [[1, 1], [2, 1], [1, 2], [2, 2], [1, 3], [3, 1]];
      expect(all.map((have) => sold(have, three))).toEqual([true, true, true, false, true, false]);
      // Only one of the two rivals has something to use.
      for (const i of [0, 1]) expect(all.map((have) => sold(have, three, (play, rivals) => arm(play, rivals[i], [])))).toEqual([false, false, false, false, false, false]);
    });

    it('a later turn of its own adds the two levers and a chance to pass Shields over', () => {
      // The last team of round 19: one attack, then its own last turn.
      const late: Place = { round: 19, turn: 38 };
      expect(([[1, 1], [2, 1], [1, 2]] as [number, number][]).map((have) => sold(have, late))).toEqual([true, false, false]);
      expect(([[0, 1], [1, 0], [1, 1], [0, 2]] as [number, number][]).map((have) => sold(have, late, disarmed))).toEqual([true, true, false, false]);
      // The first team: one attack before its last turn and one after it. An empty-handed rival only has the second.
      const early: Place = { round: 19, turn: 37 };
      expect(([[2, 2], [2, 3], [1, 3]] as [number, number][]).map((have) => sold(have, early))).toEqual([true, false, true]);
      expect(([[2, 1], [2, 2], [1, 3]] as [number, number][]).map((have) => sold(have, early, disarmed))).toEqual([true, false, false]);
      // Early in the match only full bags are enough.
      expect(sold([2, 3], { round: 10, turn: 19 })).toBe(true);
      expect(sold([3, 3], { round: 10, turn: 19 })).toBe(false);
    });

    it('buying one closes the offer when one was all it could use, and a Loyalty Card isn’t sold for it', () => {
      const { t } = look([1, 0], { stock: [ITEM.shield, ITEM.payday] });
      t.answer(`buy/${ITEM.shield}`);
      const { choice } = t.me(t.mover);
      expect(choice?.kind === 'shop' ? choice.offers.map((o) => o.item) : []).toEqual([ITEM.payday]);
      expect(look([1, 1], { stock: [ITEM.loyaltyCard, ITEM.shield] }).items).toEqual([]);
      expect(look([1, 0], { stock: [ITEM.loyaltyCard, ITEM.shield] }).items).toEqual([ITEM.loyaltyCard, ITEM.shield]);
    });

    it('a free item follows the same rule', () => {
      const land = (have: [number, number], rounds = 20) => {
        const base = setUp({ at: into('p35'), face: 1, star: 't7', round: rounds }).with((play) => {
          const { team, pawn } = currentMove(play);
          play.inv.bags = play.inv.bags.map(() => []);
          play.stars.fill(0);
          arm(play, play.opening.order.find((x) => x !== team)!, [ITEM.gust]);
          for (const [p, n] of [[pawn, have[0]], [pawn ^ 1, have[1]]]) play.inv.bags[p] = shields(n).map((id) => ({ uid: ++play.inv.made, id, since: 1 }));
        });
        base.roll();
        if (base.pub.choice?.kind === 'route') base.answer('p35');
        const { choice } = base.me(base.mover);
        return choice?.kind === 'item' ? choice.items : [];
      };
      expect(([[0, 0], [1, 0], [0, 1], [1, 1], [2, 0]] as [number, number][]).map((have) => land(have))).toEqual([[ITEM.shield], [ITEM.shield], [ITEM.shield], [], []]);
    });

    it('says the same whatever rivals hide', () => {
      const places: Place[] = [{}, LEVER, { ...LEVER, last: true }, { players: 6 }, { round: 19, turn: 38 }];
      for (const place of places)
        for (const have of [[0, 0], [1, 0], [1, 1], [2, 1]] as [number, number][])
          for (const size of [0, 1, 2]) {
            const seen = (items: number[], hide: Change = () => {}) => {
              const { t, items: offers } = look(have, { ...place, stock: [ITEM.shield, ITEM.payday, ITEM.rainBoots] }, (play, rivals) => {
                for (const r of rivals) arm(play, r, items.slice(0, size));
                hide(play, rivals);
              });
              return [offers, t.events, t.me(t.mover).choice];
            };
            const plain = seen([ITEM.gust, ITEM.heist]);
            for (const other of [[ITEM.payday, ITEM.payday], [ITEM.sabotage, ITEM.bagSnatch], [ITEM.stride, ITEM.shield]]) expect(seen(other)).toEqual(plain);
            for (const lever of ['platform', 'bridge'] as const) expect(seen([ITEM.gust, ITEM.heist], (play, [r]) => void play.inv.traps.push({ lever, team: r }))).toEqual(plain);
            expect(seen([ITEM.gust, ITEM.heist], (play) => (play.race.star.next = 't3'))).toEqual(plain);
          }
    });

    it('agrees with what the real match lets rivals attack and the team block, whoever holds the Shields', () => {
      /**
       * For each way rivals and levers could attack in the rest of the match, the fewest attacks that get through. The
       * team first settles how many Shields to pass over, and whose Shield a trap uses, since it can't know what comes.
       */
      const losses = (t: Table, me: number, sends: number, first: number, out: Map<string, number> = new Map(), path = '', lost = 0): Map<string, number> => {
        t.show();
        const { phase, turn, choice } = t.pub;
        if (phase === 'scheduledGame') return out.set(path, Math.min(lost, out.get(path) ?? Infinity));
        const on = (act: (next: Table) => void, sent = sends, name = '', more = 0) => {
          const next = copy(t);
          act(next);
          losses(next, me, sent, first, out, path + name, lost + more);
        };
        if (choice?.kind === 'defend') {
          let shielded = false;
          for (const pawn of [first, first ^ 1]) {
            if (shielded && choice.threat.item === ITEM.sabotage) break;
            const copyOf = t.play.inv.bags[pawn].find((c) => c.id === ITEM.shield);
            const option = `block/${copyOf?.uid}`;
            if (!copyOf || !t.me(t.owner(pawn)).choice?.options.includes(option)) continue;
            shielded = true;
            on((next) => expect(next.say(next.owner(pawn), option)).toEqual(ok));
          }
          if (!shielded) on((next) => next.m.tick(next.pub.endsAt!), sends, '', 1);
        } else if (turn!.team === me) {
          if (choice?.kind === 'lever') {
            on((next) => next.answer('pass'));
            on((next) => next.answer(t.me(t.mover).choice!.options.find((o) => o !== 'pass')!), sends, 'trap ');
          } else if (choice) on((next) => next.answer(choice.kind === 'shop' ? 'leave' : t.me(t.mover).choice!.options[0]));
          else if (sends && t.bag(turn!.pawn).includes(ITEM.shield) && t.bag(turn!.pawn ^ 1).length < ITEM_RULES.bagSize) on((next) => expect(next.send(turn!.pawn, ITEM.shield)).toEqual(ok), sends - 1);
          else on((next) => next.step());
        } else if (phase === 'awaitRoll' && !t.play.turn.used && t.bag(turn!.pawn).length) {
          const [a, b] = t.pub.teams[me].pawns.map((p) => p.id);
          for (const [id, target] of [[ITEM.gust, `pawn/${a}`], [ITEM.gust, `pawn/${b}`], [ITEM.heist, `coins/${me}`]] as const) on((next) => expect(next.use(id, target)).toEqual(ok), sends, `${target} `);
        } else {
          // What rivals do on their walks doesn't matter here, so their turns end at once.
          const next = t.with((play, s) => {
            play.choice = null;
            Object.assign(play.turn, { roll: 1, stepsLeft: 0, walking: true, todo: [] });
            s.phase = 'handoff';
          });
          next.step();
          losses(next, me, sends, first, out, path, lost);
        }
        return out;
      };
      const answers = { true: 0, false: 0 };
      for (const [mine, mates] of [[0, 0], [1, 0], [0, 1], [1, 1], [2, 0], [0, 2], [2, 1], [1, 2]] as [number, number][])
        for (const attacks of [0, 1, 2])
          for (const lever of [false, true]) {
            const { t, items } = look([mine, mates], { players: attacks > 1 ? 6 : 4, ...(lever ? LEVER : {}), stock: [ITEM.shield, ITEM.payday] }, (play, rivals) => {
              // Both weapons, in either pawn's bag, for the rivals that may attack.
              rivals.forEach((r) => (play.inv.bags[2 * r] = play.inv.bags[2 * r + 1] = []));
              for (const r of rivals.slice(0, attacks)) for (const p of [2 * r, 2 * r + 1]) play.inv.bags[p] = [ITEM.gust, ITEM.heist].map((id) => ({ uid: ++play.inv.made, id, since: 1 }));
              play.inv.traps = [{ lever: 'platform', team: rivals[0] }];
            });
            const { team: me, pawn } = t.pub.turn!;
            const futures = (extra: number) => {
              const start = t.with((play) => {
                for (let i = 0; i < extra; i++) play.inv.bags[pawn].push({ uid: ++play.inv.made, id: ITEM.shield, since: 1 });
                play.ledger.cash[me] -= ITEMS[ITEM.shield].price;
              });
              return Array.from({ length: 2 * (mine + extra + 1) }, (_, i) => losses(start, me, i >> 1, pawn ^ (i & 1)));
            };
            const without = futures(0);
            // Useful if some way of passing Shields over then blocks something that no single way without the new one does.
            const useful = futures(1).some((x) => !without.some((y) => [...x].every(([path, lost]) => y.get(path)! <= lost)));
            expect(items.includes(ITEM.shield), JSON.stringify({ mine, mates, attacks, lever })).toBe(useful);
            answers[`${useful}`]++;
          }
      expect(Math.min(answers.true, answers.false)).toBeGreaterThan(9);
    }, 120_000);
  });

  it('a Loyalty Card follows the same coins and the same road', () => {
    // 3 for the card, then 6 for the coin: 3 must be left for the star.
    const card = (cash: number) => secondCase({ cash, stock: [ITEM.loyaltyCard, ITEM.counterfeit] }).items.includes(ITEM.loyaltyCard);
    expect([11, 12].map(card)).toEqual([false, true]);
    // Red ends this walk, so the coins that Rain Boots would save have to be left over.
    const boots = (cash: number) => visit([ITEM.loyaltyCard, ITEM.rainBoots], { face: 1, cash }).items;
    expect([3, 4, 5].map(boots)).toEqual([[], [ITEM.loyaltyCard], [ITEM.loyaltyCard, ITEM.rainBoots]]);
  });

  it('protection for coins needs coins left to protect', () => {
    expect([4, 5].map((cash) => visit([ITEM.rainBoots], { face: 1, cash }).items)).toEqual([[], [ITEM.rainBoots]]);
    // A trap on the lever ahead takes nothing from a team without coins.
    expect([5, 6].map((cash) => visit([ITEM.shield], { shop: 'southShop', face: 5, cash }).items)).toEqual([[], [ITEM.shield]]);
  });

  it('a second copy needs a second chance to be used', () => {
    const second = (id: number, place: Place) => visit([id], { ...place, bag: [id] }).items;
    // One landing uses one Payday, or one pair of Rain Boots.
    expect(second(ITEM.payday, { face: 2 })).toEqual([]);
    expect(second(ITEM.rainBoots, { face: 1 })).toEqual([]);
    // One lever on the way, and one star at the last step.
    expect(second(ITEM.shield, { shop: 'southShop', face: 5 })).toEqual([]);
    expect(second(ITEM.counterfeit, { face: 4, star: 't0' })).toEqual([]);
    // With turns left, any of them could still be used.
    for (const id of [ITEM.payday, ITEM.rainBoots, ITEM.shield, ITEM.counterfeit]) expect(second(id, { face: 2, round: 10, last: false })).toEqual([id]);
  });

  it('offers exactly what playing every road, lever and purchase to the end finds a use for', () => {
    let x = 11;
    const random = (n: number) => ((x = (x * 1103515245 + 12345) & 0x7fffffff) >> 8) % n;
    const stock = [ITEM.counterfeit, ITEM.payday, ITEM.loyaltyCard, ITEM.rainBoots, ITEM.insurance];
    const seen: Record<number, Set<boolean>> = {};
    /** Whether some way of playing on from here uses the item that was just bought, asking the real match each time. */
    const used = (t: Table, id: number, done: Set<string>): boolean => {
      t.show();
      const { team } = t.pub.turn!;
      const mine = t.events.slice(t.events.map((e) => e.type === 'buy' && e.item === id).lastIndexOf(true));
      if (id === ITEM.insurance ? t.pub.teams[team].stars > 0 : mine.some((e) => e.type === 'land' && e.item === id && (id === ITEM.payday || t.pub.teams[team].coins > 0))) return true;
      // Lucky can bring one more roll (Stage 5E), of any number.
      if (t.pub.turn!.again) {
        return [1, 2, 3, 4, 5, 6].some((steps) => {
          const next = t.with((_, s) => void (s.streams.extraRoll = { value: valueFor(steps, 6), draws: 0 }));
          next.roll();
          return used(next, id, done);
        });
      }
      // The walk is over once a Duel or a Solo challenge begins.
      if (!t.pub.choice || t.play.encounter) return false;
      const options = t.me(t.mover).choice!.options;
      if (id === ITEM.counterfeit && options.includes('half')) return true;
      const { board } = t.pub;
      const key = JSON.stringify([board, t.pub.teams[team], t.pub.turn!.stepsLeft, t.pub.choice.kind, options, t.play.inv.bags, t.play.turn.again]);
      if (done.has(key)) return false;
      done.add(key);
      return options.some((option) => {
        // Of everything the Lucky wheel can bring, only another roll could make a use for these.
        const next = spinning(t, 'roll');
        next.answer(option);
        return used(next, id, done);
      });
    };
    for (let i = 0; i < 150; i++) {
      const shop = (['westShop', 'southShop'] as const)[random(2)];
      const star = shop === 'westShop' ? (['t0', 't0', 't3', 't7'] as const)[random(4)] : 't2';
      const [face, cash, price] = [1 + random(6), 3 + random(38), 15 + 2 * random(18)];
      const bag: number[] = [[], [], [ITEM.payday], [ITEM.loyaltyCard]][random(4)];
      const goods = stock.filter(() => random(3) > 0);
      const { t, items } = visit(goods, { shop, star, face, cash, bag, last: false }, (play) => {
        play.price = price;
        play.ledger.cash[play.opening.order[1]] = 15;
        play.inv.bags[2 * play.opening.order[1]].push({ uid: ++play.inv.made, id: ITEM.heist, since: 1 });
      });
      for (const id of goods.filter((g) => g !== ITEM.loyaltyCard && !bag.includes(g))) {
        // Try the purchase whatever the shop says, by adding it by hand at the price it would have.
        const cost = Math.max(0, ITEMS[id].price - (bag.includes(ITEM.loyaltyCard) ? ITEM_RULES.couponCoins : 0));
        if (cost > cash || t.pub.choice?.kind !== 'shop') continue;
        const bought = t.with((play) => {
          const { pawn, team } = t.pub.turn!;
          play.inv.bags[pawn] = [...play.inv.bags[pawn].filter((c) => c.id !== ITEM.loyaltyCard), { uid: ++play.inv.made, id, since: 1 }];
          play.ledger.cash[team] -= cost;
          play.inv.shelves[shop].find((y) => y.id === id)!.left!--;
          play.turn.events.push({ type: 'buy', item: id, price: cost });
        });
        const label = JSON.stringify({ shop, star, face, cash, price, bag, goods, item: ITEMS[id].name });
        const useful = used(bought, id, new Set());
        expect(items.includes(id), label).toBe(useful);
        (seen[id] ??= new Set()).add(useful);
      }
    }
    // Both answers came up for each of them.
    for (const id of [ITEM.counterfeit, ITEM.payday, ITEM.rainBoots, ITEM.insurance]) expect([ITEMS[id].name, seen[id]?.size]).toEqual([ITEMS[id].name, 2]);
  }, 60_000);

  it('says the same whatever is hidden: traps, the next star, rivals’ items and their Star Compass', () => {
    const stock = [ITEM.counterfeit, ITEM.payday, ITEM.shield, ITEM.insurance, ITEM.rainBoots, ITEM.loyaltyCard];
    for (const last of [true, false])
      for (const cash of [6, 10, 13, 17, 25, 60])
        for (const bag of [[], [ITEM.payday], [ITEM.counterfeit]]) {
          const look = (change: (play: Table['play'], rival: number) => void) => {
            const { t, items } = visit(stock, { last, shop: 'southShop', face: 6, star: 't2', cash, bag }, (play) => {
              play.price = 17;
              const rival = play.opening.order[last ? 0 : 1];
              play.inv.bags[2 * rival] = [{ uid: ++play.inv.made, id: ITEM.gust, since: 1 }];
              change(play, rival);
            });
            return [items, t.events.filter((e) => e.type === 'shop'), t.me(t.mover).choice];
          };
          const plain = look(() => {});
          expect(look((play, rival) => void play.inv.traps.push({ lever: 'platform', team: rival }, { lever: 'bridge', team: rival }))).toEqual(plain);
          for (const next of ['t0', 't3', 'bendW'] as const) expect(look((play) => (play.race.star.next = next))).toEqual(plain);
          for (const id of [ITEM.heist, ITEM.sabotage, ITEM.payday]) expect(look((play, rival) => (play.inv.bags[2 * rival][0].id = id))).toEqual(plain);
          expect(look((play, rival) => void play.inv.compass.push(rival))).toEqual(plain);
        }
  });

  it('protection counts the rival turns that are left, and only what everyone can see', () => {
    // The first team of the last round: the other one still moves once.
    const armed = (items: number[]) => (play: Table['play']) => {
      const rival = play.opening.order[1];
      play.inv.bags[2 * rival] = items.map((id) => ({ uid: ++play.inv.made, id, since: 1 }));
    };
    const place = { last: false, face: 2 };
    expect(visit([ITEM.shield], place, armed([ITEM.gust])).items).toEqual([ITEM.shield]);
    // Which items they carry is secret, so the shop may not give it away.
    expect(visit([ITEM.shield], place, armed([ITEM.payday])).items).toEqual([ITEM.shield]);
    // Whatever an empty-handed team buys on its last turn can't be used any more.
    expect(visit([ITEM.shield], place, armed([])).items).toEqual([]);
    expect(visit([ITEM.insurance], place, armed([ITEM.heist])).items).toEqual([]);
    expect(visit([ITEM.insurance], place, (play) => (armed([ITEM.heist])(play), play.stars.fill(1))).items).toEqual([ITEM.insurance]);
    // A star could still be bought on this very walk.
    expect(visit([ITEM.insurance], { ...place, face: 6, star: 't0' }, armed([ITEM.heist])).items).toEqual([ITEM.insurance]);
    expect(visit([ITEM.insurance], { ...place, face: 6, star: 't0', cash: 20 }, armed([ITEM.heist])).items).toEqual([]);
  });

  it('a Time Capsule must still be able to open', () => {
    expect(visit([ITEM.timeCapsule], { round: 15, last: false }).items).toEqual([ITEM.timeCapsule]);
    expect(visit([ITEM.timeCapsule], { round: 16, last: false }).items).toEqual([]);
  });

  it.each([['solo', { players: 3, team: 1 }], ['pair', { players: 4 }], ['trio', { players: 7, trio: true, team: 3 }]] as const)('an active item bought one round before the end can go to the other pawn and be used (%s)', (_, roster) => {
    const { t, items } = visit([ITEM.stride, ITEM.relayBaton], { round: 19, last: false, face: 2, ...roster });
    // A Relay Baton would need two more turns.
    expect(items).toEqual([ITEM.stride]);
    const { pawn, team } = t.pub.turn!;
    t.answer(`buy/${ITEM.stride}`);
    while (t.pub.turn?.team !== team || t.pub.turn.pawn === pawn || t.pub.phase !== 'awaitRoll') t.step();
    t.show();
    const by = t.owner(pawn);
    expect(t.try(by, sendOf(t, pawn, ITEM.stride, by))).toEqual(ok);
    expect(t.use(ITEM.stride)).toEqual(ok);
    // In the last round the same shop has no use for it, whoever is on the team.
    expect(visit([ITEM.stride], { last: false, face: 2, ...roster }).items).toEqual([]);
  });

  it('interference needs a rival turn after the team’s next one', () => {
    const late = [ITEM.deadWeight, ITEM.tripwire, ITEM.detour, ITEM.sabotage];
    // The first team of round 19 moves again before the last team does.
    expect(visit(late, { round: 19, last: false, face: 2 }).items).toEqual(late);
    // The last team of round 19 moves last of all.
    const { t } = visit([], { round: 19, last: false, face: 2 });
    const { pawn } = t.pub.turn!;
    while (t.pub.round === 19 && t.pub.turn!.pawn === pawn) t.step();
    t.show();
    const last = t.with((play) => {
      const now = t.pub.turn!.pawn;
      play.race.pawns[now] = 'p21';
      play.inv.shelves.westShop = late.map((id) => ({ id, left: 2 }));
    });
    last.roll();
    expect(last.pub.choice?.kind).not.toBe('shop');
  });

  it('a free item is one that can still be used, or there is nothing to pick', () => {
    const land = (place: Place, change: (play: Table['play']) => void = () => {}) => {
      const t = setUp({ at: into('p35'), face: 1, star: 't7', round: 20, last: true, ...place }).with((play) => {
        play.inv.bags = play.inv.bags.map(() => []);
        play.stars.fill(0);
        change(play);
      });
      t.roll();
      if (t.pub.choice?.kind === 'route') t.answer('p35');
      const choice = t.me(t.mover).choice;
      return { t, items: choice?.kind === 'item' ? choice.items : [] };
    };
    const none = land({});
    expect(none.items).toEqual([]);
    expect(none.t.pub.phase).toBe('handoff');
    const rival = (play: Table['play']) => void play.inv.bags[2 * play.opening.order[1]].push({ uid: ++play.inv.made, id: ITEM.gust, since: 1 });
    expect(land({ last: false }, rival).items).toEqual([ITEM.shield]);
    expect(land({ last: false }, (play) => (rival(play), play.stars.fill(1))).items.sort((a, b) => a - b)).toEqual([ITEM.shield, ITEM.insurance]);
    expect(land({ last: false }).items).toEqual([]);
    expect(land({ last: false, round: 19 }).items).toHaveLength(3);
  });
});

// ---------- finding 3 ----------

describe('3 · items after the roll', () => {
  /** The other pawn holds a Second Chance and this bag is full of things that work by themselves. */
  const full = (place: Partial<Parameters<typeof setUp>[0]> = {}, mate: number[] = [ITEM.secondChance]) => {
    const base = setUp({ at: START, face: 3, star: 't7', ...place });
    const { pawn } = base.pub.turn!;
    const t = base.carrying({ [pawn]: FULL, [pawn ^ 1]: mate });
    return { t, pawn, mate: pawn ^ 1, other: t.owner(pawn ^ 1) };
  };

  it.each([['pair', {}], ['solo', { players: 3, team: 1 }], ['trio', { players: 7, trio: true, team: 3 }]] as const)('A: a full bag can still make room for the teammate’s Second Chance (%s)', (name, roster) => {
    const { t, pawn, mate, other } = full(roster);
    expect(other === t.mover).toBe(name === 'solo');
    const streams = t.m.checkpoint().streams;
    t.roll();
    expect(t.pub).toMatchObject({ phase: 'choice', choice: { kind: 'walk' } });
    // Looking for something to use draws nothing: only the die itself has been rolled.
    expect({ ...t.m.checkpoint().streams, dice: null }).toEqual({ ...streams, dice: null });

    const walked = copy(t);
    walked.answer('walk');
    expect(walked.bag(pawn)).toEqual(FULL);

    t.show();
    expect(t.try(other, sendOf(t, mate, ITEM.secondChance))).toEqual(ok);
    const declined = copy(t);
    expect(declined.say(declined.mover, 'decline')).toEqual(ok);
    expect(declined.bag(pawn)).toEqual(FULL);
    expect(declined.pub.choice?.kind).toBe('walk');
    declined.answer('walk');

    // Interrupted by a restart, and then accepted.
    const back = t.restarted();
    expect(back.me(back.mover).choice).toMatchObject({ kind: 'transfer', item: ITEM.secondChance });
    const [out] = back.play.inv.bags[pawn];
    expect(back.say(back.mover, `swap/${out.uid}`)).toEqual(ok);
    expect(back.bag(pawn)).toEqual([ITEM.payday, ITEM.rainBoots, ITEM.secondChance]);
    expect(back.use(ITEM.secondChance)).toEqual(ok);
    expect(back.pub.choice?.kind).not.toBe('walk');
  });

  it('A: works with both bags full, and never stops for nothing', () => {
    const both = full({}, [ITEM.shield, ITEM.secondChance, ITEM.payday]);
    both.t.roll();
    expect(both.t.pub.choice?.kind).toBe('walk');
    for (const mate of [[], [ITEM.shield], FULL, [ITEM.brakes]]) {
      const { t } = full({ face: 1 }, mate);
      t.roll();
      expect(t.pub.choice?.kind, String(mate)).not.toBe('walk');
    }
    // One active item a turn, wherever it was.
    const { t, pawn } = full();
    const used = t.carrying({ [pawn]: [ITEM.starCompass, ITEM.shield, ITEM.payday] });
    expect(used.use(ITEM.starCompass)).toEqual(ok);
    used.roll();
    expect(used.pub.choice?.kind).not.toBe('walk');
  });

  it('A: the window stays shut in a shop', () => {
    const t = atShop([[ITEM.stride, null]], { bag: FULL, mate: [ITEM.secondChance], cash: 30 });
    const { pawn, turnId } = t.pub.turn!;
    expect(t.pub.choice?.kind).toBe('shop');
    t.show();
    expect(t.try(t.owner(pawn ^ 1), sendOf(t, pawn ^ 1, ITEM.secondChance))).toEqual(ok);
    const [out] = t.play.inv.bags[pawn];
    expect(t.say(t.mover, `swap/${out.uid}`)).toEqual(ok);
    const { uid } = t.play.inv.bags[pawn].find((c) => c.id === ITEM.secondChance)!;
    expect(t.try(t.mover, { type: 'useItem', turnId, uid, target: '' })).toEqual(no('not_now'));
    expect(t.me(t.mover).usable).toEqual([]);
  });

  /** A roll with this standing effect on the pawn. */
  const rolled = (items: number[], face: number, bonus: number, tripped = false) => {
    const t = holding(items, { face });
    const { pawn } = t.pub.turn!;
    return t.with(({ inv }) => {
      inv.bonus[pawn] = bonus;
      inv.tripped[pawn] = tripped;
    });
  };

  it.each([[1, -2], [1, 4], [6, 0], [3, -4], [2, -1]])('B: Double Dice is offered for a die of %i with %i on it', (face, bonus) => {
    const t = rolled([ITEM.doubleDice], face, bonus);
    t.roll();
    expect(t.pub.choice?.kind).toBe('walk');
    const { streams } = t.m.checkpoint();
    t.show();
    expect(t.me(t.mover).usable).toHaveLength(1);
    expect(t.m.checkpoint().streams).toEqual(streams);
    expect(t.use(ITEM.doubleDice)).toEqual(ok);
    const { total, face: shown, bonus: added } = t.events.filter((e) => e.type === 'roll').at(-1)!;
    expect(total).toBe(Math.max(1, shown + added));
  });

  it('B: nothing is offered when no outcome could change the steps', () => {
    for (const [items, face, bonus] of [[[ITEM.doubleDice], 1, -10], [[ITEM.secondChance], 1, -8], [[ITEM.brakes], 1, 0], [[ITEM.stride], 1, -6], [[ITEM.perfectSix], 2, -8]] as const) {
      const t = rolled([...items], face, bonus);
      t.roll();
      expect(t.pub.choice?.kind, `${ITEMS[items[0]].name} ${face} ${bonus}`).not.toBe('walk');
    }
    // The same goes before the roll, when it can already be known.
    const before = rolled([ITEM.stride, ITEM.secondChance, ITEM.perfectSix], 1, -8);
    expect(before.me(before.mover).usable).toEqual([]);
  });

  it('B: a Tripwire’s limit counts', () => {
    const at = (item: number, cap: number) => {
      // The Tripwire's own die is drawn from another sequence.
      const t = draws(rolled([item], 1, 0, true), 'movementEffects', (cap - 1) / 3, cap / 3);
      t.roll();
      expect(t.pub.turn!.roll).toBe(cap);
      return t.pub.choice?.kind === 'walk';
    };
    expect([1, 2, 3].map((cap) => at(ITEM.doubleDice, cap))).toEqual([true, true, false]);
    expect([1, 2, 3].map((cap) => at(ITEM.stride, cap))).toEqual([true, true, false]);
    expect([1, 2, 3].map((cap) => at(ITEM.secondChance, cap))).toEqual([true, true, true]);
    expect([1, 2, 3].map((cap) => at(ITEM.perfectSix, cap))).toEqual([true, true, false]);
  });
});

// ---------- finding 4 ----------

describe('4 · Q372 B: a teammate helps with one decision', () => {
  const allow = (t: Table) => ({ type: 'letTeammateAnswer', decisionId: t.m.decisionId });
  const tryHost = (t: Table, command: object) => t.m.hostCommand({ commandId: `x${t.m.version}/${Math.random()}`, command }, t.m.clock);
  const drop = (t: Table, id: string) => t.m.setPlayerConnected(id, false, t.m.clock);
  const back = (t: Table, id: string) => t.m.setPlayerConnected(id, true, t.m.clock);
  const answerAs = (t: Table, id: string, option: string) => t.try(id, { type: 'answer', choiceId: t.play.offer ? `${t.pub.turn!.turnId}/transfer/${t.play.offer.number}` : idOf(t.play), option });
  const PAIR = {};
  const TRIO = { players: 7, trio: true, team: 3 } as const;
  const SOLO = { players: 3, team: 1 } as const;
  const matesOf = (t: Table, id: string) => t.pub.teams.find((x) => x.members.includes(id))!.members.filter((m) => m !== id);
  const rivalsOf = (t: Table, id: string) => t.pub.players.map((p) => p.id).filter((p) => p !== id && !matesOf(t, id).includes(p));

  type Roster = Partial<Parameters<typeof setUp>[0]>;
  /** Each untimed Stage 4 decision, with an answer and what it changes. */
  const DECISIONS: Record<string, (roster: Roster) => { t: Table; option: string; done: (t: Table) => void }> = {
    'a purchase': (roster) => {
      const t = atShop([[ITEM.gust, 2]], roster);
      const { pawn } = t.pub.turn!;
      return { t, option: `buy/${ITEM.gust}`, done: (x) => expect(x.bag(pawn)).toEqual([ITEM.gust]) };
    },
    'leaving a shop': (roster) => ({ t: atShop([[ITEM.gust, 2]], roster), option: 'leave', done: (x) => expect(x.pub.choice?.kind).not.toBe('shop') }),
    'a purchase into a full bag': (roster) => {
      const t = atShop([[ITEM.gust, 2]], { ...roster, bag: FULL });
      const { pawn } = t.pub.turn!;
      return { t, option: `buy/${ITEM.gust}/${t.play.inv.bags[pawn][0].uid}`, done: (x) => expect(x.bag(pawn)).toEqual([ITEM.payday, ITEM.rainBoots, ITEM.gust]) };
    },
    'a free item': (roster) => {
      const t = setUp({ at: into('p35'), face: 1, star: 't7', ...roster });
      t.roll();
      if (t.pub.choice?.kind === 'route') t.answer('p35');
      t.show();
      const { pawn } = t.pub.turn!;
      const { choice } = t.me(t.mover);
      const [option] = choice!.options;
      return { t, option, done: (x) => expect(x.bag(pawn)).toEqual([Number(option.split('/')[1])]) };
    },
    'walking on': (roster) => {
      const t = holding([ITEM.stride], { ...roster, face: 1 });
      t.roll();
      return { t, option: 'walk', done: (x) => expect(x.pub.turn!.stepsLeft).toBe(0) };
    },
  };

  describe.each([['pair', PAIR], ['trio', TRIO]] as const)('in a %s', (_, roster) => {
    it.each(Object.keys(DECISIONS))('%s waits by default, then takes one answer from a teammate', (name) => {
      const { t, option, done } = DECISIONS[name](roster);
      t.show();
      const missing = t.pub.choice!.playerId;
      const mates = matesOf(t, missing);
      expect(tryHost(t, allow(t))).toEqual(no('player_is_back'));
      drop(t, missing);
      expect(t.pub.recovery).toEqual([{ playerId: missing, what: 'decision', helpers: mates, allowed: false }]);
      for (const id of [...mates, ...rivalsOf(t, missing)]) expect(answerAs(t, id, option)).toEqual(no('not_your_choice'));
      expect(t.m.tick(t.m.clock + 3_600_000)).toBe(false);

      expect(tryHost(t, allow(t))).toEqual(ok);
      expect(t.pub.recovery[0].allowed).toBe(true);
      // The host still can't choose, and neither can a rival.
      expect(tryHost(t, { type: 'answer', choiceId: idOf(t.play), option })).toEqual(no('unknown_command'));
      for (const id of rivalsOf(t, missing)) {
        expect(answerAs(t, id, option)).toEqual(no('not_your_choice'));
        expect(t.me(id).choice).toBeNull();
      }
      expect(t.me(mates[0])).toMatchObject({ choice: { playerId: missing }, actions: expect.arrayContaining(['answer']) });

      // Coming back takes it back, and a new absence needs a new permission.
      const old = allow(t);
      const returned = copy(t);
      back(returned, missing);
      expect(answerAs(returned, mates[0], option)).toEqual(no('not_your_choice'));
      drop(returned, missing);
      expect(answerAs(returned, mates[0], option)).toEqual(no('not_your_choice'));
      expect(tryHost(returned, old)).toEqual(no('stale'));
      expect(tryHost(returned, allow(returned))).toEqual(ok);
      back(returned, missing);
      expect(answerAs(returned, missing, option)).toEqual(ok);
      done(returned);

      // The first answer counts, and nobody else's after it.
      const choiceId = idOf(t.play);
      expect(answerAs(t, mates[0], option)).toEqual(ok);
      done(t);
      for (const id of mates) expect(t.try(id, { type: 'answer', choiceId, option })).toEqual(no('stale'));
    });
  });

  it('a solo player’s decisions wait, and so do those of a team with nobody there', () => {
    for (const make of Object.values(DECISIONS)) {
      const { t, option } = make(SOLO);
      t.show();
      const missing = t.pub.choice!.playerId;
      drop(t, missing);
      expect(t.pub.recovery).toEqual([{ playerId: missing, what: 'decision', helpers: [], allowed: false }]);
      expect(tryHost(t, allow(t))).toEqual(no('no_teammate'));
      expect(t.m.tick(t.m.clock + 3_600_000)).toBe(false);
      back(t, missing);
      expect(answerAs(t, missing, option)).toEqual(ok);
    }
    const { t } = DECISIONS['a purchase'](PAIR);
    t.show();
    for (const id of [t.mover, ...matesOf(t, t.mover)]) drop(t, id);
    expect(tryHost(t, allow(t))).toEqual(no('no_teammate'));
  });

  it('every purchase needs its own permission, and an old press can’t bring one back', () => {
    const t = atShop([[ITEM.stride, null], [ITEM.gust, 2]]);
    t.show();
    const missing = t.mover;
    const [mate] = matesOf(t, missing);
    drop(t, missing);
    const first = allow(t);
    expect(tryHost(t, first)).toEqual(ok);
    expect(answerAs(t, mate, `buy/${ITEM.stride}`)).toEqual(ok);
    expect(t.pub.choice).toMatchObject({ kind: 'shop', cover: false });
    t.show();
    for (const option of [`buy/${ITEM.gust}`, 'leave']) expect(answerAs(t, mate, option)).toEqual(no('not_your_choice'));
    expect(tryHost(t, first)).toEqual(no('stale'));
    expect(tryHost(t, allow(t))).toEqual(ok);
    expect(answerAs(t, mate, 'leave')).toEqual(ok);
  });

  it('a helper may use the missing player’s item after the roll', () => {
    const t = holding([ITEM.stride], { face: 3 });
    const missing = t.mover;
    const [mate] = matesOf(t, missing);
    const { turnId, pawn } = t.pub.turn!;
    drop(t, missing);
    t.host({ type: 'rollFor', turnId, extra: false });
    t.show();
    const use = { type: 'useItem', turnId, uid: t.play.inv.bags[pawn][0].uid, target: '' };
    expect(t.try(mate, use)).toEqual(no('not_now'));
    t.host(allow(t));
    expect(t.me(mate)).toMatchObject({ choice: { kind: 'walk' }, usable: [{ uid: use.uid }] });
    expect(t.try(mate, use)).toEqual(ok);
    expect(t.pub.turn!.roll).toBe(5);
  });

  it('for a Detour, help comes from the team that chooses', () => {
    const base = setUp({ at: 'A', face: 3 });
    const { defender, bench, rival } = sides(base);
    const t = base.with((play) => (play.inv.detours[play.opening.teams[play.opening.order[0]].pawns[0]] = { team: rival, seat: play.seats.indexOf(defender) + 1 }));
    t.roll();
    t.show();
    expect(t.pub.choice).toMatchObject({ kind: 'route', playerId: defender });
    drop(t, defender);
    expect(t.pub.recovery).toEqual([{ playerId: defender, what: 'decision', helpers: [bench], allowed: false }]);
    expect(tryHost(t, allow(t))).toEqual(ok);
    expect(answerAs(t, t.mover, 'p16')).toEqual(no('not_your_choice'));
    expect(answerAs(t, bench, 'p16')).toEqual(ok);
  });

  it('never opens a defence to anyone else', () => {
    const base = holding([ITEM.deadWeight]);
    const { first, defender, bench } = sides(base);
    base.use(ITEM.deadWeight, `pawn/${first}`);
    base.show();
    drop(base, defender);
    expect(base.pub.recovery).toEqual([]);
    expect(tryHost(base, allow(base))).toEqual(no('must_wait'));
    expect(answerAs(base, bench, 'take')).toEqual(no('not_your_choice'));
  });

  /** A Stride on its way to a full bag. */
  const passing = (roster: Roster = PAIR, at: 'roll' | 'shop' | 'handoff' = 'roll') => {
    const place = { ...roster, star: 't7', face: at === 'handoff' ? 1 : 3 } as const;
    const base = at === 'shop' ? atShop([[ITEM.gust, 2]], { ...place, bag: [ITEM.payday] }) : setUp({ at: START, ...place });
    const { pawn } = base.pub.turn!;
    if (at === 'handoff') base.roll();
    const t = base.carrying({ [pawn]: [ITEM.stride], [pawn ^ 1]: FULL });
    t.show();
    const sender = t.mover;
    const receiver = t.owner(pawn ^ 1);
    expect(t.try(sender, sendOf(t, pawn, ITEM.stride))).toEqual(ok);
    return { t, pawn, mate: pawn ^ 1, sender, receiver, swap: `swap/${t.play.inv.bags[pawn ^ 1][0].uid}` };
  };

  describe.each(['roll', 'shop', 'handoff'] as const)('a full bag, during %s', (at) => {
    it.each([['pair', PAIR], ['trio', TRIO]] as const)('its missing controller can be helped, by the sender too (%s)', (_, roster) => {
      const { t, pawn, mate, sender, receiver, swap } = passing(roster, at);
      // While the receiver is there, it is only theirs.
      expect(tryHost(t, allow(t))).toEqual(no('player_is_back'));
      expect(answerAs(t, sender, swap)).toEqual(no('not_your_choice'));
      drop(t, receiver);
      const helpers = matesOf(t, receiver);
      expect(helpers).toContain(sender);
      expect(t.pub.waitingFor).toEqual([receiver]);
      expect(t.pub.recovery).toEqual([{ playerId: receiver, what: 'team', helpers, allowed: false }]);
      expect(answerAs(t, sender, swap)).toEqual(no('not_your_choice'));
      expect(tryHost(t, allow(t))).toEqual(ok);
      for (const id of helpers) expect(t.me(id).choice).toMatchObject({ kind: 'transfer', playerId: receiver });
      expect(t.me(sender).actions).toEqual(['answer', 'withdraw']);
      for (const id of rivalsOf(t, receiver)) {
        expect(t.me(id)).toMatchObject({ choice: null, sending: null });
        expect(answerAs(t, id, swap)).toEqual(no('not_your_choice'));
      }

      const returned = copy(t);
      back(returned, receiver);
      expect(answerAs(returned, sender, swap)).toEqual(no('not_your_choice'));
      expect(answerAs(returned, receiver, 'decline')).toEqual(ok);
      expect(returned.bag(mate)).toEqual(FULL);

      const kept = copy(t);
      const { choiceId } = kept.me(sender).sending!;
      expect(kept.try(sender, { type: 'withdraw', choiceId })).toEqual(ok);
      expect(kept.bag(pawn)).toEqual([ITEM.stride]);

      const crashed = t.restarted();
      // Everyone came back, so it is the receiver's again.
      expect(answerAs(crashed, sender, swap)).toEqual(no('not_your_choice'));

      const old = `${t.pub.turn!.turnId}/transfer/${t.play.offer!.number}`;
      expect(answerAs(t, helpers.at(-1)!, swap)).toEqual(ok);
      expect(t.bag(mate)).toEqual([ITEM.payday, ITEM.rainBoots, ITEM.stride]);
      expect(t.try(sender, { type: 'answer', choiceId: old, option: swap })).toEqual(no('stale'));
      expect(t.pub.phase).toBe({ roll: 'awaitRoll', shop: 'choice', handoff: 'handoff' }[at]);
    });
  });

  it('permission survives a restart while the player stays away', () => {
    const { t, sender, receiver, swap } = passing();
    drop(t, receiver);
    const crash = (from: Table) => {
      const again = copy(from);
      again.m.apply({ kind: 'recovered', now: again.m.clock });
      again.m.setHostConnected(true, again.m.clock);
      for (const p of again.pub.players) if (p.id !== receiver) back(again, p.id);
      again.host({ type: 'resume' });
      return again;
    };
    expect(answerAs(crash(t), sender, swap)).toEqual(no('not_your_choice'));
    t.host(allow(t));
    expect(answerAs(crash(t), sender, swap)).toEqual(ok);
  });

  it('B: with a transfer to the player about to roll, nobody offers to roll for them', () => {
    // Ana is about to roll with a full bag, her teammate sends an item, and her phone drops out.
    const base = setUp({ at: START, face: 3, star: 't7' });
    const { pawn, turnId } = base.pub.turn!;
    const t = base.carrying({ [pawn]: FULL, [pawn ^ 1]: [ITEM.stride] });
    const ana = t.mover;
    const mate = t.owner(pawn ^ 1);
    expect(t.try(mate, sendOf(t, pawn ^ 1, ITEM.stride))).toEqual(ok);
    drop(t, ana);
    expect(tryHost(t, { type: 'rollFor', turnId, extra: false })).toEqual(no('item_waiting'));
    expect(t.pub.recovery).toEqual([{ playerId: ana, what: 'team', helpers: [mate], allowed: false }]);
    // Once it is settled, the roll is what is left.
    t.host(allow(t));
    expect(answerAs(t, mate, 'decline')).toEqual(ok);
    expect(t.pub.recovery).toEqual([{ playerId: ana, what: 'roll', helpers: [mate], allowed: false }]);
    expect(tryHost(t, { type: 'rollFor', turnId, extra: false })).toEqual(ok);
  });

  it('B: a missing sender leaves the answer to the receiver, and the host nothing to press', () => {
    for (const at of ['roll', 'shop'] as const) {
      const { t, sender, receiver } = passing(PAIR, at);
      drop(t, sender);
      expect(t.pub.waitingFor).toEqual([receiver]);
      expect(t.pub.recovery).toEqual([]);
      expect(tryHost(t, { type: 'rollFor', turnId: t.pub.turn!.turnId, extra: false })).toMatchObject({ ok: false });
      expect(tryHost(t, allow(t))).toEqual(no('player_is_back'));
      expect(answerAs(t, receiver, 'decline')).toEqual(ok);
      expect(t.pub.recovery).toEqual([{ playerId: sender, what: at === 'roll' ? 'roll' : 'decision', helpers: [receiver], allowed: false }]);
    }
  });

  it('C: nobody outside the team can tell what is being passed, or what is in the bags', () => {
    const view = (item: number, bag: number[]) => {
      const base = setUp({ at: START, face: 3, star: 't7' });
      const { pawn } = base.pub.turn!;
      const t = base.carrying({ [pawn]: [item], [pawn ^ 1]: bag });
      const receiver = t.owner(pawn ^ 1);
      t.try(t.mover, sendOf(t, pawn, item));
      drop(t, receiver);
      t.host(allow(t));
      return JSON.stringify([t.pub, ...rivalsOf(t, receiver).map((id) => t.me(id))]);
    };
    const one = view(ITEM.stride, FULL);
    expect(view(ITEM.gust, [ITEM.shield, ITEM.shield, ITEM.loadedDice])).toBe(one);
    expect(one).not.toMatch(/transfer|swap|full bag|sending":\{/i);
  });
});

// ---------- finding 5 ----------

describe('5 · Q373 A: a trapped lever is a secret', () => {
  /** Everything everyone except this team is sent. */
  const others = (t: Table, team: number) => JSON.stringify([t.pub, ...t.pub.players.filter((p) => p.team !== team).map((p) => t.me(p.id))]);
  const TRAPS: LeverId[][] = [[], ['platform'], ['bridge'], ['platform', 'bridge']];

  it('setting one tells the room nothing', () => {
    const views = (['platform', 'bridge'] as const).map((lever) => {
      const t = holding([ITEM.sabotage], { face: 1 });
      const { team } = sides(t);
      expect(t.use(ITEM.sabotage, `lever/${lever}`)).toEqual(ok);
      expect(t.events).toEqual([]);
      expect(t.pub.log.filter((l) => /used/.test(l))).toEqual([]);
      const [own] = t.pub.teams[team].members;
      expect(t.me(own).secrets.traps).toEqual([lever]);
      expect(t.me(own).bagLog.at(-1)).toMatch(/Sabotaged Lever/);
      return others(t, team);
    });
    expect(views[0]).toBe(views[1]);
  });

  /** The same match with these levers trapped by the rivals of the team that moves. */
  const hidden = (levers: LeverId[], bag: number[], place: Partial<Parameters<typeof setUp>[0]> = {}) => {
    const t = holding(bag, { face: 2, at: into(LEVERS.platform), ...place });
    const { rival } = sides(t);
    return { rival, t: t.with(({ inv }) => void inv.traps.push(...levers.map((lever) => ({ lever, team: rival })))) };
  };
  const looks = (t: Table, rival: number) => others(t, rival);

  it('looks the same to rivals whichever levers are trapped, through a roll, a decision and a restart', () => {
    for (const bag of [[], [ITEM.remoteLever, ITEM.shield]]) {
      const seen = TRAPS.map((levers) => {
        const { t, rival } = hidden(levers, bag);
        const views = [looks(t, rival)];
        t.roll();
        if (t.pub.choice?.kind === 'walk') t.answer('walk');
        expect(t.pub.choice?.kind).toBe('lever');
        views.push(looks(t, rival));
        const again = t.restarted();
        expect(again.play.inv.traps.map((x) => x.lever)).toEqual(levers);
        views.push(looks(again, rival));
        t.answer('pass');
        views.push(looks(t, rival));
        return { views, streams: t.m.checkpoint().streams };
      });
      for (const x of seen) expect(x).toEqual(seen[0]);
    }
  });

  it.each([['normally', 0], ['with a Remote Lever', 1]])('goes off once, pulled %s', (_, remote) => {
    const start = (cash: number, shield = false) => {
      const { t } = hidden(['platform'], [...(remote ? [ITEM.remoteLever] : []), ...(shield ? [ITEM.shield] : [])], { cash, ...(remote ? { at: START } : {}) });
      if (remote) expect(t.use(ITEM.remoteLever, 'lever/platform')).toEqual(ok);
      else {
        t.roll();
        t.answer('pull');
      }
      return t;
    };
    const team = start(15).pub.turn!.team;
    const fines = (t: Table) => t.play.ledger.entries.filter((e) => e.reason === 'sabotage').map((e) => e.amount);
    const hit = start(15).restarted();
    for (const id of hit.pub.teams[team].members) expect(hit.say(id, 'take')).toEqual(ok);
    const saved = start(15, true);
    expect(saved.say(saved.mover, `block/${saved.play.inv.bags.flat().find((c) => c.id === ITEM.shield)!.uid}`)).toEqual(ok);
    const poor = start(3);
    for (const id of poor.pub.teams[team].members) expect(poor.say(id, 'take')).toEqual(ok);
    const broke = start(0);
    expect([hit, saved, poor, broke].map(fines)).toEqual([[ITEM_RULES.sabotageCoins], [], [3], []]);
    for (const t of [hit, saved, poor, broke]) {
      expect(t.pub.board).toMatchObject({ quarter: 1, locked: ['platform'] });
      expect(t.play.inv.traps).toEqual([]);
    }
  });

  it('a team sees its own trap, and can’t set it twice', () => {
    const t = holding([ITEM.sabotage]).with((play) => play.inv.traps.push({ lever: 'platform', team: play.opening.order[0] }));
    expect(t.me(t.mover).secrets.traps).toEqual(['platform']);
    expect(t.me(t.mover).usable[0].targets).toEqual(['lever/bridge']);
  });

  it('isn’t set when no rival is left to pull it', () => {
    const t = setUp({ at: START, face: 1, star: 't7', round: 20, last: true });
    expect(t.carrying({ [t.pub.turn!.pawn]: [ITEM.sabotage] }).me(t.mover).usable).toEqual([]);
  });

  it('a rival holding a Sabotaged Lever can’t tell which lever is trapped', () => {
    const seen = TRAPS.map((levers) => {
      const { t, rival } = hidden(levers, [ITEM.sabotage]);
      return looks(t, rival);
    });
    for (const x of seen) expect(x).toBe(seen[0]);
  });
});

describe('5 · Q375 A: several teams trap the same lever', () => {
  type Trap = { lever: LeverId; team: number };
  const traps = (t: Table) => t.play.inv.traps;
  const fines = (t: Table) => t.play.ledger.entries.filter((e) => e.reason === 'sabotage').map((e) => [e.from, e.amount]);
  /** Everyone's view, by the team they are on. */
  const view = (t: Table, team: number) => JSON.stringify(t.pub.players.filter((p) => p.team === team).map((p) => t.me(p.id)));

  /** Three teams or more. The team that moves stands before the platform lever, which these teams have trapped, oldest first. */
  const queued = (by: (order: number[]) => number[], { players = 6, cash = 20, bags = [] as number[] } = {}) => {
    const base = holding(bags, { at: into(LEVERS.platform), face: 2, cash, players });
    const { order } = base.pub;
    return { order, t: base.with(({ inv }) => void inv.traps.push(...by(order).map((team): Trap => ({ lever: 'platform', team })))) };
  };
  const pull = (t: Table) => {
    t.roll();
    if (t.pub.choice?.kind === 'walk') t.answer('walk');
    expect(t.pub.choice?.kind).toBe('lever');
    t.answer('pull');
    expect(t.pub.choice).toMatchObject({ kind: 'defend', threat: { by: null } });
  };
  const suffer = (t: Table) => {
    for (const id of t.pub.teams[t.pub.turn!.team].members) expect(t.say(id, 'take')).toEqual(ok);
  };
  /** The next turn of any team, standing right before the platform lever again in a new round. */
  const nextRound = (t: Table) => {
    const { round } = t.pub;
    while (t.pub.round === round || t.pub.phase !== 'awaitRoll') t.step(t.pub.choice?.kind === 'lever' ? 'pass' : undefined);
    return t.with((play, s) => {
      play.race.pawns[t.pub.turn!.pawn] = into(LEVERS.platform);
      play.race.board = { ...play.race.board, quarter: 0 };
      play.turn.before = sceneNow(play);
      s.streams.dice = { value: valueFor(2, 6), draws: 0 };
    });
  };

  it('each team that plays its item gets its own trap, in the order they were set', () => {
    let t = holding([], { face: 1, players: 6 });
    const { order } = t.pub;
    for (const team of order) {
      t = t.carrying({ [t.pub.turn!.pawn]: [ITEM.sabotage] });
      expect(t.pub.turn!.team).toBe(team);
      expect(t.me(t.mover).usable[0].targets).toEqual(['lever/platform', 'lever/bridge']);
      expect(t.use(ITEM.sabotage, 'lever/platform')).toEqual(ok);
      expect(t.bag(t.pub.turn!.pawn)).toEqual([]);
      if (team !== order.at(-1)) while (t.pub.turn!.team === team) t.step('pass');
    }
    expect(traps(t)).toEqual(order.map((team) => ({ lever: 'platform', team })));
    for (const p of t.pub.players) expect(t.me(p.id).secrets.traps).toEqual(['platform']);
  });

  it('a team can’t trap the same lever twice, but can once its trap has gone off', () => {
    const { t, order } = queued((o) => [o[1], o[0]], { bags: [ITEM.sabotage] });
    expect(t.me(t.mover).usable[0].targets).toEqual(['lever/bridge']);
    expect(t.use(ITEM.sabotage, 'lever/platform')).toEqual(no('invalid_target'));
    expect([t.bag(t.pub.turn!.pawn), traps(t).length]).toEqual([[ITEM.sabotage], 2]);
    const after = t.with(({ inv }) => (inv.traps = inv.traps.filter((x) => x.team !== order[0])));
    expect(after.me(after.mover).usable[0].targets).toEqual(['lever/platform', 'lever/bridge']);
  });

  it('each pull sets off only the oldest, and leaving the lever sets off none', () => {
    const { t, order } = queued((o) => [o[2], o[1]]);
    const left = copy(t);
    left.roll();
    left.answer('pass');
    expect(traps(left)).toEqual(traps(t));
    pull(t);
    suffer(t);
    expect(t.pub.board).toMatchObject({ quarter: 1, locked: ['platform'] });
    expect(fines(t)).toEqual([[order[0], ITEM_RULES.sabotageCoins]]);
    expect(t.events.filter((e) => e.type === 'trap')).toHaveLength(1);
    expect(traps(t)).toEqual([{ lever: 'platform', team: order[1] }]);
    // The lever stays locked for the round, as ever. The next pull is in the next one.
    const again = nextRound(t);
    pull(again);
    suffer(again);
    expect(fines(again)).toHaveLength(2);
    expect(traps(again)).toEqual([]);
    const last = nextRound(again);
    last.roll();
    last.answer('pull');
    expect(last.pub.choice?.kind).not.toBe('defend');
    expect(fines(last)).toHaveLength(2);
  });

  it('a trap on the other lever doesn’t count, whichever is older', () => {
    const { t, order } = queued((o) => [o[1], o[2]]);
    const mixed = t.with(({ inv }) => void inv.traps.unshift({ lever: 'bridge', team: order[2] }));
    pull(mixed);
    expect(traps(mixed)).toEqual([{ lever: 'bridge', team: order[2] }, { lever: 'platform', team: order[2] }]);
  });

  it('a Shield uses up the trap that went off and no other', () => {
    const { t, order } = queued((o) => [o[1], o[2]], { bags: [ITEM.shield] });
    pull(t);
    expect(t.say(t.mover, `block/${t.play.inv.bags[t.pub.turn!.pawn][0].uid}`)).toEqual(ok);
    expect([fines(t), t.bag(t.pub.turn!.pawn), t.pub.board!.quarter]).toEqual([[], [], 1]);
    expect(traps(t)).toEqual([{ lever: 'platform', team: order[2] }]);
  });

  it('a team without coins, or one that is too late, also sets off just one', () => {
    const poor = queued((o) => [o[1], o[2]], { cash: 0 }).t;
    poor.roll();
    poor.answer('pull');
    expect([poor.pub.choice?.kind === 'defend', fines(poor), traps(poor).length]).toEqual([false, [], 1]);
    const { t } = queued((o) => [o[1], o[2]], { bags: [ITEM.shield] });
    pull(t);
    t.show();
    expect(t.m.tick(t.pub.endsAt!)).toBe(true);
    expect([fines(t).length, traps(t).length]).toEqual([1, 1]);
  });

  it('a Remote Lever sets off the oldest one too', () => {
    const { t, order } = queued((o) => [o[2], o[1]], { bags: [ITEM.remoteLever] });
    expect(t.use(ITEM.remoteLever, 'lever/platform')).toEqual(ok);
    suffer(t);
    expect(traps(t)).toEqual([{ lever: 'platform', team: order[1] }]);
  });

  it('nobody can see how many there are, whose they are or where, before or after one goes off', () => {
    const queues: ((o: number[]) => number[])[] = [(o) => [o[2]], (o) => [o[2], o[1]], (o) => [o[1], o[2]]];
    for (const bags of [[], [ITEM.sabotage], [ITEM.remoteLever, ITEM.shield]]) {
      const seen = queues.map((by) => {
        const { t, order } = queued(by, { bags });
        const views = [JSON.stringify(t.pub), view(t, order[0])];
        pull(t);
        views.push(JSON.stringify(t.pub), view(t, order[0]));
        const again = t.restarted();
        views.push(JSON.stringify(again.pub), view(again, order[0]));
        suffer(t);
        views.push(JSON.stringify(t.pub), view(t, order[0]));
        // Each team knows about its own trap and hears nothing of another one.
        for (const team of order) {
          const own = traps(t).some((x) => x.team === team) ? ['platform'] : [];
          for (const id of t.pub.teams[team].members) expect(t.me(id).secrets.traps).toEqual(own);
        }
        return { views, streams: t.m.checkpoint().streams };
      });
      for (const x of seen) expect(x).toEqual(seen[0]);
    }
  });

  it('the ones that wait survive a restart, a crash while one goes off, and lost phones', () => {
    const { t, order } = queued((o) => [o[1], o[2]]);
    for (const p of t.pub.players) t.m.setPlayerConnected(p.id, false, t.m.clock);
    let back = t.restarted();
    expect(traps(back)).toEqual(traps(t));
    pull(back);
    back = back.restarted();
    expect(back.pub.choice).toMatchObject({ kind: 'defend' });
    expect(traps(back)).toEqual([{ lever: 'platform', team: order[2] }]);
    suffer(back);
    back = back.restarted();
    expect([fines(back).length, traps(back).length]).toEqual([1, 1]);
    const again = nextRound(back);
    pull(again);
    suffer(again);
    expect([fines(again).length, traps(again).length]).toEqual([2, 0]);
  });

  it('a pull that can’t be saved leaves the queue as it was, and a repeated press sets off one', () => {
    const { t } = queued((o) => [o[1], o[2]]);
    t.roll();
    t.show();
    const before = t.m.checkpoint();
    const save = t.m.onSave;
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    t.m.onSave = () => {
      throw new Error('disk full');
    };
    const press = () => t.m.playerCommand(t.mover, { commandId: 'pull', command: { type: 'answer', choiceId: idOf({ ...before.play! }), option: 'pull' } }, t.m.clock);
    expect(press()).toEqual(no('save_failed'));
    expect(t.m.checkpoint()).toEqual(before);
    quiet.mockRestore();
    t.m.onSave = save;
    expect(press()).toEqual(ok);
    expect(press()).toMatchObject({ ok: true, duplicate: true });
    expect(traps(t)).toHaveLength(1);
  });
});

// ---------- the safeguard ----------

describe('an accepted transfer never happens twice', () => {
  const start = (roster: Partial<Parameters<typeof setUp>[0]> = {}) => {
    const base = setUp({ at: START, face: 1, star: 't7', ...roster });
    const { pawn } = base.pub.turn!;
    return { t: base.carrying({ [pawn]: [ITEM.stride], [pawn ^ 1]: [] }), pawn, mate: pawn ^ 1 };
  };
  const press = (t: Table, by: string, commandId: string, command: object) => t.m.playerCommand(by, { commandId, command }, t.m.clock);

  it.each([['pair', {}], ['solo', { players: 3, team: 1 }]] as const)('not even after more than 64 other commands and a restart (%s)', (_, roster) => {
    const { t, pawn, mate } = start(roster);
    const [by, other] = [t.owner(pawn), t.owner(mate)];
    const [{ uid }] = t.play.inv.bags[pawn];
    const old = sendOf(t, pawn, ITEM.stride);
    expect(press(t, by, 'first', old)).toEqual(ok);
    expect(press(t, by, 'first', old)).toEqual({ ok: true, duplicate: true });
    // Passing the same copy back and forth on purpose always works.
    for (let i = 0; i < 70; i++) {
      expect(press(t, other, `back${i}`, sendOf(t, mate, ITEM.stride))).toEqual(ok);
      if (i < 69) expect(press(t, by, `there${i}`, sendOf(t, pawn, ITEM.stride))).toEqual(ok);
    }
    expect([t.bag(pawn), t.bag(mate)]).toEqual([[ITEM.stride], []]);
    const before = t.play;
    for (const x of [t, t.restarted()]) {
      expect(press(x, by, 'first', old)).toEqual(no('stale'));
      expect(x.play).toEqual(before);
    }
    expect(t.play.inv.bags.flat().map((c) => c.uid)).toEqual([uid]);
    expect(t.m.checkpoint().accepted[by].length).toBeLessThanOrEqual(64);
    // And it can still be passed on afterwards.
    expect(press(t, by, 'again', sendOf(t, pawn, ITEM.stride))).toEqual(ok);
  });

  it('an old press doesn’t reopen a transfer that was refused, taken back or replaced', () => {
    const { t: base, pawn, mate } = start();
    const t = base.carrying({ [mate]: FULL });
    const [by, other] = [t.owner(pawn), t.owner(mate)];
    const old = sendOf(t, pawn, ITEM.stride);
    expect(press(t, by, 'a', old)).toEqual(ok);
    expect(t.say(other, 'decline')).toEqual(ok);
    expect(press(t, by, 'b', old)).toEqual(no('stale'));
    const second = sendOf(t, pawn, ITEM.stride);
    expect(press(t, by, 'c', second)).toEqual(ok);
    expect(t.try(by, { type: 'withdraw', choiceId: t.me(by).sending!.choiceId })).toEqual(ok);
    expect(press(t, by, 'd', second)).toEqual(no('stale'));
    // The copy that was thrown out to make room can't be passed on any more.
    const thrown = sendOf(t, mate, ITEM.shield, other);
    expect(press(t, by, 'e', sendOf(t, pawn, ITEM.stride))).toEqual(ok);
    expect(t.say(other, `swap/${thrown.uid}`)).toEqual(ok);
    expect(press(t, other, 'f', thrown)).toEqual(no('not_held'));
    expect(t.bag(mate)).toEqual([ITEM.payday, ITEM.rainBoots, ITEM.stride]);
  });

  it('two presses for the same copy at once move it once', () => {
    const { t, pawn, mate } = start({ players: 3, team: 1 });
    const command = sendOf(t, pawn, ITEM.stride);
    expect(press(t, t.mover, 'x', command)).toEqual(ok);
    expect(press(t, t.mover, 'y', command)).toMatchObject({ ok: false });
    expect([t.bag(pawn), t.bag(mate)]).toEqual([[], [ITEM.stride]]);
  });

  it('refuses a transfer that doesn’t say which one it is', () => {
    const { t, pawn } = start();
    const { uid } = t.play.inv.bags[pawn][0];
    expect(t.try(t.mover, { type: 'sendItem', turnId: t.pub.turn!.turnId, from: pawn, uid })).toEqual(no('stale'));
  });
});

// ---------- Q374 ----------

describe('Q374 A: every attack gives the same five seconds', () => {
  const rivalView = (t: Table, team: number) => {
    const { version, ...pub } = t.pub;
    return JSON.stringify([pub, ...t.pub.players.filter((p) => p.team !== team).map((p) => t.me(p.id))]);
  };

  it.each([['a personal attack', ITEM.deadWeight], ['coin theft', ITEM.heist]])('%s looks the same whatever the target carries, until someone answers', (_, item) => {
    const views = [[], [ITEM.stride], [ITEM.shield]].map((bag) => {
      const base = holding([item]);
      const { first, second, rival } = sides(base);
      // As many items either way: how many there are is public.
      const t = base.carrying({ [first]: [...bag, ITEM.payday, ITEM.payday].slice(0, 2), [second]: [] });
      expect(t.use(item, item === ITEM.heist ? `coins/${rival}` : `pawn/${first}`)).toEqual(ok);
      t.show();
      expect(t.pub.endsAt! - t.m.clock).toBe(5000);
      return rivalView(t, rival);
    });
    expect(new Set(views).size).toBe(1);
  });

  it('ends early once everyone who may answer has let it go, and not before', () => {
    const base = holding([ITEM.heist]);
    const { first, second, rival, defender, bench } = sides(base);
    const t = base.carrying({ [first]: [ITEM.shield], [second]: [ITEM.shield] });
    t.use(ITEM.heist, `coins/${rival}`);
    t.show();
    const before = rivalView(t, rival);
    expect(t.say(defender, 'take')).toEqual(ok);
    // The attacker doesn't hear about it, and the teammate can still block.
    expect(rivalView(t, rival)).toBe(before);
    expect(t.pub.choice?.kind).toBe('defend');
    const saved = copy(t);
    expect(saved.say(bench, `block/${saved.play.inv.bags[second][0].uid}`)).toEqual(ok);
    expect(saved.pub.teams.map((x) => x.coins)).toEqual([15, 15]);
    expect(t.say(bench, 'take')).toEqual(ok);
    expect(t.pub.phase).toBe('awaitRoll');
    expect([t.bag(first), t.bag(second)]).toEqual([[ITEM.shield], [ITEM.shield]]);
    expect(t.play.ledger.entries.filter((e) => e.reason === 'theft')).toHaveLength(1);
  });

  it('only shows usable protection to those who can use it, and spends one copy', () => {
    const base = holding([ITEM.deadWeight]);
    const { first, defender, bench } = sides(base);
    const t = base.carrying({ [first]: [ITEM.shield, ITEM.shield] });
    t.use(ITEM.deadWeight, `pawn/${first}`);
    t.show();
    for (const p of t.pub.players) if (p.id !== defender) expect(t.me(p.id).choice).toBeNull();
    expect(bench).not.toBe(defender);
    const [{ uid }] = t.play.inv.bags[first];
    expect(t.say(defender, `block/${uid}`)).toEqual(ok);
    expect(t.bag(first)).toEqual([ITEM.shield]);
  });
});
