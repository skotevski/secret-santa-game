import type { BoardState, LeverId, SpaceId } from './board';
import type { TurnEvent } from './turnEvents';
import type { HostInfo, PlayerId } from './types';

/**
 * Greybox match (Milestone 2). It runs beside the original game, whose rules stay in `config.ts`.
 * Coin values are the approved trial settings from docs/handoff.md.
 */
export const MATCH_RULES = {
  /** Change this when an update would make a saved match replay differently. */
  version: 'greybox-5',
  minPlayers: 3,
  maxPlayers: 10,
  trioPlayers: [7, 9] as number[],
  maxRounds: 100,
  startingCoins: 15,
  starPrice: 15,
  starPriceRise: 2,
  blueCoins: 3,
  redCoins: 3,
  /** Blue and Red count double in this many rounds at the end. */
  doubledRounds: 6,
  dieSides: 6,
  /**
   * Q294: the turn passes on by itself this long after nothing is left to do, counted from when the pawn has
   * finished moving on screen. Never answers a choice.
   */
  handoffMs: 5_000,
  /** How long the turn order stays up before round 1 starts by itself. The host can start sooner. */
  orderMs: 20_000,
  /** How long the result of a scheduled game stays up before the next round starts by itself. */
  gameResultMs: 12_000,
  maxNameLength: 16,
};

/** Fixed marks that go with the team colours, so teams never depend on colour alone (Q317, Q364). */
export const TEAM_SHAPES = ['circle', 'triangle', 'square', 'diamond', 'cross', 'hexagon'] as const;
export type TeamShape = (typeof TEAM_SHAPES)[number];

/**
 * `standard` aims for about 90 minutes and `slower` suits a group that takes its time. Both are estimates
 * from Milestone 1 that no real group has checked yet. `test` is the short greybox match and `reference` the
 * length the simulations used.
 */
export type MatchLength = 'standard' | 'slower' | 'test' | 'reference' | 'custom';

/** Rounds by number of teams (docs/round-39/STAGE-7.md). */
const ROUND_GUIDE: Record<number, { standard: number; slower: number }> = {
  2: { standard: 58, slower: 52 },
  3: { standard: 48, slower: 44 },
  4: { standard: 40, slower: 36 },
  5: { standard: 36, slower: 32 },
  6: { standard: 32, slower: 28 },
};

export interface GreyboxSettings {
  /** Seven or nine players only: one team of three instead of a player on their own. */
  trio: boolean;
  length: MatchLength;
  customRounds: number;
}

export function roundsFor({ length, customRounds }: GreyboxSettings, teams: number): number {
  if (length === 'custom') return customRounds;
  if (length === 'test') return 10;
  if (length === 'reference') return 40;
  return ROUND_GUIDE[Math.min(6, Math.max(2, teams))][length];
}

/** Players per team, fixed before the draw. The last team is the odd one: a solo, or the trio. */
export function teamSizes(players: number, trio: boolean): number[] {
  const teams = trio ? Math.floor(players / 2) : Math.ceil(players / 2);
  return Array.from({ length: teams }, (_, i) => (i < teams - 1 ? 2 : players - 2 * i));
}

/** The team the next spin fills: the one after the last team filled, skipping full teams (Q275). */
export function nextDrawTeam(sizes: readonly number[], picks: readonly { team: number }[]): number | null {
  if (picks.length >= sizes.reduce((sum, n) => sum + n, 0)) return null;
  let team = picks.at(-1)?.team ?? -1;
  do team = (team + 1) % sizes.length;
  while (picks.filter((p) => p.team === team).length >= sizes[team]);
  return team;
}

/** Why the team draw can't start yet, or null. */
export function drawProblem(players: readonly { connected: boolean }[]): string | null {
  if (players.length < MATCH_RULES.minPlayers) return 'not_enough_players';
  return players.every((p) => p.connected) ? null : 'players_disconnected';
}

export const pawnLetter = (pawn: number) => (pawn % 2 ? 'B' : 'A');

export type MatchPhase =
  /** Joining and settings. */
  | 'lobby'
  /** The team wheel. The roster is locked. */
  | 'draw'
  /** What the game is about, while everyone gets ready. Settings are locked. */
  | 'intro'
  /** Everyone rolls for turn order. */
  | 'opening'
  /** The turn order is explained, then round 1 starts. */
  | 'order'
  | 'awaitRoll'
  | 'choice'
  | 'handoff'
  /** The result of the game that ends a round. */
  | 'scheduledGame'
  | 'finished';
export type MatchPauseReason = 'host' | 'hostDisconnected' | 'recovered';

/**
 * A decision the match is waiting for. `options` are the only answers it accepts: `buy` or `pass`, `pull` or
 * `pass`, or the space to step to.
 */
export type MatchDecision =
  | { kind: 'star'; price: number; options: ('buy' | 'pass')[] }
  | { kind: 'lever'; lever: LeverId; options: ('pull' | 'pass')[] }
  /** `from` is the fork the pawn is standing on. */
  | { kind: 'route'; from: SpaceId; options: SpaceId[] };

/**
 * Decisions the host may hand to a teammate while the player is missing: buying a star (Q368), levers and roads
 * (Q371). For any other kind the match waits for the player, until a decision of its own says otherwise.
 */
export const COVERABLE: readonly MatchDecision['kind'][] = ['star', 'lever', 'route'];

export type MatchPlayerCommand =
  | { type: 'rename'; name: string }
  /** `drawId` keeps a late rename from an undone draw off the player's new team. */
  | { type: 'renameTeam'; drawId: string; name: string }
  | { type: 'ready' }
  /** `die` counts this player's own opening dice from 1. Solo players have two. */
  | { type: 'openingRoll'; die: number }
  | { type: 'roll'; turnId: number }
  | { type: 'answer'; choiceId: string; option: string }
  | { type: 'endTurn'; turnId: number };

export type MatchHostCommand =
  | { type: 'setMatch'; settings: Partial<GreyboxSettings> }
  | { type: 'removePlayer'; playerId: PlayerId }
  /** Commands about a draw name the one they mean (`MatchPublicState.drawId`), so a late one can't touch another. */
  | { type: 'startDraw'; drawId: string }
  /** `spin` counts from 1, so a repeated press never spins twice. */
  | { type: 'spin'; drawId: string; spin: number }
  /** Undoes the whole draw so people can join or leave. The next draw is a new random one. */
  | { type: 'cancelDraw'; drawId: string }
  | { type: 'startIntro'; drawId: string }
  /** Starts the opening rolls without waiting for everyone to be ready. */
  | { type: 'startOpening' }
  /** Q369: reveals the die a disconnected player would have rolled. */
  | { type: 'openingRollFor'; playerId: PlayerId; die: number }
  /** Ends the look at the turn order early. */
  | { type: 'startRounds' }
  /** Q367: rolls for a disconnected player. */
  | { type: 'rollFor'; turnId: number }
  /** Q368 and Q371: lets a teammate answer this one decision while the player is disconnected. */
  | { type: 'letTeammateAnswer'; decisionId: string }
  | { type: 'pause' }
  /** Also the confirmation that a match recovered after a restart may continue. */
  | { type: 'resume' }
  /** Moves on from the result of the round's scheduled game without waiting. */
  | { type: 'finishRound'; round: number };

export interface MatchPublicTeam {
  name: string;
  color: string;
  shape: TeamShape;
  /** Players it has room for. */
  size: number;
  /** Members in the order the wheel picked them. */
  members: PlayerId[];
  coins: number;
  stars: number;
  pawns: { id: number; space: SpaceId }[];
  /** Members in the order they take turns. Empty until the opening rolls are done. */
  controllers: PlayerId[];
  /** Pawns in the order they move, starting in round 1. Empty until the opening rolls are done. */
  pawnOrder: number[];
}

export interface MatchPublicGame {
  round: number;
  /** Everyone played, rather than one player from each team. */
  everyone: boolean;
  finale: boolean;
  players: PlayerId[];
  winners: PlayerId[];
  /** Teams that were paid, and how much each. A team is paid once however many of its players won. */
  teams: number[];
  coins: number;
  /** The result was made up because no minigame exists yet. */
  simulated: boolean;
}

export interface MatchPublicState {
  roomCode: string;
  version: number;
  /** Server clock for this snapshot. Compare it with `endsAt`. */
  serverNow: number;
  phase: MatchPhase;
  paused: boolean;
  pauseReason: MatchPauseReason | null;
  pausedAt: number | null;
  hostConnected: boolean;
  players: { id: PlayerId; name: string; connected: boolean; team: number | null; ready: boolean }[];
  settings: GreyboxSettings & { rounds: number; sizes: number[] };
  /** Empty in the lobby. */
  teams: MatchPublicTeam[];
  /** The draw in progress. In the lobby, the one that would start next. Never used twice, in any room. */
  drawId: string;
  draw: {
    /** The team the next spin fills, or null once everyone has a team. */
    nextTeam: number | null;
    /** Spins so far. The next one is `spins + 1`. */
    spins: number;
    last: { spinId: number; candidates: PlayerId[]; playerId: PlayerId; team: number } | null;
  } | null;
  opening: {
    /** By team. A face stays null until that die has been rolled. */
    teams: { dice: { playerId: PlayerId; scoring: boolean; face: number | null }[]; total: number | null }[];
    /** How ties were settled. Empty until every die is rolled. */
    notes: string[];
  } | null;
  /** Teams in turn order. Empty until the opening rolls are done. */
  order: number[];
  round: number;
  totalRounds: number;
  /** Whether Blue and Red count double this round. */
  doubled: boolean;
  board: BoardState | null;
  /** `next` is the queued site, and stays null until a pawn comes close enough to reveal it. */
  star: { site: SpaceId; price: number; next: SpaceId | null } | null;
  turn: {
    turnId: number;
    team: number;
    pawn: number;
    activePlayerId: PlayerId;
    roll: number | null;
    stepsLeft: number;
    /** Where the pawn stood when the turn began. */
    from: SpaceId;
    /** Everything that has happened this turn, in order. */
    events: TurnEvent[];
    /** How many of them the screens had already shown before the last roll or answer. */
    seen: number;
    /**
     * When the screens have finished showing `events`. Null means they have, so the match is ready for the next
     * roll, answer or end of turn. Every screen plays the events back to end at this moment.
     */
    readyAt: number | null;
    /** When the turn passes on by itself, once nothing is left to do. */
    endsAt: number | null;
  } | null;
  /** When the current screen moves on by itself: the turn order, a finished turn or a game's result. */
  endsAt: number | null;
  /** Who takes the turn after this one, so they can be warned (Q289, Q325). */
  nextPlayerId: PlayerId | null;
  /** What the room is waiting for. Only `playerId` can answer, unless the host let a teammate `cover`. */
  choice: (MatchDecision & { playerId: PlayerId; pawn: number; cover: boolean }) | null;
  /** The scheduled game that ended this round, while its result is up. */
  game: MatchPublicGame | null;
  /** Everyone the match can't continue without right now. Alert the host if one of them is disconnected. */
  waitingFor: PlayerId[];
  log: string[];
}

export interface MatchPrivateState {
  playerId: PlayerId;
  name: string;
  team: number | null;
  /** Pawns this player currently decides for. Empty until the opening rolls are done. */
  pawns: number[];
  /** Commands the server would accept from this player right now. Empty while a move is still being shown. */
  actions: MatchPlayerCommand['type'][];
  /** This player's next opening die, counting from 1. */
  openingDie: number | null;
  /** `playerId` is whose decision it is, which can be a missing teammate's. */
  choice: (MatchDecision & { id: string; playerId: PlayerId; pawn: number }) | null;
}

export type MatchSnapshot =
  /** `decisionId` names the pending decision, so the host can hand over that one only. It can't be used to answer. */
  | { kind: 'host'; public: MatchPublicState; host: HostInfo & { decisionId: string | null } }
  | { kind: 'player'; public: MatchPublicState; me: MatchPrivateState }
  | { kind: 'guest'; public: MatchPublicState };

// ---------- connection health (never saved, and no effect on the match) ----------

/** `blocked` means the page isn't secure (plain http), where browsers withhold motion. */
export const MOTION_RESULTS = ['works', 'denied', 'blocked', 'none'] as const;
export type MotionResult = (typeof MOTION_RESULTS)[number];
export type Quality = 'good' | 'fair' | 'poor';

export interface HealthSummary {
  quality: Quality;
  typicalMs: number;
  worstMs: number;
  /** Checks that got no answer. */
  missed: number;
  checks: number;
}

export interface DeviceHealth {
  recent: HealthSummary | null;
  /** The last result of the check the host runs before play. */
  check: HealthSummary | null;
  /** Times this phone has dropped out since the server started. */
  drops: number;
  motion: MotionResult | null;
}

export interface HealthReport {
  checking: boolean;
  devices: Record<PlayerId, DeviceHealth>;
}

/** Socket events only the greybox uses. */
export const GREYBOX_EV = {
  /** Server to phone, answered at once. Carries the phone's own latest quality. */
  probe: 'greybox_probe',
  /** Server to host: a `HealthReport`. */
  health: 'greybox_health',
  /** Host to server: run the check before play. */
  startCheck: 'greybox_start_check',
  /** Phone to server: a `MotionResult`. */
  motion: 'greybox_motion',
} as const;
