import { createRequire } from 'node:module';
import { afterAll, beforeAll, describe, expect, it, onTestFinished, vi } from 'vitest';
import { towardsStar } from '../scripts/steer';
import { MatchEngine, type MatchInput, type MatchState } from '../src/engine/match';
import { gameStream, planGames, settleGame } from '../src/engine/foundation/games';
import { openLedger } from '../src/engine/foundation/ledger';
import { rollOpening } from '../src/engine/foundation/schedule';
import { stream, type StreamState } from '../src/engine/foundation/streams';
import { simulateGame } from '../src/engine/simulatedGames';
import { distancesTo, exitsFrom, kindOf, LEVERS, SPACES, STAR_SITES, START, type SpaceId } from '../src/shared/board';
import { choiceId as idOf } from '../src/engine/play';
import { MATCH_RULES } from '../src/shared/match';
import type { TurnEvent } from '../src/shared/turnEvents';
import { answersTo, into, kinds, ROSTERS, setUp, Table, valueFor } from './table';

const require = createRequire(import.meta.url);
const study = require('../docs/round-39/historical.cjs')(40);
const { run } = require('../docs/round-39/match.cjs');
const { scheduleGames } = require('../docs/round-39/competition.cjs');

/** That study only moves pawns, so while it is replayed the Boss, the Trickster, Chance, the wheels and the Events leave everything where it is. */
const still = vi.hoisted(() => ({ on: false }));
vi.mock('../src/engine/boss', async (real) => {
  const boss = await real<typeof import('../src/engine/boss')>();
  return { ...boss, startBoss: (...a: Parameters<typeof boss.startBoss>) => (still.on ? undefined : boss.startBoss(...a)) };
});
vi.mock('../src/engine/trickster', async (real) => {
  const trickster = await real<typeof import('../src/engine/trickster')>();
  return { ...trickster, startTrickster: (...a: Parameters<typeof trickster.startTrickster>) => (still.on ? undefined : trickster.startTrickster(...a)) };
});
vi.mock('../src/engine/chance', async (real) => {
  const chance = await real<typeof import('../src/engine/chance')>();
  return { ...chance, startChance: (...a: Parameters<typeof chance.startChance>) => (still.on ? undefined : chance.startChance(...a)) };
});
vi.mock('../src/engine/fortune', async (real) => {
  const fortune = await real<typeof import('../src/engine/fortune')>();
  return { ...fortune, spinFortune: (...a: Parameters<typeof fortune.spinFortune>) => (still.on ? undefined : fortune.spinFortune(...a)) };
});
vi.mock('../src/engine/regions', async (real) => {
  const regions = await real<typeof import('../src/engine/regions')>();
  return { ...regions, startEvent: (...a: Parameters<typeof regions.startEvent>) => (still.on ? undefined : regions.startEvent(...a)) };
});

describe('the live match against the verified study', () => {
  beforeAll(() => void (still.on = true));
  afterAll(() => void (still.on = false));
  /** Makes the study's own choices on the phones, with wallets too full to matter, and compares every turn. */
  function replay(players: number, trio: boolean, seed: number) {
    const theirs = run({ players, trio, rounds: 40, seed, regional: false });
    let t = Table.open(players, { trio, seed });
    t = t.with((play) => play.ledger.cash.fill(1_000_000));
    t.m.onSave = null;
    const pulls = new Map<string, boolean>(theirs.record.inputs.map((i: any) => [String(i.key), i.accept]));
    const place = (space: SpaceId) => {
      for (let q = 0; q < t.pub.board!.quarter; q++) space = study.rotateSpace(space, q % 2);
      return space;
    };
    for (let turn = 1; turn < theirs.frames.length; turn++) {
      const f = theirs.frames[turn];
      const label = `${players}${trio ? ' trio' : ''} seed ${seed} turn ${turn}`;
      expect([t.pub.turn!.turnId, t.pub.turn!.team, t.pub.turn!.pawn], label).toEqual([turn, f.owner, f.p]);
      const checks = [...f.starChecks];
      while (t.pub.turn && ['awaitRoll', 'choice'].includes(t.pub.phase)) {
        const { choice, turn: now } = t.pub;
        const walked = now!.events.filter((e) => e.type === 'step').length;
        // The study adds item and event effects to some rolls, so take its distance rather than the die's.
        if (!choice) t = withRoll(t, f.path.length - 1);
        else if (choice.kind === 'route') t.answer(choice.options.find((s) => place(s) === f.path[walked + 1])!);
        else if (choice.kind === 'lever') t.answer(pulls.get(String(turn * 20 + walked)) ? 'pull' : 'pass');
        else if (choice.kind !== 'star') t.answer(towardsStar(t.pub));
        else {
          const check = checks.shift();
          expect(check, label).toMatchObject({ step: walked, activation: t.play.race.star.activation });
          t.answer(check.activation < (checks[0]?.activation ?? f.activation) ? 'buy' : 'pass');
        }
      }
      expect(checks, label).toEqual([]);
      const s = t.pub;
      expect({ pos: s.teams.flatMap((x) => x.pawns.map((p) => place(p.space))), now: place(s.star!.site), preview: s.star!.next && place(s.star!.next), quarter: s.board!.quarter }, label).toEqual({
        pos: f.pos,
        now: f.now,
        preview: f.preview,
        quarter: f.quarter,
      });
      expect(t.play.race.star.activation, label).toBe(f.activation);
      t.step();
      if (t.pub.phase === 'scheduledGame') t.step();
    }
    expect(t.pub.phase).toBe('finished');
    expect(t.m.checkpoint().streams.stars).toEqual(theirs.record.streams.stars);
  }
  /** Rolls `steps`. The study's item effects can carry a pawn further than one die, so borrow a bigger one. */
  function withRoll(t: Table, steps: number): Table {
    const sides = MATCH_RULES.dieSides;
    MATCH_RULES.dieSides = 30;
    try {
      const again = t.with((_, s) => (s.streams.dice = { value: valueFor(steps, 30), draws: 0 }));
      again.m.onSave = null;
      again.roll();
      return again;
    } finally {
      MATCH_RULES.dieSides = sides;
    }
  }

  it.each(ROSTERS)('%i players (trio: %s)', (players, trio) => {
    for (let seed = 1; seed <= 3; seed++) replay(players, trio, seed);
  }, 30_000);
});

describe('settling a move', () => {
  it('asks at every fork, takes only a road that is there, and keeps the steps', () => {
    // p46 leads to fork A.
    const t = setUp({ at: START, face: 5 });
    t.roll();
    expect(t.pub).toMatchObject({ phase: 'choice', choice: { kind: 'route', from: 'A', options: ['p16', 'p47'] }, turn: { stepsLeft: 3 } });
    t.show();
    const before = t.m.checkpoint();
    const id = idOf(t.play);
    for (const option of ['p46', 'A', 'start', 'p17', 'buy', '', undefined])
      expect(t.try(t.mover, { type: 'answer', choiceId: id, option })).toEqual({ ok: false, error: 'invalid_option' });
    expect(t.m.checkpoint()).toEqual(before);
    expect(t.m.tick(t.m.clock + 3_600_000)).toBe(false);
    t.answer('p47');
    expect(t.pub).toMatchObject({ phase: 'handoff', turn: { stepsLeft: 0 } });
    expect(t.events.flatMap((e) => (e.type === 'step' ? [e.to] : []))).toEqual(['p46', 'A', 'p47', 'a', 'p49']);
    expect(t.try(t.mover, { type: 'answer', choiceId: id, option: 'p16' })).toEqual({ ok: false, error: 'stale' });
  });

  it.each([
    { cash: 15, wants: 'choice' },
    { cash: 14, wants: 'choice' },
    { cash: 12, wants: 'choice' },
    { cash: 11, wants: 'handoff' },
  ])('landing on a star pays Blue first ($cash coins)', ({ cash, wants }) => {
    const site = STAR_SITES.find((s) => kindOf(s) === 'blue' && s.startsWith('t'))!;
    const t = setUp({ at: into(site), face: 1, star: site, cash });
    t.roll();
    expect(t.pub.phase).toBe(wants);
    expect(t.pub.teams[t.pub.turn!.team].coins).toBe(cash + 3);
    if (wants === 'choice') {
      t.answer('buy');
      expect(t.pub.teams[t.pub.turn!.team]).toMatchObject({ coins: cash + 3 - 15, stars: 1 });
      expect(kinds(t.events)).toEqual(expect.arrayContaining(['roll', 'step', 'land', 'star bought']));
      expect(t.events.filter((e) => e.type === 'land')).toHaveLength(1);
    } else expect(kinds(t.events)).toContain('star short');
  });

  it.each([{ cash: 15, offered: true }, { cash: 14, offered: false }])('passing a star pays nothing first ($cash coins)', ({ cash, offered }) => {
    const t = setUp({ at: into('t7'), face: 2, star: 't7', cash });
    t.roll();
    expect(t.pub.choice?.kind === 'star').toBe(offered);
    if (!offered) return expect(kinds(t.events)).toContain('star short');
    expect(t.pub.turn!.stepsLeft).toBe(1);
    t.answer('pass');
    expect(t.pub).toMatchObject({ phase: 'handoff', star: { site: 't7', price: 15 } });
    expect(kinds(t.events).filter((k) => k !== 'preview')).toEqual(['roll', 'step', 'star passed', 'step', 'land']);
  });

  it('Blue and Red double in the last six rounds, and Red never causes debt', () => {
    for (const [round, coins] of [[14, 3], [15, 6]] as const) {
      const blue = setUp({ at: START, face: 1, round });
      expect(blue.pub.doubled).toBe(round === 15);
      blue.roll();
      expect(blue.events.at(-1)).toEqual({ type: 'land', space: 'p46', kind: 'blue', coins, item: null });
      const red = setUp({ at: into('p31'), face: 1, round, cash: 4 });
      red.roll();
      if (red.pub.choice) red.answer('p31');
      expect(red.events.at(-1)).toEqual({ type: 'land', space: 'p31', kind: 'red', coins: -Math.min(4, coins), item: null });
      expect(red.pub.teams[red.pub.turn!.team].coins).toBe(4 - Math.min(4, coins));
    }
  });

  it('landing on any of the 84 spaces does what its kind promises', () => {
    const seen: Record<string, number> = {};
    for (const space of SPACES) {
      const t = setUp({ at: into(space), face: 1, cash: 20, star: space === 't7' ? 't0' : 't7' });
      t.roll();
      // The way to p29 leads past the casino, where it takes a bet to get on.
      while (t.pub.choice && !t.events.some((e) => e.type === 'land')) {
        const { kind } = t.pub.choice;
        if (kind === 'route') t.answer(space);
        else if (kind === 'shop') t.answer('leave');
        else if (kind === 'lever') t.answer('pass');
        else t.step();
      }
      const kind = kindOf(space);
      const from = t.events.findIndex((e) => e.type === 'land');
      const coins = { blue: 3, red: -3 }[kind as string] ?? 0;
      expect(t.events[from], space).toEqual({ type: 'land', space, kind, coins, item: null });
      const [next] = t.events.slice(from + 1);
      const begun: Record<string, unknown> = {
        blue: !next,
        red: !next,
        item: t.pub.choice?.kind === 'item',
        duel: t.play.contests.at(-1)?.type === 'duel',
        solo: t.play.contests.at(-1)?.type === 'solo',
        boss: !!t.play.boss,
        trickster: next?.type === 'trickster',
        chance: t.pub.choice?.kind === 'reel',
        lucky: next?.type === 'fortune' && next.luck === 'lucky',
        unlucky: next?.type === 'fortune' && next.luck === 'unlucky',
        event: next?.type === 'region',
      };
      expect(begun[kind], `${space} is ${kind}`).toBe(true);
      seen[kind] = (seen[kind] ?? 0) + 1;
    }
    expect(seen).toEqual({ blue: 51, red: 10, lucky: 5, unlucky: 3, item: 4, event: 3, duel: 2, chance: 2, boss: 1, trickster: 1, solo: 2 });
  });
});

/** The team that moves second has a pawn on t0 when the star arrives there. */
const waiting = (cash: number, change: (play: NonNullable<MatchState['play']>) => void = () => {}) => {
  const t = setUp({ at: START, face: 1, cash });
  return t.with((play) => {
    const pawn = play.opening.teams[play.opening.order[1]].pawns[0];
    Object.assign(play.race.star, { site: 't0', activation: 3, waiting: [pawn] });
    play.race.pawns[pawn] = 't0';
    change(play);
  });
};

describe('early arrivals', () => {
  it('may buy before rolling, without landing again', () => {
    const t = waiting(20);
    t.step();
    t.step();
    expect(t.pub).toMatchObject({ phase: 'choice', choice: { kind: 'star', price: 15 }, turn: { roll: null, before: { pawns: expect.arrayContaining(['t0']) } } });
    t.answer('buy');
    expect(kinds(t.events).filter((k) => k !== 'preview')).toEqual(['star bought']);
    expect(t.pub).toMatchObject({ phase: 'awaitRoll', star: { site: 't5', price: 17 } });
    expect(t.pub.teams[t.pub.turn!.team]).toMatchObject({ coins: 5, stars: 1 });
  });

  it('is offered once, and passing lets the turn go on', () => {
    const t = waiting(20);
    t.step();
    t.step();
    t.answer('pass');
    expect(t.pub.phase).toBe('awaitRoll');
    expect(t.play.race.star.waiting).toEqual([]);
  });

  it('is not offered when the team cannot pay, or once the star has gone', () => {
    const poor = waiting(14);
    poor.step();
    poor.step();
    expect(poor.pub.phase).toBe('awaitRoll');
    expect(kinds(poor.events)).toEqual(['star short']);
    // The first team reaches t0 and buys it before the waiting pawn's turn.
    const beaten = waiting(20, (play) => (play.race.pawns[play.opening.teams[play.opening.order[0]].pawns[0]] = into('t0')));
    beaten.step();
    beaten.answer('buy');
    beaten.step();
    expect(beaten.pub).toMatchObject({ phase: 'awaitRoll', star: { site: 't5', price: 17 } });
    expect(beaten.events).toEqual([]);
  });
});

describe('levers', () => {
  it('stops at a lever, turns the platform once, locks it for everyone and keeps the steps', () => {
    // Two steps on is an Event space, where the last step would end. This is about the lever, so nothing may happen there.
    still.on = true;
    onTestFinished(() => void (still.on = false));
    const t = setUp({ at: 'p16', face: 3, star: 't7' }).with((play) => (play.race.pawns[3 - play.opening.teams[play.opening.order[0]].pawns[0]] = 'p60'));
    t.roll();
    expect(t.pub).toMatchObject({ choice: { kind: 'lever', lever: 'platform', options: ['pull', 'pass'] }, turn: { stepsLeft: 2 } });
    const choiceId = idOf(t.play);
    t.answer('pull');
    expect(t.pub.board).toEqual({ quarter: 1, bridgeReversed: false, locked: ['platform'], effects: [] });
    expect(t.try(t.mover, { type: 'answer', choiceId, option: 'pull' })).toEqual({ ok: false, error: 'stale' });
    expect(t.pub.phase).toBe('handoff');
    expect(t.events.flatMap((e) => (e.type === 'step' ? [e.to] : []))).toEqual(['p17', 't2', 'p19']);
    // The same lever is passed without a question for the rest of the round, then works again.
    const locked = t.with((play) => (play.race.pawns[play.opening.teams[play.opening.order[1]].pawns[0]] = 'p16'));
    locked.step();
    locked.roll();
    expect(locked.pub.choice?.kind).not.toBe('lever');
    while (locked.pub.round === 1) locked.step();
    expect(locked.pub.board!.locked).toEqual([]);
    expect(locked.pub.board!.quarter).toBe(1);
  });

  it('declining leaves the lever free for the next team', () => {
    const t = setUp({ at: 'p75', face: 1 }).with((play) => {
      for (const team of [0, 1]) play.race.pawns[play.opening.teams[team].pawns[0]] = 'G';
    });
    const pullOrPass = (option: string) => {
      t.roll();
      t.answer('p61');
      expect(t.pub.choice).toMatchObject({ kind: 'lever', lever: 'bridge' });
      t.answer(option);
    };
    // Any roll reaches p61 first, so the die doesn't matter.
    pullOrPass('pass');
    expect(t.pub.board).toMatchObject({ bridgeReversed: false, locked: [] });
    while (t.pub.phase !== 'awaitRoll') t.step();
    pullOrPass('pull');
    expect(t.pub.board).toMatchObject({ bridgeReversed: true, locked: ['bridge'] });
  });

  it('turning the platform under a pawn on the star offers nothing', () => {
    const t = setUp({ at: 'p16', face: 1, star: 'bendW', cash: 50 }).with((play) => (play.race.pawns[play.opening.teams[play.opening.order[1]].pawns[0]] = 'bendW'));
    t.roll();
    t.answer('pull');
    expect(t.pub.phase).toBe('handoff');
    t.step();
    expect(t.pub).toMatchObject({ phase: 'awaitRoll', turn: { events: [] } });
  });
});

describe('missing players at a road or lever (Q371)', () => {
  const at = {
    route: { name: 'a road', place: { at: START, face: 5 }, first: 'p47', second: 'p16' },
    lever: { name: 'a lever', place: { at: 'p16', face: 2 }, first: 'pull', second: 'pass' },
  } as const;
  const rosters = [
    { players: 4, trio: false },
    { players: 7, trio: true },
  ];
  const cases = rosters.flatMap((r) => (['route', 'lever'] as const).map((kind) => ({ ...r, kind })));

  /** The decision is on every screen, and its player has just dropped out. */
  function missing(kind: 'route' | 'lever', { players = 4, trio = false, roll = (t: Table) => t.roll(), place = {} } = {}) {
    // With a trio, take the turn of the team of three.
    const t = setUp({ ...at[kind].place, players, trio, team: trio ? 3 : 2, ...place });
    const missingId = t.mover;
    roll(t);
    t.show();
    expect(t.pub.choice).toMatchObject({ kind, playerId: missingId, cover: false });
    if (t.pub.players.find((p) => p.id === missingId)!.connected) t.m.setPlayerConnected(missingId, false, t.m.clock);
    const { team } = t.pub.turn!;
    const mates = t.pub.teams[team].members.filter((id) => id !== missingId);
    const rivals = t.pub.players.filter((p) => p.team !== team).map((p) => p.id);
    return { t, missingId, mates, rivals, choiceId: idOf(t.play) };
  }
  const answer = (choiceId: string, option: string) => ({ type: 'answer', choiceId, option });
  const allow = (t: Table) => ({ type: 'letTeammateAnswer', decisionId: t.m.decisionId });
  const tryHost = (t: Table, command: object, commandId = `x${t.m.version}${Math.random()}`) => t.m.hostCommand({ commandId, command }, t.m.clock);

  it.each(cases)('waits by default, then takes one answer from a teammate the host allowed ($kind, $players players)', ({ kind, ...roster }) => {
    const { t, missingId, mates, rivals, choiceId } = missing(kind, roster);
    const { first } = at[kind];
    // Nobody gets in, and no amount of time changes that.
    for (const id of [...mates, ...rivals]) expect(t.try(id, answer(choiceId, first))).toEqual({ ok: false, error: 'not_your_choice' });
    expect(tryHost(t, answer(choiceId, first))).toEqual({ ok: false, error: 'unknown_command' });
    expect(t.m.tick(t.m.clock + 3_600_000)).toBe(false);
    expect(t.pub).toMatchObject({ phase: 'choice', waitingFor: [missingId] });

    t.host(allow(t));
    // The host decides who may answer, and still can't answer.
    expect(tryHost(t, answer(choiceId, first))).toEqual({ ok: false, error: 'unknown_command' });
    expect(tryHost(t, { ...allow(t), option: first })).toEqual({ ok: true });
    expect(t.pub.choice).toMatchObject({ kind, cover: true });
    for (const id of rivals) {
      expect(t.m.privateState(id)!.choice).toBeNull();
      expect(t.try(id, answer(choiceId, first))).toEqual({ ok: false, error: 'not_your_choice' });
    }
    for (const id of mates) expect(t.m.privateState(id)).toMatchObject({ choice: { id: choiceId, kind, playerId: missingId }, actions: ['answer'] });
    expect(t.try(mates[0], answer(choiceId, 'nowhere'))).toEqual({ ok: false, error: 'invalid_option' });

    const { turnId, pawn } = t.pub.turn!;
    const { opening } = t.play;
    expect(t.m.playerCommand(mates.at(-1)!, { commandId: 'mate', command: answer(choiceId, first) }, t.m.clock)).toEqual({ ok: true });
    const event = kind === 'route' ? { type: 'route', to: first } : { type: 'lever', lever: 'platform', pulled: true };
    expect(t.events).toContainEqual(event);
    // The turn is still the missing player's, with their pawn, and the rotation hasn't moved.
    expect(t.pub.turn).toMatchObject({ turnId, pawn, activePlayerId: missingId });
    expect(t.play.opening).toEqual(opening);

    // Repeats, stale answers and the other member of a trio change nothing.
    const settled = t.m.checkpoint();
    expect(t.m.playerCommand(mates.at(-1)!, { commandId: 'mate', command: answer(choiceId, first) }, t.m.clock)).toEqual({ ok: true, duplicate: true });
    for (const id of mates) expect(t.try(id, answer(choiceId, at[kind].second))).toEqual({ ok: false, error: 'stale' });
    expect(tryHost(t, { type: 'letTeammateAnswer', decisionId: `TEST/decision/1` })).toEqual({ ok: false, error: 'stale' });
    expect(t.m.checkpoint()).toEqual(settled);
  });

  it.each(['route', 'lever'] as const)('the player who returns in time decides, and the permission is gone (%s)', (kind) => {
    const { t, missingId, mates, choiceId } = missing(kind);
    expect(t.pub.players.find((p) => p.id === missingId)!.connected).toBe(false);
    t.host(allow(t));
    t.m.setPlayerConnected(missingId, true, t.m.clock);
    expect(t.pub.choice!.cover).toBe(false);
    expect(t.m.privateState(mates[0])).toMatchObject({ choice: null, actions: [] });
    expect(t.try(mates[0], answer(choiceId, at[kind].first))).toEqual({ ok: false, error: 'not_your_choice' });
    expect(tryHost(t, allow(t))).toEqual({ ok: false, error: 'player_is_back' });
    // Dropping out again needs a new permission.
    t.m.setPlayerConnected(missingId, false, t.m.clock);
    expect(t.try(mates[0], answer(choiceId, at[kind].first))).toEqual({ ok: false, error: 'not_your_choice' });
    t.m.setPlayerConnected(missingId, true, t.m.clock);
    expect(t.try(missingId, answer(choiceId, at[kind].second))).toEqual({ ok: true });
  });

  it.each(['route', 'lever'] as const)('needs a teammate who is really there (%s)', (kind) => {
    const { t, missingId, mates, choiceId } = missing(kind);
    t.m.setPlayerConnected(mates[0], false, t.m.clock);
    expect(tryHost(t, allow(t))).toEqual({ ok: false, error: 'no_teammate' });
    t.m.setPlayerConnected(mates[0], true, t.m.clock);
    t.host(allow(t));
    // The teammate drops out after getting permission: the match waits, and either of them can still settle it.
    t.m.setPlayerConnected(mates[0], false, t.m.clock);
    expect(t.try(mates[0], answer(choiceId, at[kind].first))).toEqual({ ok: false, error: 'not_your_choice' });
    expect(t.m.tick(t.m.clock + 3_600_000)).toBe(false);
    expect(t.pub.waitingFor).toEqual([missingId]);
    t.m.setPlayerConnected(mates[0], true, t.m.clock);
    expect(t.try(mates[0], answer(choiceId, at[kind].first))).toEqual({ ok: true });
  });

  it.each(['route', 'lever'] as const)('waits for a solo player, however long it takes (%s)', (kind) => {
    const { t, missingId, mates, rivals, choiceId } = missing(kind, { players: 3, place: { team: 1 } });
    expect(mates).toEqual([]);
    expect(tryHost(t, allow(t))).toEqual({ ok: false, error: 'no_teammate' });
    for (const id of rivals) expect(t.try(id, answer(choiceId, at[kind].first))).toEqual({ ok: false, error: 'not_your_choice' });
    expect(t.m.tick(t.m.clock + 3_600_000)).toBe(false);
    t.m.setPlayerConnected(missingId, true, t.m.clock);
    expect(t.try(missingId, answer(choiceId, at[kind].first))).toEqual({ ok: true });
  });

  it('asks again for every decision in the same roll, including after the host rolled for the player (Q367)', () => {
    // Start, p46, fork A, p16, then the lever at p17.
    const { t, missingId, mates } = missing('route', {
      place: { at: START, face: 5 },
      roll: (x) => {
        const { turnId, activePlayerId } = x.pub.turn!;
        x.m.setPlayerConnected(activePlayerId, false, x.m.clock);
        x.host({ type: 'rollFor', turnId, extra: x.pub.turn!.again });
      },
    });
    const road = allow(t);
    t.host(road);
    expect(t.try(mates[0], answer(idOf(t.play), 'p16'))).toEqual({ ok: true });
    expect(t.pub).toMatchObject({ choice: { kind: 'lever', playerId: missingId, cover: false } });
    const lever = idOf(t.play);
    expect(t.try(mates[0], answer(lever, 'pull'))).toEqual({ ok: false, error: 'not_your_choice' });
    expect(tryHost(t, road)).toEqual({ ok: false, error: 'stale' });
    // Even with permission, nobody can answer before the TV has shown the pawn getting there.
    t.host(allow(t));
    expect(t.try(mates[0], answer(lever, 'pull'))).toEqual({ ok: false, error: 'still_moving' });
    t.show();
    expect(t.try(mates[0], answer(lever, 'pull'))).toEqual({ ok: true });
    expect(t.pub).toMatchObject({ phase: 'handoff', board: { quarter: 1, locked: ['platform'] } });
    // The turn then ends by itself, and the teammate still has their own turn next time.
    t.show();
    expect(t.m.tick(t.pub.endsAt!)).toBe(true);
    expect(t.pub.turn!.activePlayerId).not.toBe(missingId);
    while (t.pub.turn?.team !== t.pub.teams.findIndex((x) => x.members.includes(missingId))) t.step();
    expect(t.pub.turn!.activePlayerId).toBe(mates[0]);
  });

  it.each(cases)('a crash keeps a permission for the same decision only, and the host still has to resume ($kind, $players players)', ({ kind, ...roster }) => {
    const { t, missingId, mates, choiceId } = missing(kind, roster);
    const { first } = at[kind];
    const crash = (from: Table) => {
      const back = new Table(new MatchEngine({ roomCode: 'TEST', seed: 1, state: JSON.parse(JSON.stringify(from.m.checkpoint())) }));
      back.m.apply({ kind: 'recovered', now: back.m.clock });
      back.m.setHostConnected(true, back.m.clock);
      for (const p of back.pub.players) if (p.id !== missingId) back.m.setPlayerConnected(p.id, true, back.m.clock);
      return back;
    };
    const before = crash(t);
    expect(tryHost(before, allow(before))).toEqual({ ok: false, error: 'paused' });
    before.host({ type: 'resume' });
    expect(before.try(mates[0], answer(choiceId, first))).toEqual({ ok: false, error: 'not_your_choice' });
    before.host(allow(before));
    expect(before.try(mates[0], answer(choiceId, first))).toEqual({ ok: true });

    t.host(allow(t));
    const allowed = crash(t);
    expect(allowed.pub).toMatchObject({ paused: true, choice: { kind, cover: true } });
    expect(allowed.try(mates[0], answer(choiceId, first))).toEqual({ ok: false, error: 'paused' });
    allowed.host({ type: 'resume' });
    expect(allowed.try(mates[0], answer(choiceId, first))).toEqual({ ok: true });

    t.phone(mates[0], answer(choiceId, first));
    t.show();
    const answered = crash(t);
    answered.host({ type: 'resume' });
    expect(answered.play).toEqual(t.play);
    expect(answered.try(mates[0], answer(choiceId, first))).toMatchObject({ ok: false });
    expect(answered.play.ledger).toEqual(before.play.ledger);
    expect(answered.play.race).toEqual(allowed.play.race);
  });

});

describe('scheduled games', () => {
  it.each(ROSTERS)('match the study: players, winners and prizes for %i (trio: %s)', (players, trio) => {
    for (let seed = 1; seed <= 10; seed++)
      for (const rounds of [1, 10, 40]) {
        const members = rollOpening({ players, trio, seed }, {}).teams.map((t) => [...t.controllers]);
        const book = { members, round: 1, entries: [] as object[], ids: new Set<string>(), post: (e: { id: string }) => book.ids.add(e.id) };
        const { Streams } = require('../docs/round-39/foundation.cjs');
        const theirStreams = new Streams();
        const theirs = scheduleGames(book, rounds, theirStreams.draw.bind(theirStreams), seed, { lab: { waitPriority: true } });
        const streams: StreamState = {};
        const ledger = openLedger(members, 15);
        const attendance = members.flat().map(() => ({ games: 0, last: 0 }));
        const plan = planGames(rounds, gameStream(streams, seed, members, 0));
        for (let round = 1; round <= rounds; round++) {
          book.round = ledger.round = round;
          const finale = round === rounds;
          const mini = theirs({ round, finale });
          const ours = simulateGame(plan[round - 1], { round, members, attendance, seed, streams });
          expect([plan[round - 1].everyone, ours.seats, ours.winners]).toEqual([mini.selection === 'all', mini.people, mini.winners]);
          expect(settleGame(ledger, attendance, { round, finale, ...ours })).toEqual({ teams: mini.teams, coins: mini.coins });
        }
      }
  });

  it('show the result, pay once, and move on by themselves', () => {
    const t = Table.open(5, { rounds: 2 });
    while (t.pub.phase !== 'scheduledGame') t.step();
    const { game, endsAt, teams } = t.pub;
    expect(game).toMatchObject({ round: 1, finale: false, coins: 4, simulated: true });
    expect(endsAt).toBe(t.m.clock + MATCH_RULES.gameResultMs);
    const back = t.restarted();
    expect(back.pub.game).toEqual(game);
    expect(back.pub.teams).toEqual(teams);
    expect(back.m.tick(back.pub.endsAt!)).toBe(true);
    expect(back.pub).toMatchObject({ phase: 'awaitRoll', round: 2, game: null });
    while (back.pub.phase !== 'scheduledGame') back.step();
    expect(back.pub.game).toMatchObject({ finale: true, everyone: true, coins: 6 });
    back.step();
    expect(back.pub.phase).toBe('finished');
  });
});

describe('recovery and secrets', () => {
  it.each(ROSTERS)('a restart at every single moment changes nothing: %i players (trio: %s)', (players, trio) => {
    const t = Table.open(players, { trio, rounds: 3, seed: 25 });
    let n = 0;
    while (t.pub.phase !== 'finished') {
      const { choice } = t.pub;
      const options = answersTo(t);
      const option = options[n % options.length];
      // Once in the middle of showing the move, and once after it.
      const early = t.restarted();
      t.show();
      expect(early.play).toEqual(t.play);
      const back = t.restarted();
      const see = (x: Table) => ({ ...x.pub, version: 0, me: x.pub.players.map((p) => x.m.privateState(p.id)) });
      expect(see(back)).toEqual(see(t));
      back.step(option);
      t.step(option);
      expect(back.play).toEqual(t.play);
      expect(back.m.checkpoint().streams).toEqual(t.m.checkpoint().streams);
      n++;
    }
  }, 20_000);

  // Restarts before and after every step of a turn, so each named moment is interrupted on both sides.
  it.each<[string, () => Table, string[], string[]]>([
    ['a road choice', () => setUp({ at: START, face: 6 }), [], ['roll', 'route', 'step', 'land']],
    ['the platform lever', () => setUp({ at: into(LEVERS.platform), face: 3 }), ['pull'], ['roll', 'step', 'lever', 'step', 'land']],
    ['the bridge lever', () => setUp({ at: into(LEVERS.bridge), face: 3 }), ['pull'], ['roll', 'step', 'lever', 'step', 'land']],
    ['two purchases in one turn', () => setUp({ at: into('t6'), face: 6, star: 't6', next: 'p60', cash: 40 }), ['buy', 'buy'], ['star bought', 'step', 'star bought']],
    ['an early arrival', () => { const t = waiting(20); t.step(); t.step(); return t; }, ['buy'], ['star bought', 'roll', 'step']],
  ])('a restart around %s never repeats or skips anything', (_, start, wanted, order) => {
    const t = start();
    const answers: string[] = [...wanted];
    const { turnId } = t.pub.turn!;
    let events: TurnEvent[] = [];
    const phases = new Set<string>();
    // Through the end of the round: the rest of the turn, the handoff, the other team and the scheduled game.
    for (const { round } = t.pub; t.pub.round === round && t.pub.phase !== 'finished'; ) {
      phases.add(t.pub.phase);
      const { choice } = t.pub;
      const option: string = choice?.kind === 'route' ? (choice.options.includes(LEVERS.bridge) ? LEVERS.bridge : towardsStar(t.pub)) : answersTo(t).includes(answers[0]) ? answers.shift()! : towardsStar(t.pub);
      const back = t.restarted();
      t.show();
      expect(back.play).toEqual(t.play);
      back.step(option);
      t.step(option);
      // The restarted match didn't wait for its screens, so only its clock is behind.
      back.show();
      const { turn, ...rest } = t.play;
      t.show();
      expect(back.play).toEqual({ ...rest, turn: { ...turn, readyAt: null } });
      expect(back.m.checkpoint().streams).toEqual(t.m.checkpoint().streams);
      if (t.pub.turn?.turnId === turnId) events = t.events;
    }
    expect(answers).toEqual([]);
    expect([...phases]).toEqual(expect.arrayContaining(['handoff', 'scheduledGame']));
    // The turn's story, in order, whatever else happened in between.
    let at = -1;
    for (const kind of order) expect((at = kinds(events).indexOf(kind, at + 1)), kind).toBeGreaterThanOrEqual(0);
  });

  it('the queued star, the games to come and the seed never leave the server early', () => {
    let hidden = 0;
    let shown = 0;
    for (const seed of [3, 25, 26]) {
      const t = Table.open(6, { rounds: 25, seed });
      while (t.pub.phase !== 'finished') {
        t.step(t.pub.choice?.kind === 'star' ? 'buy' : t.pub.choice?.kind === 'lever' ? 'pull' : undefined);
        const { race } = t.play;
        const pub = t.pub;
        const near = race.pawns.some((p) => distancesTo(race.board, race.star.site)[p] <= 4);
        if (near) expect(race.star.revealed).toBe(true);
        if (race.star.revealed) {
          shown++;
          expect(pub.star!.next).toBe(race.star.next);
          continue;
        }
        hidden++;
        expect(pub.star!.next).toBeNull();
        // Its space may be mentioned for another reason, so look only where stars are announced.
        const told = pub.turn?.events.flatMap((e) => (e.type === 'star' && e.result === 'bought' ? [e.site] : [])) ?? [];
        const at = kinds(pub.turn?.events ?? []).lastIndexOf('star bought');
        expect(told).not.toContain(race.star.next);
        expect(pub.turn?.events.slice(at + 1).some((e) => e.type === 'preview') ?? false).toBe(false);
        const keys = new Set<string>();
        JSON.stringify([pub, ...pub.players.map((p) => t.m.privateState(p.id))], (k, v) => (keys.add(k), v));
        for (const secret of ['race', 'games', 'attendance', 'waiting', 'trails', 'revealed', 'seed', 'streams', 'activation', 'todo']) expect(keys).not.toContain(secret);
      }
    }
    expect(Math.min(hidden, shown)).toBeGreaterThan(50);
  }, 20_000);
});
