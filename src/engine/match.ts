import { teamDef } from '../shared/config';
import { checkName } from '../shared/lobby';
import {
  MATCH_RULES,
  TEMP_TRACK,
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
  kind: 'star';
  seat: number;
  pawn: number;
  price: number;
}

interface Play {
  totalRounds: number;
  opening: Opening;
  /** Player holding each seat. Seat 1 is index 0. */
  seats: PlayerId[];
  ledger: Ledger;
  stars: number[];
  /** Space of each pawn. */
  pawns: number[];
  /** `next` is hidden until the current star sells. */
  star: { space: number; next: number; price: number; activation: number };
  turn: { turnId: number; roll: number | null; stepsLeft: number; path: number[]; landed: boolean; endsAt: number | null };
  choice: Choice | null;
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
  players: { id: PlayerId; name: string; connected: boolean }[];
  streams: StreamState;
  play: Play | null;
  /** Recently accepted commands per sender, oldest first. */
  accepted: Record<string, { id: string; command: string }[]>;
  log: string[];
}

type Applied = { ok: true; duplicate?: boolean; unchanged?: boolean };

/** Older ids can be forgotten: a turn or choice command that old is refused as stale anyway. */
const REMEMBERED_COMMANDS = 64;
const MAX_COMMAND_ID = 64;
const MAX_COMMAND_LENGTH = 500;
const LOG_LIMIT = 12;
/** How often the clock is saved during a handoff. A crash can give back at most this much of the timer. */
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
      players: [],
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
    if (handoffDue(this.state, this.now)) return this.apply({ kind: 'tick', now }).ok;
    if (handoffRunning(this.state) && this.now - this.state.now >= CLOCK_SAVE_MS) this.apply({ kind: 'tick', now });
    return false;
  }

  publicState(): MatchPublicState {
    const { play, players } = this.state;
    const move = play && currentMove(play);
    const paused = pauseReason(this.state);
    return {
      roomCode: this.state.roomCode,
      version: this.state.version,
      serverNow: this.now,
      phase: this.state.phase,
      paused: paused !== null,
      pauseReason: paused,
      hostConnected: this.state.hostConnected,
      players: players.map((p) => ({ ...p, team: play ? teamOf(play, p.id) : null })),
      teams: play
        ? play.opening.teams.map((t, i) => ({
            name: teamDef(i).name,
            color: teamDef(i).color,
            coins: play.ledger.cash[i],
            stars: play.stars[i],
            pawns: [2 * i, 2 * i + 1].map((id) => ({ id, space: play.pawns[id] })),
            controllers: t.controllers.map((seat) => play.seats[seat - 1]),
          }))
        : [],
      order: play ? [...play.opening.order] : [],
      round: move?.round ?? 0,
      totalRounds: play?.totalRounds ?? 0,
      star: play && { space: play.star.space, price: play.star.price },
      turn:
        play && move && ['awaitRoll', 'choice', 'handoff'].includes(this.state.phase)
          ? {
              turnId: move.turn,
              team: move.team,
              pawn: move.pawn,
              activePlayerId: play.seats[move.seat - 1],
              roll: play.turn.roll,
              stepsLeft: play.turn.stepsLeft,
              path: [...play.turn.path],
              endsAt: play.turn.endsAt,
            }
          : null,
      choice: play?.choice
        ? { kind: play.choice.kind, playerId: play.seats[play.choice.seat - 1], price: play.choice.price }
        : null,
      log: [...this.state.log],
    };
  }

  privateState(playerId: PlayerId): MatchPrivateState | null {
    const { play, phase, players } = this.state;
    const player = players.find((p) => p.id === playerId);
    if (!player) return null;
    const me: MatchPrivateState = { playerId, name: player.name, team: null, pawns: [], actions: [], choice: null };
    if (!play) return me;
    const seat = play.seats.indexOf(playerId) + 1;
    me.team = teamOf(play, playerId);
    me.pawns = Object.entries(pawnControllers(play.opening, play.turn.turnId, me.team!))
      .filter(([, controller]) => controller === seat)
      .map(([pawn]) => Number(pawn));
    if (play.choice?.seat === seat) {
      const { id, kind, pawn, price } = play.choice;
      me.choice = { id, kind, pawn, price, options: ['buy', 'pass'] };
    }
    if (pauseReason(this.state)) return me;
    const mine = currentMove(play).seat === seat;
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
      rule(s.phase === 'lobby', 'match_started');
      rule(s.players.length < MATCH_RULES.maxPlayers, 'room_full');
      const checked = checkName(input.name, s.players, MATCH_RULES.maxNameLength);
      rule(checked.ok, checked.ok ? '' : checked.error);
      s.players.push({ id: `p${s.players.length + 1}`, name: checked.name, connected: true });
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
      return { ok: true };
    }
    case 'recovered':
      s.hostConnected = false;
      for (const p of s.players) p.connected = false;
      s.recovered = isActive(s);
      syncPause(s);
      return { ok: true };
    case 'tick':
      if (!handoffRunning(s)) return { ok: true, unchanged: true };
      // Otherwise only the clock moves on, so a restart knows how much of the timer was used.
      if (handoffDue(s, s.now)) nextTurn(s, s.play!);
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
  switch (cmd.type) {
    case 'startMatch':
      rule(s.phase === 'lobby', 'wrong_phase');
      return startMatch(s, cmd.rounds ?? MATCH_RULES.defaultRounds, cmd.trio ?? false);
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
      rule(!pauseReason(s), 'paused');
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
  const { play } = s;
  rule(play, 'wrong_phase');
  const seat = play.seats.indexOf(playerId) + 1;
  switch (cmd.type) {
    case 'roll': {
      rule(cmd.turnId === play.turn.turnId, 'stale');
      rule(currentMove(play).seat === seat, 'not_your_turn');
      rule(s.phase === 'awaitRoll', 'wrong_phase');
      const dice = stream(s.streams, 'dice', 1839632 + (s.seed + 34) * 997);
      const roll = 1 + Math.floor(dice() * MATCH_RULES.dieSides);
      play.turn.roll = roll;
      play.turn.stepsLeft = roll;
      note(s, `${nameOf(s, playerId)} rolled ${roll}`);
      return walk(s, play);
    }
    case 'answer': {
      const { choice } = play;
      rule(choice && cmd.choiceId === choice.id, 'stale');
      rule(choice.seat === seat, 'not_your_choice');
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

function startMatch(s: MatchState, rounds: number, trio: boolean): void {
  const players = s.players.length;
  rule(players >= MATCH_RULES.minPlayers, 'not_enough_players');
  rule(s.players.every((p) => p.connected), 'players_disconnected');
  rule(Number.isInteger(rounds) && rounds >= 1 && rounds <= MATCH_RULES.maxRounds, 'invalid_settings');
  rule(typeof trio === 'boolean', 'invalid_settings');
  rule(!trio || MATCH_RULES.trioPlayers.includes(players), 'trio_not_available');

  const opening = rollOpening({ players, trio, seed: s.seed }, s.streams);
  const space = drawSite(s, TEMP_TRACK.openingStarSites);
  const play: Play = {
    totalRounds: rounds,
    opening,
    // Joining order until the team wheel arrives in Stage 2.
    seats: s.players.map((p) => p.id),
    ledger: openLedger(
      opening.teams.map((t) => [...t.controllers]),
      MATCH_RULES.startingCoins,
    ),
    stars: opening.teams.map(() => 0),
    pawns: opening.teams.flatMap(() => [0, 0]),
    star: { space, next: nextSite(s, [space]), price: MATCH_RULES.starPrice, activation: 1 },
    turn: { turnId: 0, roll: null, stepsLeft: 0, path: [], landed: false, endsAt: null },
    choice: null,
  };
  s.play = play;
  beginTurn(s, play, 1);
}

function beginTurn(s: MatchState, play: Play, turnId: number): void {
  play.turn = { turnId, roll: null, stepsLeft: 0, path: [], landed: false, endsAt: null };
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
      turn.endsAt = s.now + MATCH_RULES.handoffMs;
      return;
    }
  }
}

function land(s: MatchState, play: Play, team: number, space: number): void {
  const id = `${play.turn.turnId}/landing`;
  if (TEMP_TRACK.blue.includes(space)) {
    post(play.ledger, { id, reason: 'blue', to: team, amount: MATCH_RULES.blueCoins });
    note(s, `${teamDef(team).name} gained ${MATCH_RULES.blueCoins} coins`);
  } else if (TEMP_TRACK.red.includes(space)) {
    // Ordinary losses take what is there and never cause debt.
    const amount = Math.min(MATCH_RULES.redCoins, available(play.ledger, team));
    if (amount) post(play.ledger, { id, reason: 'red', from: team, amount });
    note(s, `${teamDef(team).name} lost ${amount} coins`);
  }
}

function offerStar(s: MatchState, play: Play): boolean {
  const { star } = play;
  const { team, pawn, seat, turn } = currentMove(play);
  if (play.pawns[pawn] !== star.space) return false;
  if (available(play.ledger, team) < star.price) {
    note(s, `${teamDef(team).name} could not afford the star (${star.price} coins)`);
    return false;
  }
  play.choice = { id: `${turn}/star/${star.activation}`, kind: 'star', seat, pawn, price: star.price };
  s.phase = 'choice';
  return true;
}

function buyStar(s: MatchState, play: Play, choice: Choice): void {
  const { star } = play;
  const { team } = currentMove(play);
  post(play.ledger, { id: choice.id, reason: 'star', from: team, amount: choice.price });
  play.stars[team]++;
  note(s, `${teamDef(team).name} bought a star for ${choice.price} coins`);
  const sold = star.space;
  play.star = {
    space: star.next,
    next: nextSite(s, [sold, star.next]),
    price: star.price + MATCH_RULES.starPriceRise,
    activation: star.activation + 1,
  };
}

function nextTurn(s: MatchState, play: Play): void {
  play.turn.endsAt = null;
  const { turnId } = play.turn;
  if (turnId % play.opening.order.length === 0) s.phase = 'scheduledGame';
  else beginTurn(s, play, turnId + 1);
}

// ---------- helpers ----------

function currentMove(play: Play): Move {
  return moveAt(play.opening, play.turn.turnId);
}

function teamOf(play: Play, playerId: PlayerId): number {
  const seat = play.seats.indexOf(playerId) + 1;
  return play.opening.teams.findIndex((t) => t.controllers.includes(seat));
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

function handoffRunning(s: MatchState): boolean {
  return s.phase === 'handoff' && s.play?.turn.endsAt != null && !pauseReason(s);
}

function handoffDue(s: MatchState, now: number): boolean {
  return handoffRunning(s) && now >= s.play!.turn.endsAt!;
}

/** Freezes the handoff timer while paused by moving its deadline on by the length of the pause. */
function syncPause(s: MatchState): void {
  if (pauseReason(s)) {
    s.pausedAt ??= s.now;
  } else if (s.pausedAt !== null) {
    if (s.play?.turn.endsAt) s.play.turn.endsAt += s.now - s.pausedAt;
    s.pausedAt = null;
  }
}
