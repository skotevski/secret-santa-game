import { teamDef } from '../shared/config';
import { checkName } from '../shared/lobby';
import {
  MATCH_RULES,
  TEAM_SHAPES,
  TEMP_TRACK,
  drawProblem,
  nextDrawTeam,
  roundsFor,
  teamSizes,
  type GreyboxSettings,
  type MatchHostCommand,
  type MatchPauseReason,
  type MatchPhase,
  type MatchPlayerCommand,
  type MatchPrivateState,
  type MatchPublicState,
} from '../shared/match';
import type { CommandResult, PlayerId } from '../shared/types';
import { RuleError, rule } from './foundation/errors';
import { available, closeRound, openLedger, post, type Ledger } from './foundation/ledger';
import { moveAt, pawnControllers, rollOpening, type Move, type Opening } from './foundation/schedule';
import { stream, type StreamState } from './foundation/streams';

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
interface Choice {
  id: string;
  /** Counts every decision of the match from 1. */
  number: number;
  kind: 'star';
  seat: number;
  pawn: number;
  price: number;
  /**
   * The host has let a teammate answer this decision while its player is missing (Q368). It lives and ends
   * with the decision, so permission for one can never carry over to the next.
   */
  cover: boolean;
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
  /** Space of each pawn. */
  pawns: number[];
  /** `next` is hidden until the current star sells. */
  star: { space: number; next: number; price: number; activation: number };
  turn: { turnId: number; roll: number | null; stepsLeft: number; path: number[]; landed: boolean };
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
        pawns: [2 * i, 2 * i + 1].map((id) => ({ id, space: play?.pawns[id] ?? 0 })),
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
      star: play && { space: play.star.space, price: play.star.price },
      turn:
        play && move && inTurn
          ? {
              turnId: move.turn,
              team: move.team,
              pawn: move.pawn,
              activePlayerId: play.seats[move.seat - 1],
              roll: play.turn.roll,
              stepsLeft: play.turn.stepsLeft,
              path: [...play.turn.path],
              endsAt: s.endsAt,
            }
          : null,
      endsAt: s.endsAt,
      nextPlayerId: play && known ? upNext(s, play) : null,
      choice: play?.choice
        ? {
            kind: play.choice.kind,
            playerId: play.seats[play.choice.seat - 1],
            price: play.choice.price,
            cover: play.choice.cover,
          }
        : null,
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
      const { id, kind, pawn, price } = play.choice;
      me.choice = { id, kind, playerId: play.seats[play.choice.seat - 1], pawn, price, options: ['buy', 'pass'] };
    }
    if (!running) return me;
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
      return { ok: true };
    case 'tick':
      if (!timerRunning(s)) return { ok: true, unchanged: true };
      // Otherwise only the clock moves on, so a restart knows how much of the timer was used.
      if (timerDue(s, s.now)) {
        if (s.phase === 'order') beginTurn(s, s.play!, 1);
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
      const playerId = play.seats[currentMove(play).seat - 1];
      requireMissing(s, playerId);
      note(s, `The host rolls for ${nameOf(s, playerId)}`);
      return roll(s, play, playerId);
    }
    case 'letTeammateAnswer': {
      const { play } = s;
      rule(play?.choice && cmd.decisionId === decisionId(s), 'stale');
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
      closeRound(play.ledger, cmd.round);
      if (cmd.round === play.totalRounds) s.phase = 'finished';
      else beginTurn(s, play, play.turn.turnId + 1);
      return;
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
      return roll(s, play, playerId);
    }
    case 'answer': {
      const { choice } = play;
      rule(choice && cmd.choiceId === choice.id, 'stale');
      rule(mayAnswer(s, play, playerId), 'not_your_choice');
      rule(cmd.option === 'buy' || cmd.option === 'pass', 'invalid_option');
      if (cmd.option === 'buy') buyStar(s, play, choice);
      else note(s, `${nameOf(s, playerId)} passed on the star`);
      play.choice = null;
      return walk(s, play);
    }
    case 'endTurn':
      rule(cmd.turnId === play.turn.turnId, 'stale');
      rule(currentMove(play).seat === seat, 'not_your_turn');
      rule(s.phase === 'handoff', 'wrong_phase');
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
  const space = drawSite(s, TEMP_TRACK.openingStarSites);
  s.play = {
    totalRounds: roundsFor(s.settings, draw.sizes.length),
    opening,
    rolled: s.players.map(() => 0),
    // Seats run through the teams in order, and within a team in the order the wheel picked.
    seats: draw.sizes.flatMap((_, team) => membersOf(draw, team)),
    ledger: openLedger(
      opening.teams.map((t) => [...t.controllers]),
      MATCH_RULES.startingCoins,
    ),
    stars: opening.teams.map(() => 0),
    pawns: opening.teams.flatMap(() => [0, 0]),
    star: { space, next: nextSite(s, [space]), price: MATCH_RULES.starPrice, activation: 1 },
    turn: { turnId: 1, roll: null, stepsLeft: 0, path: [], landed: false },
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

function roll(s: MatchState, play: Play, playerId: PlayerId): void {
  const dice = stream(s.streams, 'dice', 1839632 + (s.seed + 34) * 997);
  const face = 1 + Math.floor(dice() * MATCH_RULES.dieSides);
  play.turn.roll = face;
  play.turn.stepsLeft = face;
  note(s, `${nameOf(s, playerId)} rolled ${face}`);
  walk(s, play);
}

function beginTurn(s: MatchState, play: Play, turnId: number): void {
  play.turn = { turnId, roll: null, stepsLeft: 0, path: [], landed: false };
  s.endsAt = null;
  play.ledger.turn = turnId;
  const { pawn } = currentMove(play);
  play.turn.path = [play.pawns[pawn]];
  s.phase = 'awaitRoll';
}

/** Moves the pawn until it needs a decision or the turn has nothing left to resolve. */
function walk(s: MatchState, play: Play): void {
  const { turn } = play;
  const { pawn, team } = currentMove(play);
  for (;;) {
    if (turn.stepsLeft > 0) {
      play.pawns[pawn] = (play.pawns[pawn] + 1) % TEMP_TRACK.spaces;
      turn.path.push(play.pawns[pawn]);
      turn.stepsLeft--;
      // The final step resolves its landing first, which can make the star affordable.
      if (turn.stepsLeft > 0 && offerStar(s, play)) return;
    } else if (!turn.landed) {
      turn.landed = true;
      land(s, play, team, play.pawns[pawn]);
      if (offerStar(s, play)) return;
    } else {
      s.phase = 'handoff';
      s.endsAt = s.now + MATCH_RULES.handoffMs;
      return;
    }
  }
}

function land(s: MatchState, play: Play, team: number, space: number): void {
  const id = `${play.turn.turnId}/landing`;
  if (TEMP_TRACK.blue.includes(space)) {
    post(play.ledger, { id, reason: 'blue', to: team, amount: MATCH_RULES.blueCoins });
    note(s, `${s.draw!.names[team]} gained ${MATCH_RULES.blueCoins} coins`);
  } else if (TEMP_TRACK.red.includes(space)) {
    // Ordinary losses take what is there and never cause debt.
    const amount = Math.min(MATCH_RULES.redCoins, available(play.ledger, team));
    if (amount) post(play.ledger, { id, reason: 'red', from: team, amount });
    note(s, `${s.draw!.names[team]} lost ${amount} coins`);
  }
}

function offerStar(s: MatchState, play: Play): boolean {
  const { star } = play;
  const { team, pawn, seat, turn } = currentMove(play);
  if (play.pawns[pawn] !== star.space) return false;
  if (available(play.ledger, team) < star.price) {
    note(s, `${s.draw!.names[team]} could not afford the star (${star.price} coins)`);
    return false;
  }
  play.choice = { id: `${turn}/star/${star.activation}`, number: ++play.decisions, kind: 'star', seat, pawn, price: star.price, cover: false };
  s.phase = 'choice';
  return true;
}

function buyStar(s: MatchState, play: Play, choice: Choice): void {
  const { star } = play;
  const { team } = currentMove(play);
  post(play.ledger, { id: choice.id, reason: 'star', from: team, amount: choice.price });
  play.stars[team]++;
  note(s, `${s.draw!.names[team]} bought a star for ${choice.price} coins`);
  const sold = star.space;
  play.star = {
    space: star.next,
    next: nextSite(s, [sold, star.next]),
    price: star.price + MATCH_RULES.starPriceRise,
    activation: star.activation + 1,
  };
}

function nextTurn(s: MatchState, play: Play): void {
  s.endsAt = null;
  const { turnId } = play.turn;
  if (turnId % play.opening.order.length === 0) s.phase = 'scheduledGame';
  else beginTurn(s, play, turnId + 1);
}

// ---------- helpers ----------

function currentMove(play: Play): Move {
  return moveAt(play.opening, play.turn.turnId);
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
  return play.choice!.cover && !isConnected(s, chooser) && teamOf(s, chooser) === teamOf(s, playerId);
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

function drawSite(s: MatchState, sites: number[]): number {
  return sites[Math.floor(stream(s.streams, 'stars', 329 + s.seed * 653)() * sites.length)];
}

const nextSite = (s: MatchState, exclude: number[]) =>
  drawSite(s, TEMP_TRACK.starSites.filter((site) => !exclude.includes(site)));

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

function timerRunning(s: MatchState): boolean {
  return s.endsAt !== null && !pauseReason(s);
}

function timerDue(s: MatchState, now: number): boolean {
  return timerRunning(s) && now >= s.endsAt!;
}

/** Freezes the running timer while paused by moving its deadline on by the length of the pause. */
function syncPause(s: MatchState): void {
  if (pauseReason(s)) {
    s.pausedAt ??= s.now;
  } else if (s.pausedAt !== null) {
    if (s.endsAt !== null) s.endsAt += s.now - s.pausedAt;
    s.pausedAt = null;
  }
}
