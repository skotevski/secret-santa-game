import { describe, expect, it, vi } from 'vitest';
import { MatchEngine } from '../src/engine/match';
import { choiceId as idOf } from '../src/engine/play';
import { LEVERS, START, type LeverId } from '../src/shared/board';
import { ITEM, ITEM_RULES, ITEMS } from '../src/shared/items';
import { atShop, draws, holding, into, setUp, sides, Table } from './table';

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
  const visit = (items: number[], place: Place = {}, change: (play: Table['play']) => void = () => {}) => {
    const shop = place.shop ?? 'westShop';
    const base = setUp({ at: shop === 'westShop' ? 'p21' : 'p44', face: 3, star: 't7', cash: 30, round: 20, last: true, ...place });
    const { pawn } = base.pub.turn!;
    const t = base
      .with((play) => {
        play.inv.shelves[shop] = items.map((id) => ({ id, left: 2 }));
        // Every bag starts empty, whatever happened on the way to the last round.
        play.inv.bags = play.inv.bags.map(() => []);
        play.stars.fill(0);
      })
      .carrying({ [pawn]: place.bag ?? [], [pawn ^ 1]: place.mate ?? [] })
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
    ['Counterfeit Coin, star one step too far', ITEM.counterfeit, { face: 3, star: 't0' }, false],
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
    t.host({ type: 'rollFor', turnId });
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
    expect(tryHost(t, { type: 'rollFor', turnId })).toEqual(no('item_waiting'));
    expect(t.pub.recovery).toEqual([{ playerId: ana, what: 'team', helpers: [mate], allowed: false }]);
    // Once it is settled, the roll is what is left.
    t.host(allow(t));
    expect(answerAs(t, mate, 'decline')).toEqual(ok);
    expect(t.pub.recovery).toEqual([{ playerId: ana, what: 'roll', helpers: [mate], allowed: false }]);
    expect(tryHost(t, { type: 'rollFor', turnId })).toEqual(ok);
  });

  it('B: a missing sender leaves the answer to the receiver, and the host nothing to press', () => {
    for (const at of ['roll', 'shop'] as const) {
      const { t, sender, receiver } = passing(PAIR, at);
      drop(t, sender);
      expect(t.pub.waitingFor).toEqual([receiver]);
      expect(t.pub.recovery).toEqual([]);
      expect(tryHost(t, { type: 'rollFor', turnId: t.pub.turn!.turnId })).toMatchObject({ ok: false });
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

  // Q375 is open: what happens when a team aims at a lever that a rival has already trapped. Until Steve answers,
  // that lever is missing from the list of a rival who holds the same item. This test must pass afterwards.
  it.fails('a rival holding a Sabotaged Lever can’t tell which lever is trapped (waits for Q375)', () => {
    const seen = TRAPS.map((levers) => {
      const { t, rival } = hidden(levers, [ITEM.sabotage]);
      return looks(t, rival);
    });
    for (const x of seen) expect(x).toBe(seen[0]);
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
