import { describe, expect, it } from 'vitest';
import { stream } from '../src/engine/foundation/streams';
import { ITEM, ITEM_RULES, ITEMS } from '../src/shared/items';
import { kindOf, LEVERS, STAR_SITES, START, type SpaceId } from '../src/shared/board';
import { into, kinds, setUp, Table } from './table';

const ok = { ok: true };
const no = (error: string) => ({ ok: false, error });

/** The moving pawn, its partner, and one rival team's two pawns with whoever decides for each. */
function sides(t: Table) {
  const { pawn, team } = t.pub.turn!;
  const rival = t.pub.teams.findIndex((_, i) => i !== team);
  const [first, second] = t.pub.teams[rival].pawns.map((p) => p.id);
  return { pawn, team, mate: pawn ^ 1, rival, first, second, defender: t.owner(first), bench: t.owner(second) };
}
/** Someone about to roll `face` from Start, far from the star, holding `items`. */
const holding = (items: number[], { face = 3, at = START, ...rest }: Partial<Parameters<typeof setUp>[0]> = {}) => {
  const t = setUp({ at, face, star: 't7', ...rest });
  return t.carrying({ [t.pub.turn!.pawn]: items });
};
/** A position of the sequence whose next number in [0, 1) falls in this range. */
const draws = (t: Table, name: string, low: number, high: number) =>
  t.with((_, s) => {
    for (let value = 0; ; value++) {
      const next = stream({ x: { value, draws: 0 } }, 'x', 0)();
      if (next >= low && next < high) return void (s.streams[name] = { value, draws: 0 });
    }
  });
/** Finishes the turn without doing anything more. */
const finish = (t: Table) => {
  const { turnId } = t.pub.turn!;
  while (t.pub.turn?.turnId === turnId) t.step();
};
const nextTurnOf = (t: Table, pawn: number) => {
  finish(t);
  while (t.pub.turn?.pawn !== pawn) t.step();
};

describe('items that change this roll', () => {
  it.each([
    ['Stride', ITEM.stride, 3, '', 5],
    ['Brakes', ITEM.brakes, 3, '', 2],
    ['Pace Setter', ITEM.paceSetter, 1, '', 4],
    ['Perfect Six', ITEM.perfectSix, 1, '', 6],
    ['Loaded Dice', ITEM.loadedDice, 1, 'face/5', 5],
  ])('%s works before or after rolling', (_, item, face, target, total) => {
    const before = holding([item], { face });
    expect(before.use(item, target)).toEqual(ok);
    expect(before.pub).toMatchObject({ phase: 'awaitRoll', turn: { roll: null } });
    before.roll();
    expect(before.pub.turn!.roll).toBe(total);
    const after = holding([item], { face });
    after.roll();
    expect(after.pub).toMatchObject({ phase: 'choice', choice: { kind: 'walk' }, turn: { roll: face, stepsLeft: face } });
    expect(after.use(item, target)).toEqual(ok);
    expect(after.pub.turn!.roll).toBe(total);
    expect(after.bag(after.pub.turn!.pawn)).toEqual([]);
  });

  it('Second Chance rolls again, so it only works after a roll', () => {
    const t = draws(holding([ITEM.secondChance], { face: 1 }), 'powers', 5 / 6, 1);
    expect(t.me(t.mover).usable).toEqual([]);
    expect(t.use(ITEM.secondChance)).toEqual(no('invalid_target'));
    t.roll();
    expect(t.use(ITEM.secondChance)).toEqual(ok);
    expect(t.pub.turn!.roll).toBe(6);
  });

  it('Double Dice adds a second die', () => {
    const t = draws(holding([ITEM.doubleDice], { face: 2 }), 'powers', 4 / 6, 5 / 6);
    t.roll();
    expect(t.use(ITEM.doubleDice)).toEqual(ok);
    expect(t.pub.turn!.roll).toBe(7);
    expect(t.events).toContainEqual({ type: 'roll', face: 2, bonus: 5, capped: false, total: 7, item: ITEM.doubleDice });
  });

  it('is not offered when it would change nothing', () => {
    const four = holding([ITEM.paceSetter], { face: 4 });
    four.roll();
    expect(four.pub.choice?.kind).not.toBe('walk');
    const one = holding([ITEM.brakes], { face: 1 });
    one.roll();
    expect(one.pub.choice?.kind).not.toBe('walk');
    const loaded = holding([ITEM.loadedDice], { face: 2 });
    loaded.roll();
    loaded.show();
    expect(loaded.me(loaded.mover).usable[0].targets).toEqual(['face/1', 'face/3', 'face/4', 'face/5', 'face/6']);
  });

  it('Reverse Gear walks back along the pawn’s own path, and only the last space counts', () => {
    const path: SpaceId[] = ['p20', 'b', 'p21', 'p22', 'B'];
    const t = holding([ITEM.reverseGear], { at: 'B', face: 3, star: 'p60' }).with((play) => (play.race.trails[play.opening.teams[play.opening.order[0]].pawns[0]] = [...path]));
    expect(t.use(ITEM.reverseGear)).toEqual(ok);
    t.roll();
    expect(kinds(t.events)).toEqual(['use', 'roll', 'back', 'back', 'back', 'land']);
    expect(t.pub.teams[t.pub.turn!.team].pawns[t.pub.turn!.pawn & 1].space).toBe('b');
    expect(t.pub.phase).toBe('handoff');
    // It stops where the known path does.
    const short = holding([ITEM.reverseGear], { at: 'B', face: 6, star: 'p60' }).with((play) => (play.race.trails[play.opening.teams[play.opening.order[0]].pawns[0]] = [...path]));
    short.roll();
    expect(short.use(ITEM.reverseGear)).toEqual(ok);
    expect(kinds(short.events).filter((k) => k === 'back')).toHaveLength(4);
    // Without a path there is nothing to retrace.
    expect(holding([ITEM.reverseGear]).me(holding([ITEM.reverseGear]).mover).usable).toEqual([]);
  });

  it('Reverse Gear ending on the star lands first and may then buy it', () => {
    const t = holding([ITEM.reverseGear], { at: 'p25', face: 1, star: 't0', cash: 14 }).with((play) => (play.race.trails[play.opening.teams[play.opening.order[0]].pawns[0]] = ['p23', 't0', 'p25']));
    expect(t.use(ITEM.reverseGear)).toEqual(ok);
    t.roll();
    expect(t.pub).toMatchObject({ phase: 'choice', choice: { kind: 'star' } });
  });
});

describe('one active item each turn', () => {
  it('closes after one use, and once the pawn walks', () => {
    const t = holding([ITEM.stride, ITEM.brakes], { face: 2 });
    expect(t.use(ITEM.stride)).toEqual(ok);
    expect(t.use(ITEM.brakes)).toEqual(no('item_window_closed'));
    t.roll();
    // No second question after the roll.
    expect(t.pub.choice?.kind).toBe('route');
    expect(t.use(ITEM.brakes)).toEqual(no('not_now'));
    const walked = holding([ITEM.stride], { face: 5 });
    walked.roll();
    walked.answer('walk');
    expect(walked.pub.choice?.kind).toBe('route');
    expect(walked.use(ITEM.stride)).toEqual(no('not_now'));
    expect(walked.me(walked.mover).usable).toEqual([]);
  });

  it('never asks when nothing can be used, and belongs to the mover alone', () => {
    for (const items of [[], [ITEM.shield], [ITEM.payday, ITEM.rainBoots, ITEM.insurance]]) {
      const t = holding(items, { face: 1 });
      t.roll();
      expect(t.pub.phase).toBe('handoff');
    }
    const t = holding([ITEM.stride]);
    const { uid } = t.play.inv.bags[t.pub.turn!.pawn][0];
    for (const p of t.pub.players.filter((x) => x.id !== t.mover)) {
      expect(t.me(p.id).usable).toEqual([]);
      expect(t.try(p.id, { type: 'useItem', turnId: t.pub.turn!.turnId, uid, target: '' })).toEqual(no('not_now'));
    }
  });

  it('refuses a copy that is gone, an old turn and an impossible target, and changes nothing', () => {
    const t = holding([ITEM.deadWeight]);
    const { uid } = t.play.inv.bags[t.pub.turn!.pawn][0];
    const { turnId } = t.pub.turn!;
    const before = t.m.checkpoint();
    const { mate } = sides(t);
    for (const [command, error] of [
      [{ uid: 999, target: '' }, 'not_held'],
      [{ uid, target: '' }, 'invalid_target'],
      [{ uid, target: `pawn/${mate}` }, 'invalid_target'],
      [{ uid, target: `pawn/${t.pub.turn!.pawn}` }, 'invalid_target'],
      [{ uid, target: 'pawn/99' }, 'invalid_target'],
      [{ uid, target: undefined }, 'invalid_target'],
      [{ uid, target: { pawn: 1 } }, 'invalid_target'],
      [{ uid, target: 'pawn/2', turnId: turnId + 1 }, 'stale'],
    ] as const)
      expect(t.try(t.mover, { type: 'useItem', turnId, ...command })).toEqual(no(error));
    expect(t.m.checkpoint()).toEqual(before);
  });
});

describe('items for later turns', () => {
  it('Relay Baton gives the other pawn +4 once', () => {
    const t = holding([ITEM.relayBaton], { face: 1 });
    const { mate, team } = sides(t);
    expect(t.use(ITEM.relayBaton)).toEqual(ok);
    expect(t.pub.teams[team].pawns[mate & 1].bonus).toBe(4);
    nextTurnOf(t, mate);
    t.roll();
    const [roll] = t.events.flatMap((e) => (e.type === 'roll' ? [e] : []));
    expect(roll).toMatchObject({ bonus: 4, total: roll.face + 4 });
    expect(t.pub.teams[team].pawns[mate & 1].bonus).toBe(0);
  });

  it('Dead Weight and Tripwire wait for the rival’s next roll and are used up by it', () => {
    const heavy = holding([ITEM.deadWeight], { face: 1 });
    const { first } = sides(heavy);
    expect(heavy.use(ITEM.deadWeight, `pawn/${first}`)).toEqual(ok);
    heavy.show();
    heavy.m.tick(heavy.pub.endsAt!);
    expect(heavy.pub.teams[first >> 1].pawns[first & 1].bonus).toBe(-2);
    nextTurnOf(heavy, first);
    heavy.roll();
    const [roll] = heavy.events.flatMap((e) => (e.type === 'roll' ? [e] : []));
    expect(roll.total).toBe(Math.max(1, roll.face - 2));

    const wire = holding([ITEM.tripwire], { face: 1 });
    expect(wire.use(ITEM.tripwire, `pawn/${first}`)).toEqual(ok);
    wire.show();
    wire.m.tick(wire.pub.endsAt!);
    let next = wire.with(({ inv }) => (inv.bonus[first] = 4));
    nextTurnOf(next, first);
    next = next.with((_, s) => (s.streams.dice = { value: 0, draws: 0 }));
    next.roll();
    const [caught] = next.events.flatMap((e) => (e.type === 'roll' ? [e] : []));
    expect(caught.face).toBeLessThanOrEqual(3);
    // The cap survives the Relay Baton.
    expect(caught).toMatchObject({ bonus: 4, capped: true, total: 3 });
    expect(next.pub.teams[first >> 1].pawns[first & 1]).toMatchObject({ tripwire: false, bonus: 0 });
  });

  it('Detour hands the rival’s next fork to the player who used it, but never the casino choice', () => {
    const t = holding([ITEM.detour], { face: 1 });
    const user = t.mover;
    const { first, team, defender } = sides(t);
    expect(t.use(ITEM.detour, `pawn/${first}`)).toEqual(ok);
    expect(t.say(defender, 'take')).toEqual(ok);
    expect(t.pub.teams[first >> 1].pawns[first & 1].detour).toBe(team);
    nextTurnOf(t, first);
    const at = (space: SpaceId) => t.with((play) => void (play.race.pawns[first] = space));
    const casino = at('p28');
    casino.roll();
    expect(casino.pub.choice).toMatchObject({ kind: 'route', detour: null, playerId: casino.mover });
    const fork = at('A');
    fork.roll();
    expect(fork.pub.choice).toMatchObject({ kind: 'route', from: 'A', detour: team, playerId: user });
    expect(fork.pub.waitingFor).toEqual([user]);
    expect(fork.say(fork.mover, 'p47')).toEqual(no('stale'));
    expect(fork.say(user, 'p47')).toEqual(ok);
    expect(fork.pub.teams[first >> 1].pawns[first & 1].detour).toBeNull();
  });

  it('Time Capsule takes 5 coins, pays 15 four rounds later, and only 10 of that is new income', () => {
    const t = holding([ITEM.timeCapsule], { face: 1 });
    const { team } = sides(t);
    const { turnId } = t.pub.turn!;
    expect(t.use(ITEM.timeCapsule)).toEqual(ok);
    expect(t.pub.teams[team].coins).toBe(10);
    expect(t.me(t.mover).secrets.capsules).toEqual([5]);
    while (t.pub.turn?.turnId !== turnId + 8) {
      expect(t.play.ledger.entries.some((e) => e.reason === 'maturity')).toBe(false);
      t.step();
    }
    expect(t.pub.round).toBe(5);
    expect(t.events[0]).toEqual({ type: 'coins', why: ITEM.timeCapsule, changes: [{ team, coins: 15 }] });
    expect(t.play.ledger.entries.filter((e) => e.reason === 'maturity')).toMatchObject([{ to: team, amount: 15, principal: 5, fresh: 10 }]);
    expect(t.play.inv.capsules).toEqual([]);
  });

  it('Time Capsule needs four rounds and 5 coins', () => {
    const usable = (round: number, cash = 15) => {
      const t = holding([ITEM.timeCapsule], { round, cash });
      return t.me(t.mover).usable.length;
    };
    expect([usable(16), usable(17), usable(1, 4)]).toEqual([1, 0, 0]);
  });
});

describe('items that move pawns, the star or a lever', () => {
  it('Portal joins the other pawn without landing, and may buy a star there at once', () => {
    const far = holding([ITEM.portal], { face: 1 });
    const { mate, team } = sides(far);
    expect(far.me(far.mover).usable).toEqual([]);
    const t = far.with((play) => (play.race.pawns[mate] = 'p31'));
    expect(t.use(ITEM.portal)).toEqual(ok);
    expect(t.pub.teams[team]).toMatchObject({ coins: 15, pawns: [{ space: 'p31' }, { space: 'p31' }] });
    expect(kinds(t.events)).toEqual(['use', 'warp']);
    const star = far.with((play) => {
      play.race.pawns[mate] = 't1';
      play.race.star.site = 't1';
    });
    expect(star.use(ITEM.portal)).toEqual(ok);
    expect(star.pub.choice).toMatchObject({ kind: 'star', price: 15 });
    star.answer('buy');
    // Bought before rolling, so the turn still has its roll.
    expect(star.pub).toMatchObject({ phase: 'awaitRoll' });
    expect(star.pub.teams[team].stars).toBe(1);
  });

  it('Switcheroo swaps with a rival who does not defend. The rival waits to buy a star it is dropped on', () => {
    const t = holding([ITEM.switcheroo], { at: 't1', face: 1, star: 't1', cash: 40 }).with((play) => (play.race.pawns[play.opening.teams[play.opening.order[1]].pawns[0]] = 'p31'));
    const target = t.play.opening.teams[t.play.opening.order[1]].pawns[0];
    const { pawn } = t.pub.turn!;
    expect(t.use(ITEM.switcheroo, `pawn/${target}`)).toEqual(ok);
    expect(t.say(t.owner(target), 'take')).toEqual(ok);
    expect([t.play.race.pawns[pawn], t.play.race.pawns[target]]).toEqual(['p31', 't1']);
    expect(t.pub.phase).toBe('awaitRoll');
    expect(t.play.race.star.waiting).toEqual([target]);
    expect(t.play.race.trails[pawn]).toEqual(['p31']);
    nextTurnOf(t, target);
    expect(t.pub.choice).toMatchObject({ kind: 'star' });
  });

  it('Switcheroo with a teammate needs nobody’s permission', () => {
    const base = holding([ITEM.switcheroo], { face: 1 });
    const { pawn, mate } = sides(base);
    const t = base.with((play) => (play.race.pawns[mate] = 'p31'));
    expect(t.use(ITEM.switcheroo, `pawn/${mate}`)).toEqual(ok);
    expect([t.play.race.pawns[pawn], t.play.race.pawns[mate]]).toEqual(['p31', START]);
  });

  it('Gust pushes a rival 2 to 6 steps back along its own path, without landing or buying', () => {
    const trail: SpaceId[] = ['p38', 'D', 'p39', 'p40', 't4', 'p42', 'p43', 'e'];
    const lengths = new Set<number>();
    for (let k = 0; k < 40; k++) {
      const base = holding([ITEM.gust], { face: 1, star: 't4' });
      const { first, defender, rival } = sides(base);
      const t = base.with((play, s) => {
        play.race.pawns[first] = 'e';
        play.race.trails[first] = [...trail];
        s.streams.movementEffects = { value: k * 7919, draws: 0 };
      });
      expect(t.use(ITEM.gust, `pawn/${first}`)).toEqual(ok);
      expect(t.say(defender, 'take')).toEqual(ok);
      const back = trail.length - 1 - trail.indexOf(t.play.race.pawns[first]);
      lengths.add(back);
      const warp = t.events.find((e) => e.type === 'warp');
      expect(warp).toMatchObject({ path: [...trail].reverse().slice(1, back + 1) });
      expect(t.pub.teams[rival].coins).toBe(15);
      expect(t.play.race.star.waiting).toEqual([]);
      expect(t.pub.phase).toBe('awaitRoll');
    }
    expect([...lengths].sort()).toEqual([2, 3, 4, 5, 6]);
  });

  it('Star Signal moves the star far away and keeps its price and the next star', () => {
    const t = holding([ITEM.starSignal]);
    const { site, next, activation } = t.play.race.star;
    expect(t.use(ITEM.starSignal)).toEqual(ok);
    const { star } = t.play.race;
    expect(star.site).not.toBe(site);
    expect(STAR_SITES).toContain(star.site);
    expect(star).toMatchObject({ next, activation });
    expect(t.play.price).toBe(15);
  });

  it('Remote Lever pulls and locks a lever from anywhere', () => {
    const t = holding([ITEM.remoteLever]);
    expect(t.me(t.mover).usable[0].targets).toEqual(['lever/platform', 'lever/bridge']);
    expect(t.use(ITEM.remoteLever, 'lever/bridge')).toEqual(ok);
    expect(t.pub.board).toMatchObject({ bridgeReversed: true, locked: ['bridge'] });
    expect(t.pub.phase).toBe('awaitRoll');
    const locked = holding([ITEM.remoteLever], { board: { locked: ['platform', 'bridge'] } });
    expect(locked.me(locked.mover).usable).toEqual([]);
  });

  it('Star Compass shows the next star to the team that used it, and nobody else, until the sale', () => {
    const t = holding([ITEM.starCompass], { face: 1 });
    const { team } = sides(t);
    const { next } = t.play.race.star;
    expect(t.use(ITEM.starCompass)).toEqual(ok);
    for (const p of t.pub.players) expect(t.me(p.id).secrets.nextStar).toBe(p.team === team ? next : null);
    expect(t.pub.star!.next).toBeNull();
    // Already known, so a second one would do nothing.
    const again = t.with((play) => (play.turn.used = false)).carrying({ [t.pub.turn!.pawn]: [ITEM.starCompass] });
    expect(again.me(again.mover).usable).toEqual([]);
  });
});

describe('a trapped lever', () => {
  const trapped = (extra: number[] = [], cash = 15) => {
    const t = holding(extra, { at: into(LEVERS.platform), face: 2, cash }).with(({ inv }) => inv.traps.push({ lever: 'platform', team: 1 }));
    t.roll();
    if (t.pub.choice?.kind === 'walk') t.answer('walk');
    expect(t.pub.choice?.kind).toBe('lever');
    return t;
  };

  it('is a secret of the team that set it', () => {
    const t = holding([ITEM.sabotage], { face: 1 });
    const { team } = sides(t);
    expect(t.use(ITEM.sabotage, 'lever/bridge')).toEqual(ok);
    expect(t.events).toEqual([{ type: 'use', item: null, pawn: null, team: null }]);
    expect(JSON.stringify([t.pub.log, t.pub.turn, t.pub.board])).not.toMatch(/sabotage|trap|bridge lever/i);
    for (const p of t.pub.players) {
      expect(t.me(p.id).secrets.traps).toEqual(p.team === team ? ['bridge'] : []);
      if (p.team !== team) expect(JSON.stringify(t.me(p.id))).not.toMatch(/sabotage/i);
    }
  });

  it('costs whoever pulls it 5 coins once, and the lever still works', () => {
    const t = trapped();
    const { team } = t.pub.turn!;
    t.answer('pull');
    expect(t.pub.choice).toMatchObject({ kind: 'defend', threat: { item: ITEM.sabotage, by: null, team, pawn: null, loss: 'coins', coins: 5 } });
    expect(t.pub.board!.quarter).toBe(0);
    for (const id of t.pub.teams[team].members) expect(t.say(id, 'take')).toEqual(ok);
    expect(t.pub.board).toMatchObject({ quarter: 1, locked: ['platform'] });
    expect(t.play.ledger.entries.filter((e) => e.reason === 'sabotage')).toMatchObject([{ from: team, amount: 5 }]);
    expect(t.play.inv.traps).toEqual([]);
  });

  it('is stopped by a Shield from either bag', () => {
    const base = trapped();
    const { team, pawn } = base.pub.turn!;
    const t = base.carrying({ [pawn ^ 1]: [ITEM.shield] });
    t.answer('pull');
    const { uid } = t.play.inv.bags[pawn ^ 1][0];
    expect(t.say(t.mover, `block/${uid}`)).toEqual(ok);
    expect(t.play.ledger.entries.some((e) => e.reason === 'sabotage')).toBe(false);
    expect(t.pub.board!.quarter).toBe(1);
    expect(t.pub.teams[team].pawns[(pawn ^ 1) & 1].items).toBe(0);
  });

  it('takes only what is there, and leaving the lever keeps the trap', () => {
    const poor = trapped([], 0);
    poor.answer('pull');
    expect(poor.pub.choice?.kind).not.toBe('defend');
    expect(poor.play.inv.traps).toEqual([]);
    const left = trapped();
    left.answer('pass');
    expect(left.play.inv.traps).toHaveLength(1);
  });

  it('a lever holds one trap', () => {
    const t = holding([ITEM.sabotage]).with(({ inv }) => inv.traps.push({ lever: 'platform', team: 1 }));
    expect(t.me(t.mover).usable[0].targets).toEqual(['lever/bridge']);
  });
});

describe('attacks and defence', () => {
  const attack = (item: number, target: (s: ReturnType<typeof sides>) => string, bags: (s: ReturnType<typeof sides>) => Record<number, number[]> = () => ({}), change = {}) => {
    const base = holding([item], { face: 1, ...change });
    const s = sides(base);
    const t = base.carrying(bags(s)).with((play) => {
      play.race.trails[s.first] = ['p46', 'A', START];
      play.race.pawns[s.second] = 'p31';
      play.stars.fill(2);
    });
    expect(t.use(item, target(s))).toEqual(ok);
    return { t, ...s };
  };
  const PERSONAL = [ITEM.deadWeight, ITEM.detour, ITEM.tripwire, ITEM.bagSnatch, ITEM.gust] as const;

  it.each(PERSONAL.map((id) => [ITEMS[id].name, id] as const))('%s waits five seconds for the pawn’s own controller', (_, item) => {
    const { t, first, defender, bench, rival } = attack(item, (s) => `pawn/${s.first}`, (s) => ({ [s.first]: [ITEM.shield, ITEM.stride], [s.second]: [ITEM.shield] }));
    const { readyAt, endsAt } = t.pub.turn!;
    expect(t.pub.choice).toMatchObject({ kind: 'defend', playerIds: [defender], threat: { item, team: rival, pawn: first, stoppedBy: ITEM.shield } });
    expect(endsAt! - readyAt!).toBe(5000);
    t.show();
    expect(t.pub.waitingFor).toEqual([]);
    // Only this bag can protect it, and only its controller decides.
    const [shield] = t.play.inv.bags[first];
    expect(t.me(defender).choice!.options).toEqual([`block/${shield.uid}`, 'take']);
    expect(t.me(bench).choice).toBeNull();
    const before = t.play;
    expect(t.say(defender, `block/${t.play.inv.bags[first ^ 1][0].uid}`)).toEqual(no('invalid_option'));
    expect(t.play).toEqual(before);
    expect(t.say(defender, `block/${shield.uid}`)).toEqual(ok);
    expect(t.events.at(-1)).toEqual({ type: 'block', team: rival, item: ITEM.shield });
    expect(t.bag(first)).toEqual([ITEM.stride]);
    expect(t.bag(first ^ 1)).toEqual([ITEM.shield]);
    expect(t.play.inv).toMatchObject({ bonus: Array(4).fill(0), tripped: Array(4).fill(false), detours: Array(4).fill(null) });
    expect(t.play.race.pawns[first]).toBe(before.race.pawns[first]);
    // The attacker's item is gone, and so is their one use.
    expect(t.bag(t.pub.turn!.pawn)).toEqual([]);
    expect(t.pub.phase).toBe('awaitRoll');
  });

  it('keeps the Shield when time runs out, and only then', () => {
    const { t, first } = attack(ITEM.deadWeight, (s) => `pawn/${s.first}`, (s) => ({ [s.first]: [ITEM.shield] }));
    t.show();
    const { endsAt } = t.pub;
    t.m.tick(endsAt! - 1);
    expect(t.pub.choice?.kind).toBe('defend');
    expect(t.m.tick(endsAt!)).toBe(true);
    expect(t.pub.phase).toBe('awaitRoll');
    expect(t.play.inv.bonus[first]).toBe(-2);
    expect(t.bag(first)).toEqual([ITEM.shield]);
    expect(t.say(t.owner(first), 'take')).toEqual(no('stale'));
  });

  it('a pause and a restart keep the time that was left', () => {
    const { t } = attack(ITEM.deadWeight, (s) => `pawn/${s.first}`);
    t.show();
    t.m.tick(t.m.clock + 3000);
    t.host({ type: 'pause' });
    t.m.tick(t.m.clock + 60_000);
    t.host({ type: 'resume' });
    const left = t.pub.endsAt! - t.m.clock;
    expect(left).toBeGreaterThan(1000);
    expect(left).toBeLessThanOrEqual(2000);
    const back = t.restarted();
    expect(back.pub.endsAt! - back.m.clock).toBe(left);
    expect(back.play).toEqual(t.play);
  });

  it('looks the same to everyone else whether or not the target can defend', () => {
    const view = (shield: boolean) => {
      const { t, defender } = attack(ITEM.gust, (s) => `pawn/${s.first}`, (s) => ({ [s.first]: [shield ? ITEM.shield : ITEM.stride] }));
      t.show();
      const { choice, phase, endsAt, waitingFor, log, turn, teams } = t.pub;
      return JSON.stringify([{ choice, phase, endsAt, waitingFor, log, turn, teams }, ...t.pub.players.filter((p) => p.id !== defender && p.team !== t.pub.players.find((x) => x.id === defender)!.team).map((p) => t.me(p.id))]);
    };
    expect(view(true)).toBe(view(false));
  });

  it('Bag Snatch takes one random item, and only a powerful one is named', () => {
    for (const [loot, named] of [[ITEM.brakes, null], [ITEM.loadedDice, ITEM.loadedDice]] as const) {
      const { t, first, defender, pawn } = attack(ITEM.bagSnatch, (s) => `pawn/${s.first}`, (s) => ({ [s.first]: [loot] }));
      const { uid } = t.play.inv.bags[first][0];
      expect(t.say(defender, 'take')).toEqual(ok);
      expect(t.play.inv.bags[pawn]).toMatchObject([{ uid, id: loot, since: 1 }]);
      expect(t.bag(first)).toEqual([]);
      expect(t.events.at(-1)).toEqual({ type: 'snatch', from: first, to: pawn, item: named });
    }
  });

  it('a Heist for coins takes up to 8, and anyone on the team may stop it', () => {
    for (const [cash, taken] of [[15, 8], [3, 3]]) {
      const { t, team, rival } = attack(ITEM.heist, (s) => `coins/${s.rival}`, undefined, { cash });
      expect(t.pub.choice).toMatchObject({ playerIds: expect.arrayContaining(t.pub.teams[rival].members), threat: { pawn: null, coins: taken } });
      const [a, b] = t.pub.teams[rival].members;
      expect(t.say(a, 'take')).toEqual(ok);
      // One teammate saying no doesn't speak for the other.
      expect(t.pub.choice?.kind).toBe('defend');
      expect(t.me(a).choice).toBeNull();
      expect(t.try(a, { type: 'answer', choiceId: t.me(b).choice!.id, option: 'take' })).toEqual(no('not_your_choice'));
      expect(t.say(b, 'take')).toEqual(ok);
      expect(t.pub.teams.map((x) => x.coins)).toEqual(t.pub.teams.map((_, i) => (i === team ? cash + taken : cash - taken)));
    }
    const { t, second, rival } = attack(ITEM.heist, (s) => `coins/${s.rival}`, (s) => ({ [s.first]: [ITEM.shield], [s.second]: [ITEM.shield] }));
    const [a, b] = t.pub.teams[rival].members;
    const { uid } = t.play.inv.bags[second][0];
    // Two answers at once: the first valid one settles it.
    t.show();
    const ids = [a, b].map((id) => t.me(id).choice!.id);
    expect(t.try(b, { type: 'answer', choiceId: ids[1], option: `block/${uid}` })).toEqual(ok);
    expect(t.try(a, { type: 'answer', choiceId: ids[0], option: `block/${t.play.inv.bags[second ^ 1][0].uid}` })).toEqual(no('stale'));
    expect(t.pub.teams.map((x) => x.coins)).toEqual([15, 15]);
    expect(t.bag(second ^ 1)).toEqual([ITEM.shield]);
  });

  describe('a Heist for a star', () => {
    const heist = (won: boolean, bags?: (s: ReturnType<typeof sides>) => Record<number, number[]>) => {
      const base = holding([ITEM.heist], { face: 1, cash: 20 });
      const s = sides(base);
      let t = base.carrying(bags?.(s) ?? {}).with((play) => play.stars.fill(1));
      t = draws(t, 'itemContests', won ? 0.175 : 0, won ? 1 : 0.175);
      expect(t.use(ITEM.heist, `star/${s.rival}`)).toEqual(ok);
      return { t, ...s };
    };
    it('costs 15 whatever happens, and a stopped one takes nothing', () => {
      const { t, team } = heist(false);
      expect(t.pub.phase).toBe('awaitRoll');
      expect(t.pub.teams[team]).toMatchObject({ coins: 5, stars: 1 });
      expect(t.events.at(-1)).toMatchObject({ type: 'contest', won: false });
    });
    it('moves one star without changing the price', () => {
      const { t, team, rival } = heist(true);
      expect(t.pub.choice).toMatchObject({ kind: 'defend', threat: { loss: 'star', stoppedBy: ITEM.insurance } });
      t.show();
      t.m.tick(t.pub.endsAt!);
      expect([t.pub.teams[team].stars, t.pub.teams[rival].stars, t.pub.star!.price]).toEqual([2, 0, 15]);
    });
    it('is undone by Insurance but not by a Shield, and the fee stays spent', () => {
      const { t, team, rival, first, second } = heist(true, (s) => ({ [s.first]: [ITEM.shield], [s.second]: [ITEM.insurance] }));
      const { uid } = t.play.inv.bags[second][0];
      const [a] = t.pub.teams[rival].members;
      expect(t.me(a).choice!.options).toEqual([`block/${uid}`, 'take']);
      expect(t.say(a, `block/${uid}`)).toEqual(ok);
      expect([t.pub.teams[team], t.pub.teams[rival]]).toMatchObject([{ stars: 1, coins: 5 }, { stars: 1, coins: 20 }]);
      expect(t.bag(first)).toEqual([ITEM.shield]);
    });
    it('needs 15 coins and a rival star', () => {
      const poor = holding([ITEM.heist], { cash: 14 }).with((play) => play.stars.fill(1));
      expect(poor.me(poor.mover).usable[0].targets.every((x) => x.startsWith('coins/'))).toBe(true);
      const none = holding([ITEM.heist], { cash: 0 });
      expect(none.me(none.mover).usable).toEqual([]);
    });
  });

  it('Star Challenge moves a star to the winner, and Insurance makes the bank pay instead', () => {
    for (const won of [true, false])
      for (const insured of [true, false]) {
        const base = holding([ITEM.starChallenge], { face: 1 });
        const s = sides(base);
        const loser = won ? s.rival : s.team;
        let t = base.with((play) => play.stars.fill(1));
        const spare = 2 * loser + (loser === s.team ? s.mate & 1 : 0);
        if (insured) t = t.carrying({ [spare]: [ITEM.insurance] });
        t = draws(t, 'itemContests', won ? 0 : 0.5, won ? 0.5 : 1);
        expect(t.use(ITEM.starChallenge, `star/${s.rival}`)).toEqual(ok);
        expect(t.pub.choice).toMatchObject({ threat: { team: loser, loss: 'star' } });
        const [a, b] = t.pub.teams[loser].members;
        if (insured) expect(t.say(a, `block/${t.play.inv.bags[spare][0].uid}`)).toEqual(ok);
        else for (const id of [a, b]) expect(t.say(id, 'take')).toEqual(ok);
        expect(t.pub.teams[1 - loser].stars).toBe(2);
        expect(t.pub.teams[loser].stars).toBe(insured ? 1 : 0);
        expect(t.pub.star!.price).toBe(15);
      }
    const starless = holding([ITEM.starChallenge]);
    expect(starless.me(starless.mover).usable).toEqual([]);
  });
});

describe('items that work by themselves', () => {
  it('Payday adds 6 to the next Blue, and is never doubled', () => {
    for (const [round, coins] of [[1, 9], [15, 12]]) {
      const t = holding([ITEM.payday, ITEM.payday], { face: 1, round });
      t.roll();
      expect(t.events.at(-1)).toEqual({ type: 'land', space: 'p46', kind: 'blue', coins, item: ITEM.payday });
      expect(t.bag(t.pub.turn!.pawn)).toEqual([ITEM.payday]);
    }
  });

  it('Rain Boots cancel all of the next Red, even when it doubles', () => {
    for (const round of [1, 15]) {
      const t = holding([ITEM.rainBoots], { at: into('p31'), face: 1, round });
      t.roll();
      if (t.pub.choice) t.answer('p31');
      expect(t.events.at(-1)).toEqual({ type: 'land', space: 'p31', kind: 'red', coins: 0, item: ITEM.rainBoots });
      expect(t.pub.teams[t.pub.turn!.team].coins).toBe(15);
    }
    // The other pawn's Rain Boots don't help.
    const base = holding([], { at: into('p31'), face: 1 });
    const t = base.carrying({ [base.pub.turn!.pawn ^ 1]: [ITEM.rainBoots] });
    t.roll();
    if (t.pub.choice) t.answer('p31');
    expect(t.pub.teams[t.pub.turn!.team].coins).toBe(12);
  });
});

describe('Counterfeit Coin', () => {
  const atStar = (cash: number, caught: boolean) => {
    const t = draws(holding([ITEM.counterfeit], { at: into('t0'), face: 2, star: 't0', cash }), 'powers', caught ? 0 : 0.25, caught ? 0.25 : 1);
    t.roll();
    return t;
  };
  it('buys a star for half, rounded up, and the price still rises', () => {
    const t = atStar(20, false);
    expect(t.me(t.mover).choice).toMatchObject({ kind: 'star', price: 15, half: 8, options: ['buy', 'half', 'pass'] });
    // Everyone else sees an ordinary star decision.
    expect(t.pub.choice).toMatchObject({ kind: 'star', price: 15, options: ['buy', 'pass'] });
    t.answer('half');
    const { team } = t.pub.turn!;
    expect(t.pub.teams[team].stars).toBe(1);
    expect(t.play.ledger.entries.filter((e) => e.reason === 'star')).toMatchObject([{ amount: 8 }]);
    expect(t.pub.star!.price).toBe(17);
  });
  it('when caught costs up to 5 coins and the star', () => {
    for (const [cash, fine] of [[20, 5], [8, 5]]) {
      const t = atStar(cash, true);
      t.answer('half');
      const { team, pawn } = t.pub.turn!;
      expect(t.pub.teams[team].stars).toBe(0);
      expect(t.play.ledger.entries.filter((e) => e.reason === 'fine')).toMatchObject([{ from: team, amount: fine }]);
      expect(t.bag(pawn)).toEqual([]);
      expect(t.pub.star).toMatchObject({ site: 't0', price: 15 });
      expect(kinds(t.events)).toContain('star caught');
      expect(t.pub.phase).toBe('handoff');
    }
  });
  it('makes the star reachable for a team that could not pay in full', () => {
    const t = atStar(8, false);
    expect(t.me(t.mover).choice!.options).toEqual(['half', 'pass']);
    expect(t.say(t.mover, 'buy')).toEqual(no('invalid_option'));
    expect(atStar(7, false).pub.choice).toBeNull();
  });
});

describe('every item', () => {
  it('has a rule: usable, automatic, or answering something', () => {
    // Everything active can be used in some ordinary situation, with a target the match accepts.
    const seen = new Set<number>();
    for (const rolled of [false, true])
      for (const { id } of ITEMS.filter((i) => i.type === 'active')) {
        const base = holding([id], { face: 2, cash: 30 });
        const { first, mate, pawn } = sides(base);
        const t = base.carrying({ [first]: [ITEM.stride] }).with((play) => {
          play.stars.fill(1);
          play.race.pawns[mate] = 'p31';
          play.race.trails[first] = ['p46', START];
          play.race.trails[pawn] = ['p44', START];
          play.race.pawns[first] = 'p35';
        });
        if (rolled) t.roll();
        t.show();
        const [usable] = t.me(t.mover).usable;
        if (!usable) continue;
        for (const target of usable.targets) expect(t.with(() => {}).use(id, target)).toEqual(ok);
        seen.add(id);
      }
    expect([...seen].sort((a, b) => a - b)).toEqual(ITEMS.filter((i) => i.type === 'active').map((i) => i.id));
  });

  it('is never offered as usable when it could not matter any more', () => {
    // The last turn of a match: nobody moves again.
    let t = Table.open(4, { rounds: 1 });
    t.step();
    while (t.pub.phase !== 'awaitRoll') t.step();
    t = t.carrying({ [t.pub.turn!.pawn]: [ITEM.relayBaton, ITEM.deadWeight, ITEM.tripwire] });
    expect(t.me(t.mover).usable).toEqual([]);
    t = t.carrying({ [t.pub.turn!.pawn]: [ITEM.detour, ITEM.timeCapsule] });
    expect(t.me(t.mover).usable).toEqual([]);
    expect(ITEM_RULES.capsuleRounds).toBe(4);
    expect(kindOf('p35')).toBe('item');
  });
});
