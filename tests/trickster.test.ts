import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { stream } from '../src/engine/foundation/streams';
import { currentMove } from '../src/engine/play';
import { possibleTricks, spinTrick } from '../src/engine/trickster';
import { exitsFrom } from '../src/shared/board';
import { COMMON_ITEMS, ITEM, ITEMS } from '../src/shared/items';
import { TRICK_LIST, TRICKS, type Trick } from '../src/shared/trickster';
import { coinsOf, landOn, nextDraws, type Place, QUIET, quietTurn, starsOf, teamsOf } from './newSpaces';
import { into, kinds, ROSTERS, setUp, Table, valueFor } from './table';

const require = createRequire(import.meta.url);
const study = require('../docs/round-39/historical.cjs')(40);
const last = (t: Table, type: string) => t.events.filter((e) => e.type === type).at(-1);

/** The part of the wheel, from 0 to 1, that stops on this one. */
const slice = (trick: Trick): [number, number] => {
  const before = TRICK_LIST.slice(0, TRICK_LIST.indexOf(trick)).reduce((n, x) => n + TRICKS[x].share, 0);
  return [before / 100 + 1e-9, (before + TRICKS[trick].share) / 100 - 1e-9];
};
const START = Table.open(4);
/** Lands on the Trickster, whose wheel stops here. `k` makes what is drawn after that different. */
function tricked(trick: Trick, place: Place = {}, k = 0): Table {
  const { trickster } = nextDraws(START, 'trickster', slice(trick), [(k % 10) / 10, (k % 10) / 10 + 0.1]).m.checkpoint().streams;
  return landOn('p76', place, (s) => void (s.streams.trickster = trickster));
}

describe('the wheel', () => {
  it('has the study’s eleven outcomes, shares and groups', () => {
    const theirs = study.tricks.map((x: [string, string, number, string]) => [x[2], x[3].toLowerCase()]);
    expect(TRICK_LIST.map((x) => [TRICKS[x].share, TRICKS[x].group])).toEqual(theirs);
    expect(TRICK_LIST.reduce((n, x) => n + TRICKS[x].share, 0)).toBe(100);
  });

  it('stops by those shares, and by the shares within the group if it has to turn again', () => {
    const draw = stream({}, 'x', 9);
    const n = 40_000;
    const met: Record<string, number> = {};
    for (let i = 0; i < n; i++) {
      const { spun, got } = spinTrick(TRICK_LIST, draw);
      expect(got).toBe(spun);
      met[spun] = (met[spun] ?? 0) + 1;
    }
    for (const x of TRICK_LIST) expect(Math.abs((100 * met[x]) / n - TRICKS[x].share)).toBeLessThan(1);
    // Of the situational ones only the lever (6), the signal (4) and borrowing (7) are left.
    const left: Trick[] = ['lever', 'signal', 'borrow', 'coins', 'reverse'];
    const again: Record<string, number> = {};
    for (let i = 0; i < n; i++) {
      const { spun, got } = spinTrick(left, draw);
      expect(TRICKS[got!].group).toBe(TRICKS[spun].group);
      if (!left.includes(spun) && TRICKS[spun].group === 'situational') again[got!] = (again[got!] ?? 0) + 1;
    }
    const sum = again.lever + again.signal + again.borrow;
    for (const x of ['lever', 'signal', 'borrow'] as const) expect(Math.abs(again[x] / sum - TRICKS[x].share / 17)).toBeLessThan(0.02);
  });

  it('turns at most twice, and stops with nothing if the whole group is impossible (Q386 A)', () => {
    let drawn = 0;
    const draw = () => (drawn++, 0.2);
    expect(TRICKS[spinTrick(TRICK_LIST, () => 0.2).spun].group).toBe('disruptive');
    expect(spinTrick(['coins', 'trade'], draw)).toEqual({ spun: 'reverse', got: null });
    expect(drawn).toBe(1);
    expect(spinTrick([], draw).got).toBeNull();
  });
});

describe('each outcome', () => {
  it('Trade Places: with a random rival pawn, and the spaces do nothing', () => {
    const met = new Set<number>();
    for (let k = 0; k < 10; k++) {
      const t = tricked('trade', { players: 6, change: (play, { teams }) => [0, 1, 2, 3].forEach((i) => (play.race.pawns[2 * teams[1 + (i >> 1)] + (i & 1)] = (['p68', 'p25', 'p43', 'p39'] as const)[i])) }, k);
      const { pawn } = t.pub.turn!;
      const { moves, by } = last(t, 'warp') as { moves: { pawn: number; to: string }[]; by: string };
      const other = moves.find((m) => m.pawn !== pawn)!.pawn;
      expect(other >> 1).not.toBe(pawn >> 1);
      expect(by).toBe('trickster');
      expect(t.play.race.pawns[other]).toBe('p76');
      expect(t.play.race.pawns[pawn]).toBe(t.pub.turn!.before.pawns[other]);
      expect([t.pub.phase, coinsOf(t)]).toEqual(['handoff', [15, 15, 15]]);
      met.add(other);
    }
    expect(met.size).toBe(4);
  });

  it('Trade Places onto the star offers it at once', () => {
    const t = tricked('trade', { star: 't5', change: (play, { teams }) => void play.race.pawns.forEach((_, p) => p >> 1 === teams[1] && (play.race.pawns[p] = 't5')) });
    expect(t.pub.choice).toMatchObject({ kind: 'star', price: 15, playerId: t.mover });
    t.answer('buy');
    expect(starsOf(t)).toEqual([1, 0]);
  });

  it('Crossed Wires: the team’s own two pawns', () => {
    const t = tricked('crossed');
    const { pawn } = t.pub.turn!;
    expect([t.play.race.pawns[pawn], t.play.race.pawns[pawn ^ 1]]).toEqual([QUIET, 'p76']);
  });

  it('Mixed Bags: one item each, also with full bags, and an empty bag gets one for nothing', () => {
    const three = [ITEM.shield, ITEM.portal, ITEM.stride];
    const full = tricked('bags', { bags: { 0: three, 2: [ITEM.gust, ITEM.gust, ITEM.gust] } });
    const { pawn } = full.pub.turn!;
    const rival = 2 * teamsOf(full)[1];
    expect([full.bag(pawn).length, full.bag(rival).length]).toEqual([3, 3]);
    expect(full.bag(pawn).filter((id) => id === ITEM.gust)).toHaveLength(1);
    const free = tricked('bags', { bags: { 3: [ITEM.shield] } });
    expect([free.bag(pawn), free.bag(rival + 1)]).toEqual([[ITEM.shield], []]);
    const given = tricked('bags', { bags: { 0: [ITEM.shield] } });
    expect(given.bag(pawn)).toEqual([]);
    // What changed hands is between those two teams.
    expect(JSON.stringify(free.pub)).not.toContain('Shield');
    expect(free.me(free.mover).bagLog.at(-1)).toContain('Shield came from');
    expect(last(free, 'bags')).toMatchObject({ named: [], changes: [{ pawn, items: 1 }, { pawn: rival + 1, items: -1 }] });
  });

  it('Reverse: the next roll of this pawn goes backwards, and only that one', () => {
    const t = tricked('reverse');
    const { pawn, team } = t.pub.turn!;
    expect(t.pub.teams[team].pawns.find((p) => p.id === pawn)).toMatchObject({ backwards: true });
    t.show();
    while (!(t.pub.phase === 'awaitRoll' && t.pub.turn!.pawn === pawn)) t.step();
    const x = t.with((play, s) => ((play.race.pawns[pawn] = 'p43'), (play.race.trails[pawn] = [into(into('p43')), into('p43'), 'p43']), void (s.streams.dice = { value: valueFor(5, 6), draws: 0 })));
    x.roll();
    const back = x.events.filter((e) => e.type === 'back').map((e) => (e as { to: string }).to);
    expect(back).toHaveLength(5);
    expect(back.slice(0, 2)).toEqual([into('p43'), into(into('p43'))]);
    // Further than its own trail it goes along arrows that lead there, against their direction.
    back.slice(2).forEach((space, i) => expect(exitsFrom(x.play.race.board, space)).toContain(back[1 + i]));
    expect(x.play.inv.backwards[pawn]).toBe(false);
    expect(kinds(x.events)).not.toContain('step');
    expect(last(x, 'land')).toMatchObject({ space: back.at(-1) });
  });

  it('Mystery Purchase: exactly 5 coins for one of three common items, and only the team hears which (Q385 A)', () => {
    const met: Record<number, number> = {};
    for (let k = 0; k < 10; k++) {
      const t = tricked('mystery', { coins: [5, 15] }, k);
      const [id, ...none] = t.bag(t.pub.turn!.pawn);
      expect([none, coinsOf(t)]).toEqual([[], [0, 15]]);
      expect(last(t, 'gain')).toEqual({ type: 'gain', item: null });
      expect(JSON.stringify(t.pub)).not.toContain(ITEMS[id].name);
      expect(t.me(t.mover).bagLog.at(-1)).toContain(ITEMS[id].name);
      met[id] = (met[id] ?? 0) + 1;
    }
    expect(Object.keys(met).map(Number).sort()).toEqual([...COMMON_ITEMS].sort());
    expect(COMMON_ITEMS.map((id) => ITEMS[id].name).sort()).toEqual(['Second Chance', 'Shield', 'Stride']);
  });

  it.each<[string, Place]>([
    ['4 coins', { coins: [4, 15] }],
    ['a debt', { coins: [-2, 15] }],
    ['a full bag', { coins: [15, 15], bags: { 0: [ITEM.loadedDice, ITEM.payday, ITEM.payday] } }],
    ['nothing left to use it on', { coins: [15, 15], last: true }],
  ])('no Mystery Purchase, and nothing charged, with %s', (_, place) => {
    const t = tricked('mystery', place);
    const { spun, got } = last(t, 'trickster') as { spun: Trick; got: Trick | null };
    expect(spun).toBe('mystery');
    expect(got).not.toBe('mystery');
    if (got) expect(TRICKS[got].group).toBe('disruptive');
    expect(t.play.ledger.entries.some((e) => e.reason === 'mystery')).toBe(false);
  });

  it.each([[15, 4], [3, 3]])('Give It Up: from %i coins %i go to another team', (coins, gift) => {
    const t = tricked('give', { players: 6, coins: [coins, 10, 10] });
    expect(coinsOf(t)[0]).toBe(coins - gift);
    expect(coinsOf(t).slice(1).sort((a, b) => a - b)).toEqual([10, 10 + gift]);
  });

  it('Loose Lever: any open lever is pulled, wherever it is', () => {
    const t = tricked('lever');
    const { lever, pulled } = last(t, 'lever') as { lever: string; pulled: boolean };
    expect(pulled).toBe(true);
    expect(t.pub.board!.locked).toContain(lever);
    expect(t.pub.phase).toBe('handoff');
  });

  it('Runaway Star: moves the star for the same price, also in a Price Surge', () => {
    const t = tricked('signal', { change: (play) => void ((play.price = 21), (play.surge = { until: 30 })) });
    expect(t.pub.star!.site).not.toBe('t7');
    expect(t.pub.star).toMatchObject({ price: 42, ordinary: 21 });
    expect(t.pub.surge).toEqual({ until: 30 });
  });

  it('Borrowed Time: up to 3 steps of this pawn’s next roll go to the other one', () => {
    let t = tricked('borrow');
    const { pawn } = t.pub.turn!;
    expect(t.play.inv.drains[pawn]).toBe(pawn ^ 1);
    for (let k = 0; k < 8 && t.play.inv.drains[pawn] !== null; k++) t = quietTurn(t);
    // A roll of 1 keeps its one step.
    expect([t.pub.turn!.pawn, t.pub.turn!.roll]).toEqual([pawn, 1]);
  });

  it('Pocket Money and Head Start', () => {
    expect(coinsOf(tricked('coins', { coins: [-3, 15] }))).toEqual([1, 15]);
    const t = tricked('boost');
    expect(t.play.inv.bonus[t.pub.turn!.pawn]).toBe(3);
  });
});

describe('what isn’t possible', () => {
  /** Asked before anything has been done about it. */
  const possible = ({ coins = [15, 15], bag = [], last = false }: { coins?: number[]; bag?: number[]; last?: boolean } = {}) => {
    const base = setUp({ at: 'p76', face: 1, star: 't7', last });
    const { pawn, team } = base.pub.turn!;
    return possibleTricks(base.with((play) => void (play.ledger.cash = play.ledger.cash.map((_, i) => coins[Number(i !== team)]))).carrying({ [pawn]: bag }).play);
  };
  it('leaves out only what could do nothing (Q254)', () => {
    expect(possible({ bag: [ITEM.gust] })).toEqual(TRICK_LIST);
    expect(possible()).toEqual(TRICK_LIST.filter((x) => x !== 'bags'));
    expect(possible({ coins: [0, 15] })).not.toContain('give');
    expect(possible({ coins: [0, 15] })).not.toContain('mystery');
    // No team moves any more after the very last turn.
    expect(possible({ last: true, coins: [15, 15] })).toEqual(['give', 'coins']);
    expect(possible({ last: true, coins: [0, 15] })).toEqual(['coins']);
  });

  it('says so and carries on when a whole group is impossible', () => {
    for (const trick of ['reverse', 'mystery', 'give'] as const) {
      const t = tricked(trick, { last: true, coins: [0, 15] });
      expect(last(t, 'trickster')).toEqual({ type: 'trickster', spun: trick, got: null });
      expect([t.pub.phase, coinsOf(t)]).toEqual(['handoff', [0, 15]]);
    }
  });
});

it('spins once, never again after a restart, and keeps to its own sequence', () => {
  const base = setUp({ at: into('p76'), face: 1, star: 't7' });
  const t = base.with(() => {});
  const before = t.m.checkpoint().streams;
  t.roll();
  if (t.pub.choice?.kind === 'route') t.answer('p76');
  const after = t.m.checkpoint().streams;
  const moved = Object.keys(after).filter((k) => after[k].draws !== (before[k]?.draws ?? 0));
  expect(moved.filter((k) => k !== 'signals')).toEqual(['dice', 'trickster']);
  t.show();
  const back = t.restarted();
  expect(back.play).toEqual(t.play);
  expect(currentMove(back.play)).toEqual(currentMove(t.play));
});

it.each(ROSTERS)('every outcome works for %i players (trio: %s)', (players, trio) => {
  for (const trick of TRICK_LIST) {
    const t = tricked(trick, { players, trio, bags: { 0: [ITEM.stride], 3: [ITEM.shield] } });
    expect(last(t, 'trickster')).toEqual({ type: 'trickster', spun: trick, got: trick });
    expect(['handoff', 'choice']).toContain(t.pub.phase);
  }
});
