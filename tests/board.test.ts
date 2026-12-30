import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import {
  canPull,
  openRace,
  pullLever,
  sellStar,
  step,
  takeEarlyArrival,
  unlockLevers,
  type Race,
} from '../src/engine/foundation/race';
import { rollOpening, moveAt } from '../src/engine/foundation/schedule';
import { stream, type StreamState } from '../src/engine/foundation/streams';
import {
  afterPull,
  distancesTo,
  exitsFrom,
  initialBoard,
  kindOf,
  LEVERS,
  leverAt,
  lookAhead,
  onPlatform,
  OPENING_STAR_SITES,
  PLATFORM,
  routeName,
  SPACES,
  STAR_SITES,
  START,
  STOPS,
  type BoardState,
  type SpaceId,
} from '../src/shared/board';

// The verified study, read only. Production code never imports it.
const require = createRequire(import.meta.url);
const study = require('../docs/round-39/historical.cjs')(40);
const { run } = require('../docs/round-39/match.cjs');

const boards: BoardState[] = [0, 1, 2, 3].flatMap((quarter) => [false, true].map((bridgeReversed) => ({ quarter, bridgeReversed, locked: [], effects: [] })));
const maskOf = (b: BoardState) => (b.quarter % 2) | (b.bridgeReversed ? 2 : 0);

/**
 * The study names places on the map and moves pawns, stars and types between them when the platform turns. We
 * name physical spaces. This gives the study's name for the place a physical space is in.
 */
function place(space: SpaceId, quarter: number): string {
  for (let q = 0; q < quarter; q++) space = study.rotateSpace(space, q % 2);
  return space;
}

describe('the approved board', () => {
  it('has 84 spaces in the approved allocation', () => {
    expect(new Set(SPACES).size).toBe(84);
    const counts: Record<string, number> = {};
    for (const s of SPACES) counts[kindOf(s)] = (counts[kindOf(s)] ?? 0) + 1;
    expect(counts).toEqual({ blue: 51, red: 10, lucky: 5, unlucky: 3, item: 4, event: 3, duel: 2, chance: 2, boss: 1, trickster: 1, solo: 2 });
    expect(kindOf('p37')).toBe('boss');
    expect([kindOf('p50'), kindOf('p63')]).toEqual(['solo', 'solo']);
    expect(['p19', 'C', 'north'].map(kindOf)).toEqual(['event', 'event', 'event']);
  });

  it.each(boards)('matches the study with the platform at $quarter and the bridge reversed: $bridgeReversed', (board) => {
    const theirs = study.boards[maskOf(board)];
    const at = (s: SpaceId) => place(s, board.quarter);
    expect(new Set(SPACES.map(at)).size).toBe(84);
    for (const s of SPACES) {
      expect(exitsFrom(board, s).map(at).sort(), s).toEqual([...theirs.edges[at(s)]].sort());
      const kind = study.kinds[board.quarter][at(s)];
      expect(kindOf(s), s).toBe(kind === 'trick' ? 'trickster' : kind);
    }
    // Every distance, which also shows that every space can reach every other.
    for (const to of SPACES) {
      const steps = distancesTo(board, to);
      expect(Object.keys(steps)).toHaveLength(84);
      for (const from of SPACES) expect(steps[from]).toBe(theirs.dist[at(from)][at(to)]);
    }
  });

  it('keeps the approved star sites, levers, shops and casino', () => {
    expect(STAR_SITES).toEqual(study.initialSites);
    expect(OPENING_STAR_SITES).toEqual(study.openingSites());
    expect(Object.values(LEVERS)).toEqual(study.levers);
    expect(STOPS.map(({ from, to }) => `${from}>${to}`).sort()).toEqual(study.stops.map((s: { a: string; b: string }) => `${s.a}>${s.b}`).sort());
    // The casino road is exactly one step longer than going past it.
    expect(exitsFrom(initialBoard(), 'p28')).toEqual(['p29', 't3']);
    expect(exitsFrom(initialBoard(), 'p29')).toEqual(['t3']);
  });

  it('the overpass has no turn between its two roads', () => {
    for (const board of boards)
      for (const [road, other] of [
        [['p67', 'p68', 'p69', 'p70'], ['p77', 'p78', 'p79', 'p80']],
        [['p77', 'p78', 'p79', 'p80'], ['p67', 'p68', 'p69', 'p70']],
      ])
        for (const s of road) for (const exit of exitsFrom(board, s)) expect(other).not.toContain(exit);
  });

  it('connections repeat after two pulls and positions after four', () => {
    let board = initialBoard();
    const seen = [board];
    for (let i = 0; i < 4; i++) seen.push((board = { ...afterPull(board, 'platform'), locked: [] }));
    expect(seen[4]).toEqual(seen[0]);
    const roads = (b: BoardState) => SPACES.flatMap((s) => exitsFrom(b, s).map((t) => `${place(s, b.quarter)}>${place(t, b.quarter)}`)).sort();
    expect(roads(seen[2])).toEqual(roads(seen[0]));
    expect(roads(seen[1])).not.toEqual(roads(seen[0]));
    for (const s of PLATFORM) expect(new Set(seen.slice(0, 4).map((b) => `${place(s, b.quarter)}/${b.quarter % 2}`)).size).toBe(4);
  });

  it('names every route out of every fork, differently', () => {
    for (const board of boards)
      for (const s of SPACES) {
        const exits = exitsFrom(board, s);
        if (exits.length < 2) continue;
        const names = exits.map(routeName);
        expect(names).not.toContain('This way');
        expect(new Set(names).size).toBe(exits.length);
        for (const n of names) expect(n).not.toMatch(/\b[pt]\d/);
      }
  });

  it('looks ahead to the next fork or the end of the move', () => {
    const board = initialBoard();
    expect(lookAhead(board, 'A', 'p16', 2)).toEqual({ from: 'A', spaces: ['p16', 'p17'], lands: true, levers: ['platform'], stops: [] });
    expect(lookAhead(board, 'p28', 'p29', 5)).toEqual({ from: 'p28', spaces: ['p29', 't3', 'C'], lands: false, levers: [], stops: [STOPS[3]] });
    expect(lookAhead({ ...board, locked: ['platform'] }, 'A', 'p16', 3).levers).toEqual([]);
  });
});

/** Replays every turn of a Round 39 match, taking its roads, purchases and pulls, and compares after each turn. */
function replayStudy(players: number, trio: boolean, rounds: number, seed: number) {
  const theirs = run({ players, trio, rounds, seed, regional: false });
  const streams: StreamState = {};
  const opening = rollOpening({ players, trio, seed }, streams);
  const race: Race = openRace(opening.order.length * 2, seed, streams);
  const seen = { sales: 0, waiting: 0, platform: 0, bridge: 0, double: 0, previews: 0 };
  const compare = (frame: any, label: string) => {
    const at = (s: SpaceId) => place(s, race.board.quarter);
    expect(
      {
        pos: race.pawns.map(at),
        now: at(race.star.site),
        preview: race.star.revealed ? at(race.star.next) : null,
        activation: race.star.activation,
        mask: maskOf(race.board),
        quarter: race.board.quarter,
        used: Number(race.board.locked.includes('platform')) + 2 * Number(race.board.locked.includes('bridge')),
      },
      label,
    ).toEqual({ pos: frame.pos, now: frame.now, preview: frame.preview, activation: frame.activation, mask: frame.mask, quarter: frame.quarter, used: frame.used });
  };
  compare(theirs.frames[0], 'opening');
  const pulls = new Map<string, boolean>(theirs.record.inputs.map((i: any) => [String(i.key), i.accept]));
  for (let turn = 1; turn < theirs.frames.length; turn++) {
    const f = theirs.frames[turn];
    const label = `${players}${trio ? ' trio' : ''} seed ${seed} turn ${turn}`;
    const move = moveAt(opening, turn);
    expect([move.team, move.pawn, move.seat], label).toEqual([f.owner, f.p, f.player]);
    if (move.team === opening.order[0]) unlockLevers(race);
    const { pawn } = move;
    let bought = 0;
    // One check per star the study offered, in order.
    const checks = [...f.starChecks];
    const buy = (at: number) => {
      const check = checks.shift();
      expect(check, label).toMatchObject({ step: at, activation: race.star.activation });
      const sold = check.activation < (checks[0]?.activation ?? f.activation);
      if (sold) {
        seen.sales++;
        bought++;
        sellStar(race, seed, streams);
      }
    };
    if (takeEarlyArrival(race, pawn)) {
      seen.waiting++;
      buy(0);
    }
    for (let j = 1; j < f.path.length; j++) {
      const exit = exitsFrom(race.board, race.pawns[pawn]).find((s) => place(s, race.board.quarter) === f.path[j]);
      expect(exit, `${label} step ${j}`).toBeDefined();
      const wasShown = race.star.revealed;
      step(race, pawn, exit!);
      if (!wasShown && race.star.revealed) seen.previews++;
      if (race.pawns[pawn] === race.star.site) buy(j);
      const lever = leverAt(race.pawns[pawn]);
      if (lever && canPull(race, lever) && pulls.get(String(turn * 20 + j))) {
        pullLever(race, lever);
        seen[lever]++;
      }
    }
    if (bought > 1) seen.double++;
    expect(checks, label).toEqual([]);
    compare(f, label);
  }
  expect(streams.stars).toEqual(theirs.record.streams.stars);
  return seen;
}

describe('whole matches against the verified study', () => {
  const rosters: [number, boolean][] = [[3, false], [4, false], [5, false], [6, false], [7, false], [7, true], [8, false], [9, false], [9, true], [10, false], [11, false], [11, true]];
  it.each(rosters)('%i players (trio: %s) in 25 matches', (players, trio) => {
    for (let seed = 1; seed <= 20; seed++) replayStudy(players, trio, 40, seed);
    for (let seed = 21; seed <= 25; seed++) replayStudy(players, trio, 10, seed);
  });

  it('those matches include every kind of move', () => {
    const total = { sales: 0, waiting: 0, platform: 0, bridge: 0, double: 0, previews: 0 };
    for (let seed = 1; seed <= 60; seed++) {
      const seen = replayStudy(10, false, 40, seed);
      for (const k of Object.keys(total) as (keyof typeof total)[]) total[k] += seen[k];
    }
    for (const [what, n] of Object.entries(total)) expect(n, what).toBeGreaterThan(0);
  });
});

describe('star and lever rules', () => {
  const race = (change: Partial<Race['star']> = {}, pawns: SpaceId[] = [START, START, START, START]): Race => ({
    board: initialBoard(),
    pawns,
    trails: pawns.map((p) => [p]),
    star: { site: 't0', next: 't5', revealed: false, activation: 1, waiting: [], ...change },
  });

  it('only allows steps along the arrows', () => {
    const r = race();
    for (const s of SPACES.filter((x) => x !== 'p46')) expect(() => step(r, 0, s), s).toThrow('illegal_step');
    step(r, 0, 'p46');
    expect(() => step(r, 0, START)).toThrow('illegal_step');
    expect(r.trails[0]).toEqual([START, 'p46']);
  });

  it('shows the queued star at exactly four steps, by the current roads, until it sells', () => {
    const r = race({ site: 't2' }, ['e', START]);
    expect(distancesTo(r.board, 't2')[START]).toBe(5);
    expect(step(r, 0, 'p44')).toBe(false);
    expect(step(r, 1, 'p46')).toBe(true);
    expect(step(r, 1, 'A')).toBe(false);
    step(r, 1, 'p47');
    step(r, 1, 'a');
    expect(r.star.revealed).toBe(true);
    sellStar(r, 1, {});
    expect(r.star).toMatchObject({ site: 't5', activation: 2 });
  });

  it('a lever that shortens the way can reveal the queued star', () => {
    // From the west rim, E is three steps on and t5 five. Turning the platform changes where the rim leads.
    for (const lever of ['platform', 'bridge'] as const)
      for (const site of STAR_SITES)
        for (const at of SPACES) {
          const r = race({ site, next: STAR_SITES.find((s) => s !== site)! }, [at]);
          const before = distancesTo(r.board, site)[at];
          if (before <= 4) continue;
          const shown = pullLever(r, lever);
          expect(shown).toBe(distancesTo(r.board, site)[at] <= 4);
        }
    const r = race({ site: 't5' }, ['p60']);
    expect(distancesTo(r.board, 't5')[r.pawns[0]]).toBeGreaterThan(4);
    expect(pullLever(r, 'platform')).toBe(true);
  });

  it('a platform turn carries riders and both stars, and grants no purchase', () => {
    const r = race({ site: 'p60', next: 'bendW', revealed: true }, ['p60', 'bendW', START]);
    pullLever(r, 'platform');
    expect(r.pawns).toEqual(['p60', 'bendW', START]);
    expect(place(r.star.site, r.board.quarter)).toBe('south');
    expect(r.pawns.filter(onPlatform).map((_, p) => takeEarlyArrival(r, p))).toEqual([false, false]);
    expect(() => pullLever(r, 'platform')).toThrow('lever_locked');
    pullLever(r, 'bridge');
    unlockLevers(r);
    expect(canPull(r, 'platform') && canPull(r, 'bridge')).toBe(true);
  });

  it('an early arrival needs the same star, the same place, and works once', () => {
    const r = race({ next: 't5' }, ['t5', 't5', START]);
    sellStar(r, 1, {});
    expect(r.star.waiting).toEqual([0, 1]);
    expect([takeEarlyArrival(r, 2), takeEarlyArrival(r, 0), takeEarlyArrival(r, 0)]).toEqual([false, true, false]);
    step(r, 1, 'p52');
    expect(takeEarlyArrival(r, 1)).toBe(false);
    const again = race({ next: 't5' }, ['t5', START]);
    sellStar(again, 1, {});
    sellStar(again, 1, {});
    expect(takeEarlyArrival(again, 0)).toBe(false);
  });

  it('never queues the star that just sold or the one on show', () => {
    const streams: StreamState = {};
    const r = openRace(4, 7, streams);
    for (let i = 0; i < 500; i++) {
      const sold = r.star.site;
      sellStar(r, 7, streams);
      expect([sold, r.star.site]).not.toContain(r.star.next);
      expect(r.star.site).not.toBe(sold);
    }
    expect(stream(streams, 'stars', 0)).toBeTypeOf('function');
    expect(streams.stars.draws).toBe(502);
  });
});
