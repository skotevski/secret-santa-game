import { describe, expect, it } from 'vitest';
import { eventMatters } from '../src/engine/regions';
import { currentMove } from '../src/engine/play';
import { createRequire } from 'node:module';
import { playbackAt, sceneDuring } from '../src/client/greybox/board/playback';
import { chargesOn, distancesTo, exitsFrom, initialBoard, kindNow, lookAhead, SPACES, STOPS, stopsNow, TRACKS, type SpaceId } from '../src/shared/board';
import { ITEM } from '../src/shared/items';
import { EVENT_SPACES, chargeOn, EVENTS, eventsOf, LUCKY_STRETCH, REGION_RULES, withEffect, withoutTrap, type LastingEvent, type Region, type RegionEffect, type RegionEvent } from '../src/shared/regions';
import { coinsOf, landOn, nextDraws, type Place, QUIET, quietTurn, starsOf, teamsOf } from './newSpaces';
import type { TurnEvent } from '../src/shared/turnEvents';
import { anything, oftenAgain, ROSTERS, setUp, spinning, Table } from './table';

const last = (t: Table, type: string) => t.events.filter((e) => e.type === type).at(-1);
const START = Table.open(4);
/** Lands on the Event space, where this one is drawn. */
function started(event: RegionEvent, place: Place = {}): Table {
  const { region } = EVENTS[event];
  const list = eventsOf(region);
  const i = list.indexOf(event);
  const { events } = nextDraws(START, 'events', [i / list.length + 1e-9, (i + 1) / list.length - 1e-9]).m.checkpoint().streams;
  return landOn(EVENT_SPACES[region], place, (s) => void (s.streams.events = { ...events }));
}
const effectsOf = (t: Table) => t.pub.board!.effects;
/** With these effects on the board, `team` in the turn order from the one that moves. */
const having = (...kinds: [LastingEvent, number][]) => (play: Table['play'], teams: number[]) => void (play.race.board.effects = kinds.map(([kind, i]) => ({ kind, team: teams[i], until: 60 })));
/** The team that moves rolls this from here, on a board with these effects. */
function walk(at: SpaceId, face: number, effects: [LastingEvent, number][], place: Partial<Parameters<typeof setUp>[0]> & { change?: (play: Table['play']) => void } = {}): Table {
  const { change = () => {}, ...rest } = place;
  const base = setUp({ at, face, star: 't7', ...rest });
  const t = base.with((play) => {
    const { pawn } = base.pub.turn!;
    play.race.pawns = play.race.pawns.map((space, p) => (p === pawn ? space : QUIET));
    having(...effects)(play, teamsOf(base));
    change(play);
    play.turn.before = { ...play.turn.before, board: structuredClone(play.race.board), pawns: [...play.race.pawns] };
  });
  t.roll();
  return t;
}

describe('which Event it is', () => {
  it('is one of the region’s three, each as likely as the others (Q393 A)', () => {
    for (const region of ['east', 'west', 'hub'] as const) expect(eventsOf(region)).toHaveLength(3);
    // Everybody has turns left, so nothing is drawn again.
    const met: Record<string, number> = {};
    const n = 900;
    const base = landOn(EVENT_SPACES.west).m.checkpoint().streams;
    expect(base.events.draws).toBe(1);
    for (let i = 0; i < n; i++) {
      const t = landOn(EVENT_SPACES[(['east', 'west', 'hub'] as const)[i % 3]], {}, (s) => void (s.streams.events = { value: 7919 * i, draws: 0 }));
      const { got, spun } = last(t, 'region') as { got: string; spun: string };
      expect(got).toBe(spun);
      met[got] = (met[got] ?? 0) + 1;
    }
    for (const event of Object.keys(EVENTS)) expect(Math.abs(met[event] / (n / 3) - 1 / 3), event).toBeLessThan(0.09);
  }, 30_000);

  it('happens once, and never again after a restart', () => {
    const t = started('toll');
    t.show();
    const back = t.restarted();
    expect(back.play).toEqual(t.play);
    expect(back.m.checkpoint().streams).toEqual(t.m.checkpoint().streams);
    expect(back.events.filter((e) => e.type === 'region')).toHaveLength(1);
  });

  it('is drawn again among those that can still matter, and nothing happens if none can (Q395 A)', () => {
    // The last turn of the match, so no road is walked any more.
    const over = started('market', { round: 20, last: true });
    expect(last(over, 'region')).toMatchObject({ spun: 'market', got: null, effect: null });
    expect([effectsOf(over), coinsOf(over)]).toEqual([[], [15, 15]]);
    expect(over.pub.phase).toBe('handoff');
    // On the platform the prize always can.
    expect(last(started('boost', { round: 20, last: true }), 'region')).toMatchObject({ spun: 'boost', got: 'shared' });
    // With one turn left, a pawn that stands past all of it can’t meet any, and one before the trap can meet that too.
    const late = (space: SpaceId, event: RegionEvent) => {
      const t = landOn(EVENT_SPACES.west, { turn: 39 }).with((play) => void ((play.race.board.effects = []), play.race.pawns.fill(space)));
      return eventMatters(t.play, event);
    };
    expect((['market', 'lucky', 'trap'] as const).map((e) => late('p25', e))).toEqual([false, false, false]);
    expect((['market', 'lucky', 'trap'] as const).map((e) => late('p20', e))).toEqual([true, true, true]);
    // At b only what comes after it.
    expect((['lucky', 'trap'] as const).map((e) => late('b', e))).toEqual([true, true]);
  });

  it('never depends on what is hidden', () => {
    const verdicts = (mine: number[], theirs: number[]) =>
      (['east', 'west', 'hub'] as Region[]).flatMap((region) => {
        const t = landOn(EVENT_SPACES[region], { turn: 38, bags: { 0: mine, 2: theirs } });
        return eventsOf(region).map((e) => eventMatters(t.play, e));
      });
    const plain = verdicts([ITEM.shield], [ITEM.payday]);
    for (const [mine, theirs] of [[ITEM.stride, ITEM.shield], [ITEM.gust, ITEM.doubleDice]]) expect(verdicts([mine], [theirs])).toEqual(plain);
  });
});

describe('how long it lasts', () => {
  it.each<[LastingEvent, number]>([['express', 2], ['closed', 2], ['toll', 6], ['market', 2], ['lucky', 4], ['trap', 4]])('%s: %i trips around the table, through the owner’s own turn', (kind, rounds) => {
    for (const players of [4, 10]) {
      const t = started(kind, { players });
      const { turnId, team } = t.pub.turn!;
      const until = turnId + rounds * t.pub.order.length;
      expect(effectsOf(t)).toEqual([{ kind, team, until }]);
      // It is there on that turn, and gone as the next one begins.
      const at = (turn: number) => {
        let now = t.with((play) => void (play.race.board.effects[0].until = turnId + (turn - until) + 1));
        for (let i = 0; i < 1; i++) now = quietTurn(now);
        return effectsOf(now).length;
      };
      expect([at(until - 1), at(until), at(until + 1)]).toEqual([0, 1, 1]);
    }
  });

  it('the same one again starts afresh for whoever landed, and a third pushes out the oldest of its region', () => {
    const e = (kind: LastingEvent, team: number, until: number): RegionEffect => ({ kind, team, until });
    expect(withEffect([e('toll', 0, 9), e('market', 0, 5)], e('toll', 1, 14))).toEqual([e('market', 0, 5), e('toll', 1, 14)]);
    expect(withEffect([e('toll', 0, 9), e('market', 0, 5), e('closed', 1, 6)], e('express', 1, 7))).toEqual([e('market', 0, 5), e('closed', 1, 6), e('express', 1, 7)]);
    const t = started('lucky', { change: (play, { teams }) => having(['market', 0], ['toll', 1], ['trap', 1])(play, teams) });
    expect(effectsOf(t).map((x) => x.kind)).toEqual(['toll', 'trap', 'lucky']);
    expect(last(t, 'region')).toMatchObject({ dropped: 'market' });
  });
});

it('keeps effects, ends them and charges for them just as the study did', () => {
  const { Regions, routes } = createRequire(import.meta.url)('../docs/round-39/board.cjs');
  let x = 5;
  const next = (n: number) => ((x = (x * 1103515245 + 12345) & 0x7fffffff) >> 8) % n;
  const [LASTING, STEPS] = [(Object.keys(EVENTS) as RegionEvent[]).filter((e) => EVENTS[e].rounds > 0) as LastingEvent[], TRACKS.flatMap((track) => track.slice(1).map((to, i) => [track[i], to]))];
  for (const width of [2, 3, 4, 5]) {
    const study = new Regions(width);
    let effects: RegionEffect[] = [];
    let met = 0;
    for (let turn = 1; turn <= 4000; turn++) {
      study.begin(turn);
      effects = effects.filter((e) => turn <= e.until);
      const team = next(width);
      for (const [from, to] of [STEPS[next(STEPS.length)], ['p58', 'G'], ['b', 'p21']]) {
        if (next(3)) continue;
        const [cash, theirs] = [next(8), chargeOn({ effects }, from, to, team)];
        const said = study.crossing(from, to, team, cash);
        expect(theirs && { reason: theirs.kind, to: theirs.to, amount: Math.min(theirs.coins, cash) }).toEqual(said ?? null);
        met += Number(!!said);
        if (theirs?.kind === 'trap') effects = withoutTrap({ effects }).effects;
      }
      if (!next(4)) {
        const kind = LASTING[next(LASTING.length)];
        const { region, rounds } = EVENTS[kind];
        study.add(region, kind, turn, team);
        effects = withEffect(effects, { kind, team, until: turn + rounds * width });
      }
      for (const region of ['east', 'west'] as const) expect(effects.filter((e) => EVENTS[e.kind].region === region)).toEqual(study[region]);
    }
    expect(met).toBeGreaterThan(200);
  }
  // The roads out of the fork, too.
  const base = { edges: Object.fromEntries(SPACES.map((s) => [s, [...exitsFrom(initialBoard(), s)]])), mask: 0 };
  for (const kinds of [['express'], ['closed'], ['express', 'closed']] as LastingEvent[][]) {
    const board = { ...initialBoard(), effects: kinds.map((kind) => ({ kind, team: 0, until: 9 })) };
    const { edges } = routes(base, kinds.includes('express'), kinds.includes('closed'));
    for (const s of SPACES) expect([...exitsFrom(board, s)].sort(), s).toEqual([...edges[s]].sort());
  }
});

it('what an Event changes appears on the board once the screens have said which one it is', () => {
  const t = started('market');
  const { readyAt, events, pawn } = t.pub.turn!;
  const at = (ms: number) => {
    const play = playbackAt(t.pub, readyAt! - ms);
    return { type: play.event?.type, stops: stopsNow(sceneDuring(play.scene, play.event, play.progress, pawn).board).length - STOPS.length };
  };
  expect(events.at(-1)?.type).toBe('region');
  expect(at(4400)).toEqual({ type: 'region', stops: 0 });
  expect(at(500)).toEqual({ type: 'region', stops: 2 });
});

describe('the fork before the centre', () => {
  it('the express route and the shut gate change the road for walks, previews and distances alike', () => {
    const board = (...kinds: LastingEvent[]) => ({ ...initialBoard(), effects: kinds.map((kind) => ({ kind, team: 0, until: 9 })) });
    const [plain, both, open, shut] = [board(), board('express', 'closed'), board('express'), board('closed')];
    const ways = [plain, open, shut, both].map((b) => [...exitsFrom(b, 'p58')].sort());
    expect(ways[1]).toEqual([...ways[0], 'E'].sort());
    expect(ways[2]).toEqual(ways[0].filter((x) => x !== 'G'));
    expect(ways[3]).toEqual([...ways[2], 'E'].sort());
    for (const b of [plain, open, shut, both])
      for (const from of SPACES) {
        // Somebody can always walk on, and get everywhere.
        expect(exitsFrom(b, from).length).toBeGreaterThan(0);
        for (const to of SPACES) expect(distancesTo(b, to)[from], `${from} to ${to}`).toBeDefined();
      }
    expect(lookAhead(open, 'p58', 'E', 3).spaces[0]).toBe('E');
    expect(distancesTo(open, 'E')['p58']).toBe(1);
    expect(distancesTo(plain, 'E')['p58']).toBeGreaterThan(1);
  });

  it('a walk asks with exactly the roads that are there', () => {
    const options = (...kinds: LastingEvent[]) => {
      const { choice } = walk('p57', 3, kinds.map((k) => [k, 1])).pub;
      return choice?.kind === 'route' ? [choice.from, ...choice.options].join() : null;
    };
    const roads = [options(), options('express'), options('closed'), options('express', 'closed')];
    expect(roads.map((x) => !!x?.includes('E'))).toEqual([false, true, false, true]);
    expect(roads.map((x) => !!x?.includes('G'))).toEqual([!!roads[0], true, false, false]);
  });

  /** From the space before the fork, straight on west. */
  const west = (effects: [LastingEvent, number][], coins: number[], face = 1) => {
    const t = walk('p58', face, effects, { change: (play) => teamsOf(START).forEach((_, i) => (play.ledger.cash[play.opening.order[(play.opening.order.indexOf(currentMove(play).team) + i) % 2]] = coins[i])) });
    if (t.pub.choice?.kind === 'route') t.answer('G');
    return t;
  };
  // G itself is Blue, which pays 3 afterwards.
  it.each([[15, 12, 18], [2, 0, 17], [0, 0, 15], [-4, -4, 15]])('the toll gate: from %i coins to %i, and the owner has %i', (before, after, owner) => {
    const t = west([['toll', 1]], [before, 15]);
    expect(coinsOf(t)).toEqual([after + 3, owner]);
    expect(last(t, 'charge')).toMatchObject({ kind: 'toll', to: teamsOf(t)[1], coins: owner - 15 });
  });

  it('nobody pays at their own gate, on another road, or while the road is shut', () => {
    const own = west([['toll', 0]], [15, 15]);
    expect([coinsOf(own), last(own, 'charge')]).toEqual([[18, 15], undefined]);
    const shut = walk('p58', 1, [['toll', 1], ['closed', 0]]);
    expect([coinsOf(shut)[1], last(shut, 'charge'), shut.events.some((e) => e.type === 'step' && e.to === 'G')]).toEqual([15, undefined, false]);
    const around = walk('p58', 1, [['toll', 1], ['express', 0]]);
    around.answer('E');
    expect(last(around, 'charge')).toBeUndefined();
  });
});

describe('the west road', () => {
  it('the path trap takes up to 4 from the first rival that walks onto it, and is used up', () => {
    for (const [before, after] of [[15, 11], [3, 0], [0, 0], [-2, -2]] as const) {
      const t = walk('b', 2, [['trap', 1]], { cash: before });
      if (t.pub.choice?.kind === 'shop') t.answer('leave');
      const paid = t.play.ledger.entries.filter((e) => e.reason === 'trap');
      expect(paid.map((e) => e.amount)).toEqual(before > 0 ? [before - after] : []);
      expect(last(t, 'charge')).toMatchObject({ kind: 'trap', to: null, coins: Math.max(0, before - after) });
      expect(effectsOf(t)).toEqual([]);
    }
    const own = walk('b', 1, [['trap', 0]]);
    expect([last(own, 'charge'), effectsOf(own).length]).toEqual([undefined, 1]);
  });

  it('going backwards passes no trap, no gate and no market', () => {
    const back = (at: SpaceId, trail: SpaceId[], effects: [LastingEvent, number][]) =>
      walk(at, 2, effects, { change: (play) => ((play.inv.backwards[currentMove(play).pawn] = true), (play.race.trails[currentMove(play).pawn] = trail)) });
    const trap = back('p22', ['p20', 'b', 'p21', 'p22'], [['trap', 1], ['market', 1]]);
    expect(trap.play.race.pawns[trap.pub.turn!.pawn]).toBe('b');
    expect([last(trap, 'charge'), last(trap, 'shop'), effectsOf(trap).length]).toEqual([undefined, undefined, 2]);
  });

  it('the Lucky stretch makes both spaces Lucky for everyone, and no others', () => {
    const board = { ...initialBoard(), effects: [{ kind: 'lucky' as const, team: 0, until: 9 }] };
    expect(SPACES.filter((s) => kindNow(board, s) !== kindNow(initialBoard(), s)).sort()).toEqual(['b', 'p21']);
    for (const owner of [0, 1]) {
      const t = walk('p20', 1, [['lucky', owner]]);
      expect(last(t, 'land')).toMatchObject({ space: 'b', kind: 'lucky' });
      expect(last(t, 'fortune')).toBeDefined();
      expect(t.play.ledger.entries.some((e) => e.reason === 'blue')).toBe(false);
    }
  });

  it('previews name the market, the toll and one trap', () => {
    const board = { ...initialBoard(), effects: (['market', 'trap'] as const).map((kind) => ({ kind, team: 0, until: 9 })) };
    const ahead = lookAhead(board, 'p20', 'b', 2);
    expect(ahead.stops.map((s) => s.id)).toEqual(['market']);
    const path: SpaceId[] = ['p20', 'b', 'p21'];
    expect(chargesOn(board, path, 1)).toEqual([{ kind: 'trap', to: null, coins: REGION_RULES.trap }]);
    expect(chargesOn(board, path, 0)).toEqual([]);
  });
});

describe('the centre platform', () => {
  const riders = (spaces: SpaceId[]): Place => ({ players: 6, change: (play, { teams }) => spaces.forEach((space, i) => (play.race.pawns[2 * teams[1 + (i >> 1)] + (i & 1)] = space)) });
  it('the walkway moves every rider one step at once, and nothing happens where they end', () => {
    const t = started('walkway', riders(['p60', 'bendW', 'bendE', QUIET]));
    const { pawn } = t.pub.turn!;
    const [, one, two] = teamsOf(t);
    const { moves } = last(t, 'warp') as { moves: { pawn: number; to: string }[] };
    expect(new Set(moves.map((m) => m.pawn))).toEqual(new Set([pawn, 2 * one, 2 * one + 1, 2 * two]));
    // Those behind one another all move from where they stood.
    expect(t.play.race.pawns[2 * one]).toBe(exitsFrom(t.play.race.board, 'p60')[0]);
    expect(t.play.race.pawns[2 * one + 1]).toBe(exitsFrom(t.play.race.board, 'bendW')[0]);
    expect(t.play.race.pawns[pawn]).toBe('G');
    expect(t.play.race.pawns[2 * two + 1]).toBe(QUIET);
    expect([coinsOf(t), t.pub.choice, t.pub.phase]).toEqual([[15, 15, 15], null, 'handoff']);
  });

  it('whoever it takes to the star may buy it only as a turn of its own begins (Q252)', () => {
    const t = started('walkway', { star: 'G', coins: [40, 40] });
    expect(t.play.race.pawns[t.pub.turn!.pawn]).toBe('G');
    expect(starsOf(t)).toEqual([0, 0]);
    expect(t.pub.choice).toBeNull();
    expect(t.play.race.star.waiting).toEqual([t.pub.turn!.pawn]);
  });

  it('the boost gives riders that move again 2 more steps', () => {
    const t = started('boost', riders(['p60', QUIET]));
    const { pawn } = t.pub.turn!;
    const rider = 2 * teamsOf(t)[1];
    expect(last(t, 'boosted')).toMatchObject({ steps: 2 });
    expect(t.play.inv.bonus.map((n, p) => (n ? p : -1)).filter((p) => p >= 0).sort()).toEqual([pawn, rider].sort());
    // With one turn left only that pawn can use it.
    const late = started('boost', { turn: 39, change: (play, { teams }) => [0, 1].forEach((i) => (play.race.pawns[2 * teams[1] + i] = 'p60')) });
    expect(last(late, 'region')).toMatchObject({ got: 'boost' });
    expect((last(late, 'boosted') as { pawns: number[] }).pawns).toHaveLength(1);
  });

  it('the shared prize is 12 coins for all teams there, once each, with the rest for the team that landed', () => {
    const paid = (place: Place) => coinsOf(started('shared', place)).map((n) => n - 15);
    expect(paid({})).toEqual([12, 0]);
    expect(paid(riders(['p60', 'bendW']))).toEqual([6, 6, 0]);
    expect(paid(riders(['p60', 'bendW', 'bendE']))).toEqual([4, 4, 4]);
    expect(paid({ players: 10, change: (play, { teams }) => teams.slice(1).forEach((x) => (play.race.pawns[2 * x] = 'p60')) })).toEqual([4, 2, 2, 2, 2]);
  });
});

it('all of them can run together, and a long turn meets each in its order', () => {
  // Lucky at b: another roll of 3 goes on over the trap and past the West shop.
  const base = setUp({ at: 'p20', face: 1, star: 't7', cash: 30 });
  const teams = teamsOf(base);
  let t = base.with((play) => {
    play.race.pawns = play.race.pawns.map((s, p) => (p === base.pub.turn!.pawn ? s : QUIET));
    having(['lucky', 0], ['trap', 1], ['toll', 1], ['express', 0])(play, teams);
  });
  t = spinning(t, 'roll');
  t.roll();
  expect(t.pub).toMatchObject({ phase: 'awaitRoll', turn: { again: true } });
  const again = t.with((_, s) => void (s.streams.extraRoll = { value: 0, draws: 0 }));
  again.roll();
  expect(again.events.map((e) => e.type)).toContain('charge');
  expect(effectsOf(again).map((e) => e.kind)).toEqual(['lucky', 'toll', 'express']);
});

it('never says too early that an Event can’t matter: nobody ever meets one that was ruled out', () => {
  oftenAgain();
  let [ruledOut, met] = [0, 0];
  let x = 5;
  const int = (n: number) => ((x = (x * 1103515245 + 12345) & 0x7fffffff) >> 8) % n;
  const bases = [17, 18, 19, 20].flatMap((round) => [1, 2, 3].map((i) => landOn(EVENT_SPACES.west, { players: 6, round, turn: (round - 1) * 3 + i })));
  for (let i = 0; i < 300; i++) {
    const base = bases[int(bases.length)].with((play) => {
      play.race.board.effects = [];
      play.race.board.bridgeReversed = !int(3);
      play.race.pawns = play.race.pawns.map(() => SPACES[int(SPACES.length)]);
      play.race.trails = play.race.pawns.map((s) => [s]);
      play.inv.bonus = play.inv.bonus.map(() => (int(4) ? 0 : int(7) - 3));
      play.inv.backwards = play.inv.backwards.map(() => !int(10));
      if (!int(3)) play.inv.bags[int(6)].push({ uid: ++play.inv.made, id: 1 + int(24), since: 1 });
    });
    for (const kind of ['express', 'closed', 'toll', 'market', 'lucky', 'trap'] as const) {
      const matters = eventMatters(base.play, kind);
      if (matters && int(6)) continue;
      const { team, turnId } = base.pub.turn!;
      const t = base.with((play, s) => {
        play.race.board.effects = [{ kind, team, until: turnId + 3 * EVENTS[kind].rounds }];
        play.turn.before = { ...play.turn.before, board: structuredClone(play.race.board), pawns: [...play.race.pawns] };
        s.streams = { dice: { value: int(1e6), draws: 0 }, fortune: { value: int(1e6), draws: 0 } };
      });
      let used = false;
      anything(t, int(1e6), ({ pub }) => {
        const { turn, board } = pub;
        if (!turn || turn.turnId === turnId || !board!.effects.some((e) => e.kind === kind && e.team === team && e.until === turnId + 3 * EVENTS[kind].rounds)) return;
        // Another Event of the same kind replaces it, and one that lands there is not this one.
        used ||= turn.events.some((e) => (e.type === 'charge' && e.kind === kind) || (e.type === 'shop' && e.shop === 'market' && kind === 'market') || (e.type === 'land' && e.kind === 'lucky' && LUCKY_STRETCH.includes(e.space) && kind === 'lucky'));
        used ||= (kind === 'express' || kind === 'closed') && turn.events.some((e, n) => e.type === 'step' && (e.to === 'G' || e.to === 'E') && stepBefore(turn.events, n) === 'p58');
      });
      if (matters) met += Number(used);
      else {
        ruledOut++;
        expect(used, `case ${i}: ${kind}`).toBe(false);
      }
    }
  }
  expect([ruledOut > 100, met > 5]).toEqual([true, true]);
}, 60_000);
const stepBefore = (events: TurnEvent[], n: number) => (events.slice(0, n).filter((e) => e.type === 'step').at(-1) as { to: SpaceId } | undefined)?.to;

it.each(ROSTERS)('every Event works for %i players (trio: %s)', (players, trio) => {
  for (const event of Object.keys(EVENTS) as RegionEvent[]) {
    const t = started(event, { players, trio });
    expect(last(t, 'region')).toMatchObject({ got: event });
    t.show();
    while (t.pub.phase !== 'handoff') t.step();
    t.show();
    expect(t.restarted().play).toEqual(t.play);
  }
}, 30_000);
