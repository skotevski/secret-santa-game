import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { towardsStar } from '../scripts/steer';
import { MatchEngine, type MatchInput, type MatchState } from '../src/engine/match';
import { gameStream, planGames, settleGame } from '../src/engine/foundation/games';
import { openLedger } from '../src/engine/foundation/ledger';
import { rollOpening } from '../src/engine/foundation/schedule';
import { stream, type StreamState } from '../src/engine/foundation/streams';
import { simulateGame } from '../src/engine/simulatedGames';
import { distancesTo, exitsFrom, kindOf, LEVERS, SPACES, STAR_SITES, START, type SpaceId } from '../src/shared/board';
import { MATCH_RULES } from '../src/shared/match';
import type { TurnEvent } from '../src/shared/turnEvents';

const require = createRequire(import.meta.url);
const study = require('../docs/round-39/historical.cjs')(40);
const { run } = require('../docs/round-39/match.cjs');
const { scheduleGames } = require('../docs/round-39/competition.cjs');

const ROSTERS: [number, boolean][] = [[3, false], [4, false], [5, false], [6, false], [7, false], [7, true], [8, false], [9, false], [9, true], [10, false]];

/** One match in memory, with every accepted input kept as a journal would. */
class Table {
  private ids = 0;
  saved: { input: MatchInput; after: MatchState }[] = [];
  constructor(readonly m: MatchEngine) {
    m.onSave = (input, after) => void this.saved.push(structuredClone({ input, after }));
  }
  static open(players = 4, { trio = false, rounds = 40, seed = 1 } = {}): Table {
    const t = new Table(new MatchEngine({ roomCode: 'TEST', seed }));
    t.m.setHostConnected(true, 1);
    for (let i = 1; i <= players; i++) t.m.addPlayer(`P${i}`, 1, `t${i}`);
    t.host({ type: 'setMatch', settings: { trio, length: 'custom', customRounds: rounds } });
    const { drawId } = t.pub;
    t.host({ type: 'startDraw', drawId });
    for (let spin = 1; spin <= players; spin++) t.host({ type: 'spin', drawId, spin });
    t.host({ type: 'startIntro', drawId });
    t.host({ type: 'startOpening' });
    while (t.pub.phase === 'opening') {
      const id = t.pub.waitingFor[0];
      t.phone(id, { type: 'openingRoll', die: t.m.privateState(id)!.openingDie });
    }
    t.host({ type: 'startRounds' });
    return t;
  }
  /** The same match with its saved state changed, to set up a situation directly. */
  with(change: (play: NonNullable<MatchState['play']>, s: MatchState) => void): Table {
    const state = this.m.checkpoint();
    change(state.play!, state);
    return new Table(new MatchEngine({ roomCode: 'TEST', seed: state.seed, state }));
  }
  /** As after a crash: reloaded from text, everyone back, and the host has confirmed. */
  restarted(): Table {
    const t = new Table(new MatchEngine({ roomCode: 'TEST', seed: 1, state: JSON.parse(JSON.stringify(this.m.checkpoint())) }));
    t.m.apply({ kind: 'recovered', now: t.m.clock });
    t.m.setHostConnected(true, t.m.clock);
    for (const p of t.pub.players) t.m.setPlayerConnected(p.id, true, t.m.clock);
    expect(t.pub).toMatchObject({ paused: true, pauseReason: 'recovered' });
    t.host({ type: 'resume' });
    return t;
  }
  get pub() {
    return this.m.publicState();
  }
  get play() {
    return this.m.checkpoint().play!;
  }
  get mover() {
    return this.pub.turn!.activePlayerId;
  }
  get events(): TurnEvent[] {
    return this.pub.turn!.events;
  }
  host(command: object) {
    expect(this.m.hostCommand({ commandId: `h${++this.ids}/${this.m.version}`, command }, this.m.clock)).toEqual({ ok: true });
  }
  try(id: string, command: object) {
    return this.m.playerCommand(id, { commandId: `c${++this.ids}/${this.m.version}`, command }, this.m.clock);
  }
  phone(id: string, command: object) {
    expect(this.try(id, command)).toEqual({ ok: true });
  }
  roll() {
    this.phone(this.mover, { type: 'roll', turnId: this.pub.turn!.turnId });
  }
  answer(option: string) {
    this.phone(this.pub.choice!.playerId, { type: 'answer', choiceId: this.play.choice!.id, option });
  }
  /** The next obvious step. */
  step(option = towardsStar(this.pub)) {
    const { phase, turn, round } = this.pub;
    if (phase === 'scheduledGame') this.host({ type: 'finishRound', round });
    else if (phase === 'choice') this.answer(option);
    else if (phase === 'awaitRoll') this.roll();
    else this.phone(this.mover, { type: 'endTurn', turnId: turn!.turnId });
  }
}

/** A position of the dice sequence that shows `face` next. */
function valueFor(face: number, sides: number): number {
  for (let value = 0; ; value++) if (1 + Math.floor(stream({ dice: { value, draws: 0 } }, 'dice', 0)() * sides) === face) return value;
}

/** Puts the pawn that moves next on `at`, with the star on `star`, and makes the dice show `face`. */
function setUp({ at, face, star = 'p60', next = 't5', cash = 15, board = {}, round = 1, players = 4 }: { at: SpaceId; face: number; star?: SpaceId; next?: SpaceId; cash?: number; board?: object; round?: number; players?: number }): Table {
  const base = Table.open(players, { rounds: 20 });
  while (base.pub.round < round) base.step();
  return base.with((play, s) => {
    const { pawn } = base.pub.turn!;
    play.race.pawns[pawn] = at;
    play.turn.from = at;
    Object.assign(play.race.board, board);
    Object.assign(play.race.star, { site: star, next, revealed: false, waiting: [] });
    play.price = 15;
    play.ledger.cash.fill(cash);
    s.streams.dice = { value: valueFor(face, 6), draws: 0 };
  });
}

const kinds = (events: TurnEvent[]) => events.map((e) => (e.type === 'star' ? `star ${e.result}` : e.type));

describe('the live match against the verified study', () => {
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
    const before = t.m.checkpoint();
    const { id } = t.play.choice!;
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
    const t = setUp({ at: into('t0'), face: 2, star: 't0', cash });
    t.roll();
    expect(t.pub.choice?.kind === 'star').toBe(offered);
    if (!offered) return expect(kinds(t.events)).toContain('star short');
    expect(t.pub.turn!.stepsLeft).toBe(1);
    t.answer('pass');
    expect(t.pub).toMatchObject({ phase: 'handoff', star: { site: 't0', price: 15 } });
    expect(kinds(t.events).filter((k) => k !== 'preview')).toEqual(['roll', 'step', 'star passed', 'step', 'land']);
  });

  it('Blue and Red double in the last six rounds, and Red never causes debt', () => {
    for (const [round, coins] of [[14, 3], [15, 6]] as const) {
      const blue = setUp({ at: START, face: 1, round });
      expect(blue.pub.doubled).toBe(round === 15);
      blue.roll();
      expect(blue.events.at(-1)).toEqual({ type: 'land', space: 'p46', kind: 'blue', coins });
      const red = setUp({ at: into('p31'), face: 1, round, cash: 4 });
      red.roll();
      if (red.pub.choice) red.answer('p31');
      expect(red.events.at(-1)).toEqual({ type: 'land', space: 'p31', kind: 'red', coins: -Math.min(4, coins) });
      expect(red.pub.teams[red.pub.turn!.team].coins).toBe(4 - Math.min(4, coins));
    }
  });

  it('spaces for later stages do nothing yet', () => {
    for (const space of SPACES.filter((s) => !['blue', 'red'].includes(kindOf(s)))) {
      const t = setUp({ at: into(space), face: 1 });
      t.roll();
      if (t.pub.choice?.kind === 'route') t.answer(space);
      expect(t.events.at(-1), space).toEqual({ type: 'land', space, kind: kindOf(space), coins: 0 });
      expect(t.pub).toMatchObject({ phase: 'handoff' });
      expect(t.pub.teams.map((x) => x.coins)).toEqual([15, 15]);
    }
  });
});

/** Some space that leads to this one on the opening board. */
const into = (space: SpaceId): SpaceId => SPACES.find((s) => exitsFrom({ quarter: 0, bridgeReversed: false, locked: [] }, s).includes(space))!;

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
    expect(t.pub).toMatchObject({ phase: 'choice', choice: { kind: 'star', price: 15 }, turn: { roll: null, from: 't0' } });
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
    const t = setUp({ at: 'p16', face: 3, star: 't7' }).with((play) => (play.race.pawns[3 - play.opening.teams[play.opening.order[0]].pawns[0]] = 'p60'));
    t.roll();
    expect(t.pub).toMatchObject({ choice: { kind: 'lever', lever: 'platform', options: ['pull', 'pass'] }, turn: { stepsLeft: 2 } });
    const choiceId = t.play.choice!.id;
    t.answer('pull');
    expect(t.pub.board).toEqual({ quarter: 1, bridgeReversed: false, locked: ['platform'] });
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

describe('missing players', () => {
  it.each([
    { kind: 'route', at: START, face: 5 },
    { kind: 'lever', at: 'p16', face: 2 },
  ] as const)('a $kind choice waits for its player: star permission does not stretch to it (Q371 is open)', ({ kind, at, face }) => {
    const t = setUp({ at, face });
    t.roll();
    expect(t.pub.choice!.kind).toBe(kind);
    const { playerId } = t.pub.choice!;
    t.m.setPlayerConnected(playerId, false, t.m.clock);
    expect(t.m.hostCommand({ commandId: 'x', command: { type: 'letTeammateAnswer', decisionId: t.m.decisionId } }, t.m.clock)).toEqual({ ok: false, error: 'must_wait' });
    for (const p of t.pub.players) if (p.id !== playerId) expect(t.m.privateState(p.id)!.choice).toBeNull();
    expect(t.m.tick(t.m.clock + 3_600_000)).toBe(false);
    expect(t.pub.phase).toBe('choice');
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
      const option = choice?.kind === 'route' ? choice.options[n % choice.options.length] : choice?.options[Number(n % 3 === 0)];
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
      const option: string = choice?.kind === 'route' ? (choice.options.includes(LEVERS.bridge) ? LEVERS.bridge : towardsStar(t.pub)) : choice && (choice.options as string[]).includes(answers[0]) ? answers.shift()! : 'pass';
      const back = t.restarted();
      expect(back.play).toEqual(t.play);
      back.step(option);
      t.step(option);
      expect(back.play).toEqual(t.play);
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
        for (const secret of ['race', 'games', 'attendance', 'waiting', 'trails', 'revealed', 'seed', 'streams', 'activation', 'seen', 'todo']) expect(keys).not.toContain(secret);
      }
    }
    expect(Math.min(hidden, shown)).toBeGreaterThan(50);
  }, 20_000);
});
