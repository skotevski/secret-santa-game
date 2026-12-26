import { exitsFrom, kindOf, LEVER_NAMES, leverAt, routeName, STAR_SITES, START, type SpaceId } from '../shared/board';
import { teamDef } from '../shared/config';
import { checkName } from '../shared/lobby';
import {
  COVERABLE,
  MATCH_RULES,
  TEAM_SHAPES,
  drawProblem,
  nextDrawTeam,
  roundsFor,
  teamSizes,
  type GreyboxSettings,
  type MatchDecision,
  type MatchHostCommand,
  type MatchPauseReason,
  type MatchPhase,
  type MatchPlayerCommand,
  type MatchPrivateState,
  type MatchPublicGame,
  type MatchPublicState,
} from '../shared/match';
import { playbackMs, type TurnEvent } from '../shared/turnEvents';
import type { CommandResult, PlayerId } from '../shared/types';
import { RuleError, rule } from './foundation/errors';
import { available, closeRound, openLedger, post, type Ledger } from './foundation/ledger';
import { gameStream, planGames, settleGame, type Attendance, type GameSlot } from './foundation/games';
import { atStar, canPull, openRace, pullLever, sellStar, step, takeEarlyArrival, unlockLevers, type Race } from './foundation/race';
import { moveAt, pawnControllers, rollOpening, type Move, type Opening } from './foundation/schedule';
import { stream, type StreamState } from './foundation/streams';
import { simulateGame } from './simulatedGames';

/** Everything that can change a match. These are what the journal stores and replays. */
export type MatchInput =
  | { kind: 'join'; now: number; name: string; token: string }
  | { kind: 'hostConnected'; now: number; connected: boolean }
  | { kind: 'playerConnected'; now: number; playerId: PlayerId; connected: boolean }
  | { kind: 'hostCommand'; now: number; commandId: string; command: MatchHostCommand }
  | { kind: 'playerCommand'; now: number; playerId: PlayerId; commandId: string; command: MatchPlayerCommand }
  | { kind: 'tick'; now: number }
  /** The server restarted: nobody is connected and the match waits for the host. */
  | { kind: 'recovered'; now: number };

/** A decision the match is waiting for, with everything needed to settle it after a restart. */
type Choice = MatchDecision & {
  id: string;
  /** Counts every decision of the match from 1. */
  number: number;
  seat: number;
  pawn: number;
  /**
   * The host has let a teammate answer this decision while its player is missing (Q368, Q371). It lives and ends
   * with the decision, so permission for one can never carry over to the next.
   */
  cover: boolean;
};

/**
 * Something still to settle where the pawn stands. `arrival` is a star that appeared under it between turns.
 * Each entry is removed before it is acted on, so nothing here can happen twice.
 */
type Todo = 'arrival' | 'land' | 'star' | 'lever';

interface Turn {
  turnId: number;
  from: SpaceId;
  roll: number | null;
  stepsLeft: number;
  todo: Todo[];
  events: TurnEvent[];
  /** Events from before the last roll or answer. Screens have already played these. */
  seen: number;
  /**
   * When every screen has shown the events since then, or null once that time has come. Until it is null,
   * nobody can roll, answer or end the turn, whatever their own device shows or claims.
   */
  readyAt: number | null;
}

/** The team wheel, from locking the roster until the match ends. */
interface Draw {
  /** Which draw this is, so a new one after a cancel is never mistaken for the old one. */
  number: number;
  sizes: number[];
  picks: { playerId: PlayerId; team: number; candidates: PlayerId[] }[];
  names: string[];
}

/**
 * Created when the introduction starts. The whole opening is drawn at once by the Round 39 rules, and stays
 * hidden: each player's roll only turns over their own die, so timing and reconnects can't change it.
 */
interface Play {
  totalRounds: number;
  opening: Opening;
  /** Opening dice each seat has turned over. */
  rolled: number[];
  /** Player holding each seat. Seat 1 is index 0. */
  seats: PlayerId[];
  ledger: Ledger;
  stars: number[];
  race: Race;
  /** Price of the star that is for sale now. */
  price: number;
  turn: Turn;
  /** Who plays the scheduled game of each round, drawn at the start and hidden until then. */
  games: GameSlot[];
  attendance: Attendance[];
  /** The scheduled game whose result is on screen. */
  game: MatchPublicGame | null;
  choice: Choice | null;
  /** Decisions offered so far. */
  decisions: number;
}

/** The whole match as plain data, including hidden draws. Saved as checkpoints and never sent to a client. */
export interface MatchState {
  roomCode: string;
  seed: number;
  version: number;
  now: number;
  phase: MatchPhase;
  hostConnected: boolean;
  pausedByHost: boolean;
  recovered: boolean;
  pausedAt: number | null;
  /** Everyone who ever joined, so an id is never given out twice. */
  joined: number;
  players: { id: PlayerId; name: string; connected: boolean; ready: boolean }[];
  settings: GreyboxSettings;
  draws: number;
  draw: Draw | null;
  /** When the phase moves on by itself. */
  endsAt: number | null;
  streams: StreamState;
  play: Play | null;
  /** Recently accepted commands per sender, oldest first. */
  accepted: Record<string, { id: string; command: string }[]>;
  log: string[];
}

type Applied = { ok: true; duplicate?: boolean; unchanged?: boolean };

/** Older ids can be forgotten: a draw, turn or choice command that old names one that is over, so it is stale. */
const REMEMBERED_COMMANDS = 64;
const MAX_COMMAND_ID = 64;
const MAX_COMMAND_LENGTH = 500;
const LOG_LIMIT = 12;
/** How often the clock is saved while a timer runs. A crash can give back at most this much of the timer. */
const CLOCK_SAVE_MS = 1000;

export interface MatchOptions {
  roomCode: string;
  seed: number;
  /** Continue from a checkpoint instead of an empty lobby. */
  state?: MatchState;
}

/**
 * Server-side greybox match. Each input runs on a draft, is saved, and only then becomes the live state,
 * so a refused action, a rule bug or a failed save changes nothing. It never reads the clock or an unnamed
 * random source, which makes replaying the saved inputs exact.
 */
export class MatchEngine {
  /** Called with each accepted input before it takes effect. Throwing refuses the input. */
  onSave: ((input: MatchInput, next: MatchState) => void) | null = null;
  private state: MatchState;
  private now: number;

  constructor({ roomCode, seed, state }: MatchOptions) {
    this.state = state ?? {
      roomCode,
      seed,
      version: 0,
      now: 0,
      phase: 'lobby',
      hostConnected: false,
      pausedByHost: false,
      recovered: false,
      pausedAt: null,
      joined: 0,
      players: [],
      settings: { trio: false, length: 'standard', customRounds: 20 },
      draws: 0,
      draw: null,
      endsAt: null,
      streams: {},
      play: null,
      accepted: {},
      log: [],
    };
    this.now = this.state.now;
  }

  get roomCode(): string {
    return this.state.roomCode;
  }

  get version(): number {
    return this.state.version;
  }

  get clock(): number {
    return this.now;
  }

  /** A copy of the complete state, for checkpoints and tests. Contains hidden information. */
  checkpoint(): MatchState {
    return structuredClone(this.state);
  }

  apply(input: MatchInput): CommandResult {
    this.now = Math.max(this.now, input.now);
    const next = structuredClone(this.state);
    next.now = this.now;
    let result: Applied;
    try {
      result = reduce(next, input);
    } catch (err) {
      if (err instanceof RuleError) return { ok: false, error: err.code };
      console.error(`Match input "${input.kind}" failed and was not applied:`, err);
      return { ok: false, error: 'internal_error' };
    }
    if (result.duplicate) return { ok: true, duplicate: true };
    if (result.unchanged) return { ok: true };
    next.version++;
    try {
      this.onSave?.({ ...input, now: this.now }, next);
    } catch (err) {
      console.error(`Match input "${input.kind}" could not be saved and was not applied:`, err);
      return { ok: false, error: 'save_failed' };
    }
    this.state = next;
    return { ok: true };
  }

  addPlayer(name: string, now: number, token: string): { ok: true; playerId: PlayerId } | { ok: false; error: string } {
    const result = this.apply({ kind: 'join', now, name, token });
    return result.ok ? { ok: true, playerId: this.state.players.at(-1)!.id } : result;
  }

  hasPlayer(id: PlayerId): boolean {
    return this.state.players.some((p) => p.id === id);
  }

  setHostConnected(connected: boolean, now: number): void {
    this.apply({ kind: 'hostConnected', now, connected });
  }

  setPlayerConnected(playerId: PlayerId, connected: boolean, now: number): void {
    this.apply({ kind: 'playerConnected', now, playerId, connected });
  }

  hostCommand(env: unknown, now: number): CommandResult {
    const { commandId, command } = (env ?? {}) as { commandId: string; command: MatchHostCommand };
    return this.apply({ kind: 'hostCommand', now, commandId, command });
  }

  playerCommand(playerId: PlayerId, env: unknown, now: number): CommandResult {
    const { commandId, command } = (env ?? {}) as { commandId: string; command: MatchPlayerCommand };
    return this.apply({ kind: 'playerCommand', now, playerId, commandId, command });
  }

  /** Advances the clock. Returns true when a timer fired and the room should hear about it. */
  tick(now: number): boolean {
    this.now = Math.max(this.now, now);
    if (timerDue(this.state, this.now)) return this.apply({ kind: 'tick', now }).ok;
    if (timerRunning(this.state) && this.now - this.state.now >= CLOCK_SAVE_MS) this.apply({ kind: 'tick', now });
    return false;
  }

  publicState(): MatchPublicState {
    const s = this.state;
    const { play, draw, settings } = s;
    const known = orderKnown(s);
    const move = play && currentMove(play);
    const paused = pauseReason(s);
    const inTurn = ['awaitRoll', 'choice', 'handoff'].includes(s.phase);
    const sizes = draw?.sizes ?? teamSizes(s.players.length, settings.trio);
    return {
      roomCode: s.roomCode,
      version: s.version,
      serverNow: this.now,
      phase: s.phase,
      paused: paused !== null,
      pauseReason: paused,
      pausedAt: s.pausedAt,
      hostConnected: s.hostConnected,
      players: s.players.map((p) => ({ ...p, team: teamOf(s, p.id) })),
      settings: { ...settings, sizes, rounds: play?.totalRounds ?? roundsFor(settings, sizes.length) },
      teams: (draw?.sizes ?? []).map((size, i) => ({
        name: draw!.names[i],
        color: teamDef(i).color,
        shape: TEAM_SHAPES[i],
        size,
        members: membersOf(draw!, i),
        coins: play?.ledger.cash[i] ?? MATCH_RULES.startingCoins,
        stars: play?.stars[i] ?? 0,
        pawns: [2 * i, 2 * i + 1].map((id) => ({ id, space: play?.race.pawns[id] ?? START })),
        controllers: known ? play!.opening.teams[i].controllers.map((seat) => play!.seats[seat - 1]) : [],
        pawnOrder: known ? [...play!.opening.teams[i].pawns] : [],
      })),
      drawId: drawId(s),
      draw: draw && {
        nextTeam: nextDrawTeam(draw.sizes, draw.picks),
        spins: draw.picks.length,
        last: draw.picks.length ? { spinId: draw.number * 100 + draw.picks.length, ...draw.picks.at(-1)! } : null,
      },
      opening: play && (s.phase === 'opening' || s.phase === 'order') ? publicOpening(s, play) : null,
      order: known ? [...play!.opening.order] : [],
      round: known ? move!.round : 0,
      totalRounds: play?.totalRounds ?? 0,
      doubled: known && doubled(play!),
      board: play && structuredClone(play.race.board),
      star: play && {
        site: play.race.star.site,
        price: play.price,
        next: play.race.star.revealed ? play.race.star.next : null,
      },
      turn:
        play && move && inTurn
          ? {
              turnId: move.turn,
              team: move.team,
              pawn: move.pawn,
              activePlayerId: play.seats[move.seat - 1],
              roll: play.turn.roll,
              stepsLeft: play.turn.stepsLeft,
              from: play.turn.from,
              events: structuredClone(play.turn.events),
              seen: play.turn.seen,
              readyAt: play.turn.readyAt,
              endsAt: s.endsAt,
            }
          : null,
      endsAt: s.endsAt,
      nextPlayerId: play && known ? upNext(s, play) : null,
      choice: play?.choice
        ? {
            ...decisionOf(play.choice),
            playerId: play.seats[play.choice.seat - 1],
            pawn: play.choice.pawn,
            cover: play.choice.cover,
          }
        : null,
      game: play && structuredClone(play.game),
      waitingFor: waitingFor(s),
      log: [...s.log],
    };
  }

  /** Names the pending decision for the host. Unlike the choice's own id, it can't be used to answer. */
  get decisionId(): string | null {
    return decisionId(this.state);
  }

  privateState(playerId: PlayerId): MatchPrivateState | null {
    const s = this.state;
    const { play, phase } = s;
    const player = s.players.find((p) => p.id === playerId);
    if (!player) return null;
    const team = teamOf(s, playerId);
    const me: MatchPrivateState = { playerId, name: player.name, team, pawns: [], actions: [], openingDie: null, choice: null };
    const running = !pauseReason(s);
    if (phase === 'lobby') me.actions = ['rename'];
    if (running && canRenameTeam(s) && team !== null) me.actions.push('renameTeam');
    if (!play) return me;

    const seat = play.seats.indexOf(playerId) + 1;
    if (phase === 'opening' && play.rolled[seat - 1] < openingDice(play, seat).length) me.openingDie = play.rolled[seat - 1] + 1;
    if (orderKnown(s))
      me.pawns = Object.entries(pawnControllers(play.opening, play.turn.turnId, team!))
        .filter(([, controller]) => controller === seat)
        .map(([pawn]) => Number(pawn));
    if (play.choice && mayAnswer(s, play, playerId)) {
      const { id, seat: chooser, pawn } = play.choice;
      me.choice = { ...decisionOf(play.choice), id, playerId: play.seats[chooser - 1], pawn };
    }
    if (!running || play.turn.readyAt !== null) return me;
    const mine = currentMove(play).seat === seat;
    if (phase === 'intro' && !player.ready) me.actions.push('ready');
    if (me.openingDie) me.actions = ['openingRoll'];
    if (phase === 'awaitRoll' && mine) me.actions = ['roll'];
    if (phase === 'handoff' && mine) me.actions = ['endTurn'];
    if (me.choice) me.actions = ['answer'];
    return me;
  }
}

// ---------- applying one input to a draft ----------

function reduce(s: MatchState, input: MatchInput): Applied {
  switch (input.kind) {
    case 'join': {
      lobbyOnly(s);
      rule(s.players.length < MATCH_RULES.maxPlayers, 'room_full');
      const checked = checkName(input.name, s.players, MATCH_RULES.maxNameLength);
      rule(checked.ok, checked.ok ? '' : checked.error);
      s.players.push({ id: `p${++s.joined}`, name: checked.name, connected: true, ready: false });
      checkTrio(s);
      return { ok: true };
    }
    case 'hostConnected':
      if (s.hostConnected === input.connected) return { ok: true, unchanged: true };
      s.hostConnected = input.connected;
      syncPause(s);
      return { ok: true };
    case 'playerConnected': {
      const player = s.players.find((p) => p.id === input.playerId);
      rule(player, 'unknown_player');
      if (player.connected === input.connected) return { ok: true, unchanged: true };
      player.connected = input.connected;
      // Back in time to decide for themselves, so nobody covers for them any more.
      if (input.connected && s.play?.choice && s.play.seats[s.play.choice.seat - 1] === player.id) s.play.choice.cover = false;
      return { ok: true };
    }
    case 'recovered':
      s.hostConnected = false;
      for (const p of s.players) p.connected = false;
      s.recovered = isActive(s);
      syncPause(s);
      skipPlayback(s);
      return { ok: true };
    case 'tick':
      if (!timerRunning(s)) return { ok: true, unchanged: true };
      // Otherwise only the clock moves on, so a restart knows how much of the timer was used.
      if (s.play && playbackOver(s, s.now)) s.play.turn.readyAt = null;
      if (s.endsAt !== null && s.now >= s.endsAt) {
        if (s.phase === 'order') beginTurn(s, s.play!, 1);
        else if (s.phase === 'scheduledGame') finishRound(s, s.play!);
        else nextTurn(s, s.play!);
      }
      return { ok: true };
    case 'hostCommand':
      return once(s, 'host', input, () => hostCommand(s, input.command));
    case 'playerCommand':
      rule(s.players.some((p) => p.id === input.playerId), 'unknown_player');
      return once(s, input.playerId, input, () => playerCommand(s, input.playerId, input.command));
  }
}

/** Runs a command unless this sender's id was already accepted. Refused commands may be tried again. */
function once(
  s: MatchState,
  sender: string,
  { commandId, command }: { commandId: unknown; command: unknown },
  run: () => void,
): Applied {
  rule(typeof commandId === 'string' && commandId && commandId.length <= MAX_COMMAND_ID, 'malformed');
  rule(command && typeof command === 'object', 'malformed');
  const text = JSON.stringify(command);
  rule(text.length <= MAX_COMMAND_LENGTH, 'malformed');
  const list = (s.accepted[sender] ??= []);
  const earlier = list.find((c) => c.id === commandId);
  if (earlier) {
    rule(earlier.command === text, 'command_id_reused');
    return { ok: true, duplicate: true };
  }
  run();
  list.push({ id: commandId, command: text });
  if (list.length > REMEMBERED_COMMANDS) list.shift();
  return { ok: true };
}

function hostCommand(s: MatchState, cmd: MatchHostCommand): void {
  // Checked here for every command, so a new one can't forget it. The lobby is never paused.
  if (cmd.type !== 'pause' && cmd.type !== 'resume') rule(!pauseReason(s), 'paused');
  switch (cmd.type) {
    case 'setMatch':
      return setMatch(s, cmd.settings);
    case 'removePlayer': {
      lobbyOnly(s);
      rule(s.players.some((p) => p.id === cmd.playerId), 'unknown_player');
      s.players = s.players.filter((p) => p.id !== cmd.playerId);
      delete s.accepted[cmd.playerId];
      return checkTrio(s);
    }
    case 'startDraw': {
      lobbyOnly(s);
      rule(cmd.drawId === drawId(s), 'stale');
      const problem = drawProblem(s.players);
      rule(!problem, problem ?? '');
      const sizes = teamSizes(s.players.length, s.settings.trio);
      s.draw = { number: ++s.draws, sizes, picks: [], names: sizes.map((_, i) => teamDef(i).name) };
      s.phase = 'draw';
      return;
    }
    case 'spin':
      rule(s.phase === 'draw' && s.draw, 'wrong_phase');
      rule(cmd.drawId === drawId(s) && cmd.spin === s.draw.picks.length + 1, 'stale');
      return spin(s, s.draw);
    case 'cancelDraw':
      rule(s.phase === 'draw', 'wrong_phase');
      rule(cmd.drawId === drawId(s), 'stale');
      s.draw = null;
      s.phase = 'lobby';
      return;
    case 'startIntro':
      rule(s.phase === 'draw' && s.draw, 'wrong_phase');
      rule(cmd.drawId === drawId(s), 'stale');
      rule(nextDrawTeam(s.draw.sizes, s.draw.picks) === null, 'draw_unfinished');
      return startIntro(s, s.draw);
    case 'startOpening':
      rule(s.phase === 'intro', 'wrong_phase');
      s.phase = 'opening';
      return;
    case 'openingRollFor':
      requireMissing(s, cmd.playerId);
      return openingRoll(s, cmd.playerId, cmd.die);
    case 'startRounds':
      rule(s.phase === 'order', 'wrong_phase');
      return beginTurn(s, s.play!, 1);
    case 'rollFor': {
      const { play } = s;
      rule(play && s.phase === 'awaitRoll', 'wrong_phase');
      rule(cmd.turnId === play.turn.turnId, 'stale');
      requireShown(play);
      const playerId = play.seats[currentMove(play).seat - 1];
      requireMissing(s, playerId);
      note(s, `The host rolls for ${nameOf(s, playerId)}`);
      return roll(s, play, playerId);
    }
    case 'letTeammateAnswer': {
      const { play } = s;
      rule(play?.choice && cmd.decisionId === decisionId(s), 'stale');
      rule(COVERABLE.includes(play.choice.kind), 'must_wait');
      const playerId = play.seats[play.choice.seat - 1];
      requireMissing(s, playerId);
      const mates = membersOf(s.draw!, teamOf(s, playerId)!).filter((id) => id !== playerId);
      rule(mates.some((id) => isConnected(s, id)), 'no_teammate');
      play.choice.cover = true;
      note(s, `A teammate can answer for ${nameOf(s, playerId)}`);
      return;
    }
    case 'pause':
      rule(isActive(s), 'wrong_phase');
      rule(!s.pausedByHost && !s.recovered, 'already_paused');
      s.pausedByHost = true;
      return syncPause(s);
    case 'resume':
      rule(s.pausedByHost || s.recovered, 'not_paused');
      s.pausedByHost = false;
      s.recovered = false;
      return syncPause(s);
    case 'finishRound': {
      const { play } = s;
      rule(play && s.phase === 'scheduledGame', 'wrong_phase');
      rule(cmd.round === play.ledger.round, 'stale');
      return finishRound(s, play);
    }
    default:
      rule(false, 'unknown_command');
  }
}

function playerCommand(s: MatchState, playerId: PlayerId, cmd: MatchPlayerCommand): void {
  rule(!pauseReason(s), 'paused');
  if (cmd.type === 'rename') {
    lobbyOnly(s);
    const player = s.players.find((p) => p.id === playerId)!;
    player.name = goodName(cmd.name, s.players.filter((p) => p !== player));
    return;
  }
  if (cmd.type === 'renameTeam') {
    const team = teamOf(s, playerId);
    rule(canRenameTeam(s) && s.draw && team !== null, 'wrong_phase');
    rule(cmd.drawId === drawId(s), 'stale');
    s.draw.names[team] = goodName(cmd.name, s.draw.names.filter((_, i) => i !== team).map((name) => ({ name })));
    return;
  }
  const { play } = s;
  rule(play, 'wrong_phase');
  if (cmd.type === 'ready') {
    rule(s.phase === 'intro', 'wrong_phase');
    s.players.find((p) => p.id === playerId)!.ready = true;
    if (s.players.every((p) => p.ready)) s.phase = 'opening';
    return;
  }
  if (cmd.type === 'openingRoll') return openingRoll(s, playerId, cmd.die);
  const seat = play.seats.indexOf(playerId) + 1;
  switch (cmd.type) {
    case 'roll': {
      rule(cmd.turnId === play.turn.turnId, 'stale');
      rule(currentMove(play).seat === seat, 'not_your_turn');
      rule(s.phase === 'awaitRoll', 'wrong_phase');
      requireShown(play);
      return roll(s, play, playerId);
    }
    case 'answer': {
      const { choice } = play;
      rule(choice && cmd.choiceId === choice.id, 'stale');
      rule(mayAnswer(s, play, playerId), 'not_your_choice');
      rule((choice.options as string[]).includes(cmd.option), 'invalid_option');
      requireShown(play);
      play.choice = null;
      play.turn.seen = play.turn.events.length;
      settle(s, play, choice, cmd.option);
      return proceed(s, play);
    }
    case 'endTurn':
      rule(cmd.turnId === play.turn.turnId, 'stale');
      rule(currentMove(play).seat === seat, 'not_your_turn');
      rule(s.phase === 'handoff', 'wrong_phase');
      requireShown(play);
      return nextTurn(s, play);
    default:
      rule(false, 'unknown_command');
  }
}

// ---------- match flow ----------

function setMatch(s: MatchState, patch: Partial<GreyboxSettings>): void {
  rule(patch && typeof patch === 'object', 'malformed');
  rule(s.phase === 'lobby' || s.phase === 'draw', 'settings_locked');
  const { trio, length, customRounds } = { ...s.settings, ...patch };
  rule(typeof trio === 'boolean', 'invalid_settings');
  if (trio !== s.settings.trio) {
    // The wheel fills slots that were set beforehand, so they can't change under it.
    lobbyOnly(s);
    rule(!trio || MATCH_RULES.trioPlayers.includes(s.players.length), 'trio_not_available');
  }
  rule(['standard', 'slower', 'test', 'reference', 'custom'].includes(length), 'invalid_settings');
  rule(Number.isInteger(customRounds) && customRounds >= 1 && customRounds <= MATCH_RULES.maxRounds, 'invalid_settings');
  s.settings = { trio, length, customRounds };
}

/** A trio only fits some player counts, so the choice lapses when someone joins or leaves. */
function checkTrio(s: MatchState): void {
  if (!MATCH_RULES.trioPlayers.includes(s.players.length)) s.settings.trio = false;
}

function spin(s: MatchState, draw: Draw): void {
  const team = nextDrawTeam(draw.sizes, draw.picks);
  rule(team !== null, 'everyone_assigned');
  const candidates = s.players.map((p) => p.id).filter((id) => !draw.picks.some((p) => p.playerId === id));
  const next = stream(s.streams, 'wheel', 702911 + s.seed * 7919);
  draw.picks.push({ playerId: candidates[Math.floor(next() * candidates.length)], team, candidates });
}

function startIntro(s: MatchState, draw: Draw): void {
  const { trio } = s.settings;
  const opening = rollOpening({ players: s.players.length, trio, seed: s.seed }, s.streams);
  const members = opening.teams.map((t) => [...t.controllers]);
  const totalRounds = roundsFor(s.settings, draw.sizes.length);
  s.play = {
    totalRounds,
    opening,
    rolled: s.players.map(() => 0),
    // Seats run through the teams in order, and within a team in the order the wheel picked.
    seats: draw.sizes.flatMap((_, team) => membersOf(draw, team)),
    ledger: openLedger(members, MATCH_RULES.startingCoins),
    stars: opening.teams.map(() => 0),
    race: openRace(2 * opening.teams.length, s.seed, s.streams),
    price: MATCH_RULES.starPrice,
    turn: newTurn(1, START),
    games: planGames(totalRounds, gameStream(s.streams, s.seed, members, 0)),
    attendance: s.players.map(() => ({ games: 0, last: 0 })),
    game: null,
    choice: null,
    decisions: 0,
  };
  s.phase = 'intro';
}

/** Turns over a player's next opening die. The last one settles the order. */
function openingRoll(s: MatchState, playerId: PlayerId, die: number): void {
  const { play } = s;
  rule(play && s.phase === 'opening', 'wrong_phase');
  const seat = play.seats.indexOf(playerId) + 1;
  rule(die === play.rolled[seat - 1] + 1 && die <= openingDice(play, seat).length, 'stale');
  play.rolled[seat - 1]++;
  if (play.rolled.some((n, i) => n < openingDice(play, i + 1).length)) return;
  s.phase = 'order';
  s.endsAt = s.now + MATCH_RULES.orderMs;
}

const newTurn = (turnId: number, from: SpaceId): Turn => ({ turnId, from, roll: null, stepsLeft: 0, todo: [], events: [], seen: 0, readyAt: null });

function beginTurn(s: MatchState, play: Play, turnId: number): void {
  const { race } = play;
  s.endsAt = null;
  play.ledger.turn = turnId;
  play.turn = newTurn(turnId, START);
  play.turn.from = race.pawns[currentMove(play).pawn];
  play.turn.todo = ['arrival'];
  // Levers free up when the first team of the round begins.
  if ((turnId - 1) % play.opening.order.length === 0) unlockLevers(race);
  proceed(s, play);
}

function roll(s: MatchState, play: Play, playerId: PlayerId): void {
  const dice = stream(s.streams, 'dice', 1839632 + (s.seed + 34) * 997);
  const face = 1 + Math.floor(dice() * MATCH_RULES.dieSides);
  play.turn.roll = face;
  play.turn.stepsLeft = face;
  play.turn.seen = play.turn.events.length;
  play.turn.events.push({ type: 'roll', face });
  note(s, `${nameOf(s, playerId)} rolled ${face}`);
  proceed(s, play);
}

/** Carries the turn on from exactly where it stands, until it needs someone or nothing is left to settle. */
function proceed(s: MatchState, play: Play): void {
  const { turn, race } = play;
  const { pawn } = currentMove(play);
  for (;;) {
    const job = turn.todo.shift();
    if (job) {
      if (resolve(s, play, job)) return;
      continue;
    }
    if (turn.roll === null) {
      s.phase = 'awaitRoll';
      return showFirst(s, turn);
    }
    if (turn.stepsLeft === 0) {
      s.phase = 'handoff';
      showFirst(s, turn);
      s.endsAt = (turn.readyAt ?? s.now) + MATCH_RULES.handoffMs;
      return;
    }
    const exits = exitsFrom(race.board, race.pawns[pawn]);
    if (exits.length > 1) return ask(s, play, { kind: 'route', from: race.pawns[pawn], options: [...exits] });
    walk(play, exits[0]);
  }
}

function ask(s: MatchState, play: Play, decision: MatchDecision): void {
  const { pawn, seat, turn } = currentMove(play);
  const number = ++play.decisions;
  play.choice = { ...decision, id: `${turn}/${decision.kind}/${number}`, number, seat, pawn, cover: false };
  s.phase = 'choice';
  showFirst(s, play.turn);
}

/** The turn has stopped for someone. Holds them back until the screens have shown how it got here. */
function showFirst(s: MatchState, turn: Turn): void {
  const ms = playbackMs(turn.events.slice(turn.seen));
  turn.readyAt = ms ? s.now + ms : null;
}

const requireShown = (play: Play) => rule(play.turn.readyAt === null, 'still_moving');

/**
 * After a restart every screen starts from the settled board, so there is nothing left to wait for. The end of
 * the turn moves up by the same amount, which leaves the usual five seconds.
 */
function skipPlayback(s: MatchState): void {
  const turn = s.play?.turn;
  if (!turn || turn.readyAt === null) return;
  if (s.endsAt !== null) s.endsAt -= turn.readyAt - (s.pausedAt ?? s.now);
  turn.readyAt = null;
}

/** Applies the answer to a decision. The turn then carries on by itself. */
function settle(s: MatchState, play: Play, choice: Choice, option: string): void {
  const { team } = currentMove(play);
  const { events } = play.turn;
  const teamName = s.draw!.names[team];
  switch (choice.kind) {
    case 'route':
      events.push({ type: 'route', to: option });
      note(s, `${teamName} took a turning: ${routeName(option)}`);
      return walk(play, option);
    case 'lever': {
      const pulled = option === 'pull';
      events.push({ type: 'lever', lever: choice.lever, pulled });
      note(s, `${teamName} ${pulled ? 'pulled' : 'left'} the ${LEVER_NAMES[choice.lever].name}`);
      if (pulled && pullLever(play.race, choice.lever)) revealNext(play);
      return;
    }
    case 'star':
      if (option === 'buy') return buyStar(s, play, team, choice.price);
      events.push({ type: 'star', result: 'passed', price: choice.price });
      note(s, `${teamName} passed on the star`);
  }
}

/** One step, and what has to be settled there. Star sites land before the offer, because Blue can pay for the star. */
function walk(play: Play, to: SpaceId): void {
  const { turn, race } = play;
  turn.stepsLeft--;
  turn.events.push({ type: 'step', to });
  if (step(race, currentMove(play).pawn, to)) revealNext(play);
  if (turn.stepsLeft > 0) turn.todo = ['star', 'lever'];
  else turn.todo = STAR_SITES.includes(to) ? ['land', 'star', 'lever'] : ['lever', 'land'];
}

/** Settles one thing where the pawn stands. Returns true if someone has to decide first. */
function resolve(s: MatchState, play: Play, job: Todo): boolean {
  const { race } = play;
  const { pawn } = currentMove(play);
  const space = race.pawns[pawn];
  switch (job) {
    case 'arrival':
      return takeEarlyArrival(race, pawn) && offerStar(s, play);
    case 'star':
      return atStar(race, pawn) && offerStar(s, play);
    case 'lever': {
      const lever = leverAt(space);
      if (!lever || !canPull(race, lever)) return false;
      ask(s, play, { kind: 'lever', lever, options: ['pull', 'pass'] });
      return true;
    }
    case 'land':
      land(s, play, space);
      return false;
  }
}

function land(s: MatchState, play: Play, space: SpaceId): void {
  const { team } = currentMove(play);
  const { ledger, turn } = play;
  const id = `${turn.turnId}/landing`;
  const kind = kindOf(space);
  const times = doubled(play) ? 2 : 1;
  let coins = 0;
  if (kind === 'blue') {
    coins = MATCH_RULES.blueCoins * times;
    post(ledger, { id, reason: 'blue', to: team, amount: coins });
    note(s, `${s.draw!.names[team]} gained ${coins} coins`);
  } else if (kind === 'red') {
    // Ordinary losses take what is there and never cause debt.
    const lost = Math.min(MATCH_RULES.redCoins * times, available(ledger, team));
    if (lost) post(ledger, { id, reason: 'red', from: team, amount: lost });
    coins = 0 - lost;
    note(s, `${s.draw!.names[team]} lost ${lost} coins`);
  }
  turn.events.push({ type: 'land', space, kind, coins });
}

function offerStar(s: MatchState, play: Play): boolean {
  const { team } = currentMove(play);
  const { price } = play;
  if (available(play.ledger, team) < price) {
    play.turn.events.push({ type: 'star', result: 'short', price });
    note(s, `${s.draw!.names[team]} could not afford the star (${price} coins)`);
    return false;
  }
  ask(s, play, { kind: 'star', price, options: ['buy', 'pass'] });
  return true;
}

function buyStar(s: MatchState, play: Play, team: number, price: number): void {
  const { race } = play;
  // The activation makes a second sale of the same star impossible.
  post(play.ledger, { id: `star/${race.star.activation}`, reason: 'star', from: team, amount: price });
  play.stars[team]++;
  play.price += MATCH_RULES.starPriceRise;
  note(s, `${s.draw!.names[team]} bought a star for ${price} coins`);
  const shown = sellStar(race, s.seed, s.streams);
  play.turn.events.push({ type: 'star', result: 'bought', price, site: race.star.site, nextPrice: play.price });
  if (shown) revealNext(play);
}

/** Tells everyone where the queued star is. Only call this once the rules have revealed it. */
function revealNext(play: Play): void {
  play.turn.events.push({ type: 'preview', site: play.race.star.next });
}

function nextTurn(s: MatchState, play: Play): void {
  s.endsAt = null;
  const { turnId } = play.turn;
  if (turnId % play.opening.order.length === 0) playScheduledGame(s, play);
  else beginTurn(s, play, turnId + 1);
}

/** Ends the round with its scheduled game. The result is made up until minigames exist, but the prize is real. */
function playScheduledGame(s: MatchState, play: Play): void {
  const { ledger, attendance, seats } = play;
  const { round, members } = ledger;
  const slot = play.games[round - 1];
  const finale = round === play.totalRounds;
  const result = simulateGame(slot, { round, members, attendance, seed: s.seed, streams: s.streams });
  const { teams, coins } = settleGame(ledger, attendance, { round, finale, ...result });
  const names = (list: number[]) => list.map((seat) => seats[seat - 1]);
  play.game = {
    round,
    everyone: slot.everyone,
    finale,
    players: names(result.seats),
    winners: names(result.winners),
    teams,
    coins,
    simulated: true,
  };
  note(s, `Round ${round} game (simulated): ${teams.map((t) => s.draw!.names[t]).join(' and ')} won ${coins} coins`);
  s.phase = 'scheduledGame';
  s.endsAt = s.now + MATCH_RULES.gameResultMs;
}

function finishRound(s: MatchState, play: Play): void {
  const { round } = play.ledger;
  s.endsAt = null;
  play.game = null;
  closeRound(play.ledger, round);
  if (round === play.totalRounds) s.phase = 'finished';
  else beginTurn(s, play, play.turn.turnId + 1);
}

// ---------- helpers ----------

function currentMove(play: Play): Move {
  return moveAt(play.opening, play.turn.turnId);
}

/** Blue and Red count double in the last rounds. */
const doubled = (play: Play) => currentMove(play).round > play.totalRounds - MATCH_RULES.doubledRounds;

/** The part of a decision that anyone may see. */
function decisionOf(choice: Choice): MatchDecision {
  switch (choice.kind) {
    case 'star':
      return { kind: 'star', price: choice.price, options: [...choice.options] };
    case 'lever':
      return { kind: 'lever', lever: choice.lever, options: [...choice.options] };
    case 'route':
      return { kind: 'route', from: choice.from, options: [...choice.options] };
  }
}

function teamOf(s: MatchState, playerId: PlayerId): number | null {
  return s.draw?.picks.find((p) => p.playerId === playerId)?.team ?? null;
}

/** Includes the room, so a command from a closed room can't match either. */
const drawId = (s: MatchState) => `${s.roomCode}/draw/${s.draw?.number ?? s.draws + 1}`;

const decisionId = (s: MatchState) => (s.play?.choice ? `${s.roomCode}/decision/${s.play.choice.number}` : null);

const membersOf = (draw: Draw, team: number) => draw.picks.filter((p) => p.team === team).map((p) => p.playerId);

const isConnected = (s: MatchState, id: PlayerId) => s.players.some((p) => p.id === id && p.connected);

/** The host may only step in for someone who really is missing. */
function requireMissing(s: MatchState, id: PlayerId): void {
  rule(s.players.some((p) => p.id === id), 'unknown_player');
  rule(!isConnected(s, id), 'player_is_back');
}

function lobbyOnly(s: MatchState): void {
  rule(s.phase === 'lobby', s.phase === 'draw' ? 'draw_started' : 'match_started');
}

function goodName(name: unknown, others: { name: string }[]): string {
  const checked = checkName(name, others, MATCH_RULES.maxNameLength);
  rule(checked.ok, checked.ok ? '' : checked.error);
  return checked.name;
}

const canRenameTeam = (s: MatchState) => s.phase === 'draw' || s.phase === 'intro';

/** Turn order and who controls what stay hidden until the last opening die is rolled. */
const orderKnown = (s: MatchState) => s.play !== null && s.phase !== 'intro' && s.phase !== 'opening';

/** Whose turn follows this one, or null at the end of the match. */
function upNext(s: MatchState, play: Play): PlayerId | null {
  if (s.phase === 'finished') return null;
  const { turnId } = play.turn;
  const turn = s.phase === 'order' ? 1 : turnId + 1;
  return turn > play.totalRounds * play.opening.order.length ? null : play.seats[moveAt(play.opening, turn).seat - 1];
}

function mayAnswer(s: MatchState, play: Play, playerId: PlayerId): boolean {
  const chooser = play.seats[play.choice!.seat - 1];
  if (chooser === playerId) return true;
  return play.choice!.cover && !isConnected(s, chooser) && isConnected(s, playerId) && teamOf(s, chooser) === teamOf(s, playerId);
}

function waitingFor(s: MatchState): PlayerId[] {
  const { play } = s;
  if (!play) return [];
  if (s.phase === 'intro') return s.players.filter((p) => !p.ready).map((p) => p.id);
  if (s.phase === 'opening') return play.seats.filter((_, i) => play.rolled[i] < openingDice(play, i + 1).length);
  return s.phase === 'awaitRoll' || s.phase === 'choice' ? [play.seats[currentMove(play).seat - 1]] : [];
}

// ---------- opening rolls ----------

/** One seat's opening dice, in the order it rolls them. */
const openingDice = (play: Play, seat: number) => play.opening.teams.flatMap((t) => t.dice).filter((d) => d.seat === seat);

function publicOpening(s: MatchState, play: Play): NonNullable<MatchPublicState['opening']> {
  const teams = play.opening.teams.map((team) => {
    // In seat order: the rules sort a trio's dice by face, which would give the result away.
    const seats = [...team.controllers].sort((a, b) => a - b);
    const dice = seats.flatMap((seat) =>
      openingDice(play, seat).map((d, i) => ({
        playerId: play.seats[seat - 1],
        scoring: d.scoring,
        face: i < play.rolled[seat - 1] ? d.face : null,
      })),
    );
    return { dice, total: dice.some((d) => d.scoring && d.face === null) ? null : team.total };
  });
  return { teams, notes: s.phase === 'order' ? tieNotes(s, play) : [] };
}

const list = (names: string[]) => `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;

/** Plain-English record of every tie the opening rules had to break. */
function tieNotes(s: MatchState, play: Play): string[] {
  const { teams, order } = play.opening;
  const notes: string[] = [];
  for (const total of new Set(order.map((t) => teams[t].total))) {
    const tied = order.filter((t) => teams[t].total === total).map((t) => s.draw!.names[t]);
    if (tied.length === 2) notes.push(`${list(tied)} tied on ${total}. A coin flip put ${tied[0]} first.`);
    if (tied.length > 2) notes.push(`${tied.length} teams tied on ${total}. A random draw gave ${list(tied)}, in that order.`);
  }
  teams.forEach(({ dice, controllers }) => {
    if (controllers.length === 1) return;
    for (const face of new Set(dice.map((d) => d.face))) {
      const tied = controllers.filter((seat) => dice.some((d) => d.seat === seat && d.face === face));
      const names = tied.map((seat) => nameOf(s, play.seats[seat - 1]));
      if (tied.length === 2) notes.push(`${list(names)} both rolled ${face}. A coin flip put ${names[0]} first.`);
      if (tied.length > 2) notes.push(`${list(names)} all rolled ${face}. A random draw set that order.`);
    }
  });
  return notes;
}

const nameOf = (s: MatchState, id: PlayerId) => s.players.find((p) => p.id === id)!.name;

/** Public commentary only. Everyone in the room can read this. */
function note(s: MatchState, line: string): void {
  s.log.push(line);
  if (s.log.length > LOG_LIMIT) s.log.shift();
}

const isActive = (s: MatchState) => s.phase !== 'lobby' && s.phase !== 'finished';

function pauseReason(s: MatchState): MatchPauseReason | null {
  if (!isActive(s)) return null;
  if (s.recovered) return 'recovered';
  if (!s.hostConnected) return 'hostDisconnected';
  return s.pausedByHost ? 'host' : null;
}

const readyAt = (s: MatchState) => s.play?.turn.readyAt ?? null;

function timerRunning(s: MatchState): boolean {
  return (s.endsAt !== null || readyAt(s) !== null) && !pauseReason(s);
}

const playbackOver = (s: MatchState, now: number) => now >= (readyAt(s) ?? Infinity);

function timerDue(s: MatchState, now: number): boolean {
  return timerRunning(s) && (playbackOver(s, now) || now >= (s.endsAt ?? Infinity));
}

/** Freezes the running timers while paused by moving their deadlines on by the length of the pause. */
function syncPause(s: MatchState): void {
  if (pauseReason(s)) {
    s.pausedAt ??= s.now;
  } else if (s.pausedAt !== null) {
    const paused = s.now - s.pausedAt;
    if (s.endsAt !== null) s.endsAt += paused;
    if (s.play && s.play.turn.readyAt !== null) s.play.turn.readyAt += paused;
    s.pausedAt = null;
  }
}
