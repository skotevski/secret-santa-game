import type { MatchSettings, Rules, TeamDef } from './config';

export type PlayerId = string;
export type TeamId = string;

export type Phase =
  | 'lobby'
  /** Roll-off for turn order, right after Start match and before round 1. See `PublicTurnOrder`. */
  | 'turnOrder'
  | 'awaitRoll'
  | 'starDecision'
  /** The active player has moved and must end their turn (or the host ends it for them). */
  | 'turnEnd'
  | 'minigameInstructions'
  | 'minigameSubmissions'
  | 'minigameResults'
  | 'matchEnd';

export type PauseReason = 'host' | 'hostDisconnected';

export interface PublicPlayer {
  id: PlayerId;
  name: string;
  teamId: TeamId | null;
  connected: boolean;
  position: number;
  /** Joining order. Used for lobby display and the wheel; turn order (see `PublicState.turnOrder`) governs board turns. */
  order: number;
}

export interface PublicTeam {
  id: TeamId;
  name: string;
  color: string;
  coins: number;
  stars: number;
  /** Empty until a future minigame or space grants one. Shared by the team, like coins and stars. */
  items: Item[];
}

/** An item a team can hold. Nothing grants these yet; this is the shape the future feature plugs into. */
export interface Item {
  id: string;
  name: string;
  description: string;
}

export interface TurnInfo {
  turnId: number;
  /** Index of this turn within the round, 0-based. */
  index: number;
  activePlayerId: PlayerId;
  lastRoll: number | null;
  stepsRemaining: number | null;
  /**
   * Absolute engine times (comparable to `PublicState.serverNow`), or null when that timer doesn't
   * apply right now. Display only: the server decides when the deadline actually fires.
   */
  turnEndDeadline: number | null;
  awayDeadline: number | null;
  /** The roll timer while in `awaitRoll`, and the same timer on the star decision in `starDecision`. */
  rollDeadline: number | null;
  /**
   * While the shared screen is still animating the move (dice, hops, coin shower), the engine time
   * that animation is expected to end; null otherwise. Until then the mover's next action (star
   * decision or End turn) is held and its timers have not started. Cleared by the engine itself.
   */
  holdUntil: number | null;
}

/** One team's result in a minigame, as scored by the engine's shared rules (see `scoreMinigame`). */
export interface MinigamePlacement {
  teamId: TeamId;
  /** Average score over the team's players who took part; null if nobody on the team took part. */
  score: number | null;
  /** 1-based place; tied teams share a place. Null if nobody on the team took part. */
  place: number | null;
  coins: number;
}

export interface MinigameResultSummary {
  rewards: Record<TeamId, number>;
  /** Every team, best first; teams where nobody took part come last. */
  placements: MinigamePlacement[];
  /** Minigame-specific public result payload, rendered by the client's minigame view. */
  details: unknown;
}

export interface PublicMinigame {
  instanceId: number;
  gameId: string;
  title: string;
  instructions: string[];
  ready: PlayerId[];
  submitted: PlayerId[];
  /** Minigame-specific public view. Never contains hidden answers before results. */
  view: unknown;
  results: MinigameResultSummary | null;
  /**
   * Real-time minigames only, once started: absolute server-clock ms for the countdown end / live window end.
   * Null before the host starts it and for turn-based games. Clients compare against `serverNow()`
   * (see `useServerClock`), never against their own unsynced clock, and a reconnecting client resyncs
   * correctly from these same absolute values.
   */
  realtime: { startsAt: number; endsAt: number } | null;
}

export interface Standing {
  teamId: TeamId;
  place: number;
  stars: number;
  coins: number;
}

/** The latest team wheel spin, so screens can replay it. */
export interface WheelSpin {
  spinId: number;
  /** Unassigned players on the wheel when it spun, in joining order. */
  candidates: PlayerId[];
  playerId: PlayerId;
  teamId: TeamId;
}

/**
 * The turn-order roll-off, live: every player rolls once, then the match reveals the final order.
 * Present only while `phase === 'turnOrder'`. See README "Turn order" for the ordering rule.
 */
export interface PublicTurnOrder {
  /** Each player's roll so far (auto or manual); absent until that player has rolled. */
  rolls: Record<PlayerId, number>;
  /** Final turn order once everyone has rolled, else null. Same array as `PublicState.turnOrder`. */
  order: PlayerId[] | null;
  /** Tie-break explanations for the reveal screen, e.g. "Red and Blue tied on 6; Red won the tiebreak". */
  notes: string[];
  /** Absolute engine time the reveal auto-advances into round 1, once `order` is set; null until then. */
  revealDeadline: number | null;
  /** Per-player deadlines while still rolling: disconnected players auto-roll after `awaySkipSec`. */
  awayDeadlines: Record<PlayerId, number | null>;
  /** Per-player deadlines while still rolling: connected players auto-roll after `rollTimerSec`. */
  rollDeadlines: Record<PlayerId, number | null>;
}

export interface PublicState {
  roomCode: string;
  version: number;
  /** Server started with --debug: relaxed lobby rules and host test helpers. */
  debug: boolean;
  /** The engine's own clock (ms) as of this snapshot. Clients compare it to their own `Date.now()` to correct for clock skew when showing countdowns from `TurnInfo`'s deadlines. */
  serverNow: number;
  /** Host-tunable pacing settings for this room (rounds, auto end turn, away skip, roll timer). */
  settings: MatchSettings;
  phase: Phase;
  paused: boolean;
  /**
   * Engine time the current pause began, or null when not paused. Countdowns freeze at
   * `deadline - pausedAt` while paused (the engine shifts every deadline by the pause on resume).
   */
  pausedAt: number | null;
  pauseReason: PauseReason | null;
  hostConnected: boolean;
  players: PublicPlayer[];
  teams: PublicTeam[];
  /** Lobby only: the teams players can be put on (one per `teamSize` players, rounded up). */
  lobbyTeams: TeamDef[];
  /** Lobby only: the most recent wheel spin, or null. */
  lastSpin: WheelSpin | null;
  /** Turn order for board turns, decided by the roll-off. Empty until it resolves; then fixed for the match. */
  turnOrder: PlayerId[];
  /** Live roll-off view while `phase === 'turnOrder'`; null otherwise. */
  turnOrderReveal: PublicTurnOrder | null;
  rules: Rules;
  /** Where the star currently sits. Starts at `rules.starSpace` and relocates each time a team buys one. */
  starSpace: number;
  round: number;
  totalRounds: number;
  turn: TurnInfo | null;
  minigame: PublicMinigame | null;
  standings: Standing[] | null;
  log: string[];
}

export type PlayerAction = 'rollOrder' | 'roll' | 'buyStar' | 'passStar' | 'endTurn' | 'minigameReady' | 'minigameInput';

export interface PlayerPrivateState {
  playerId: PlayerId;
  name: string;
  teamId: TeamId | null;
  /** Actions this player may take right now (ignoring their own connection state). */
  actions: PlayerAction[];
  /** Minigame-specific private view (e.g. your own guess). */
  minigame: unknown;
}

export interface HostInfo {
  joinUrl: string;
  qrDataUrl: string;
}

export type Snapshot =
  | { kind: 'host'; public: PublicState; host: HostInfo }
  | { kind: 'player'; public: PublicState; me: PlayerPrivateState }
  | { kind: 'guest'; public: PublicState };

export type PlayerCommand =
  /** Turn-order roll-off, once per player per match. */
  | { type: 'rollOrder' }
  | { type: 'roll'; turnId: number }
  | { type: 'buyStar'; turnId: number }
  | { type: 'passStar'; turnId: number }
  | { type: 'endTurn'; turnId: number }
  | { type: 'minigameReady'; instanceId: number }
  | { type: 'minigameInput'; instanceId: number; input: unknown };

export type HostCommand =
  | { type: 'assignTeam'; playerId: PlayerId; teamId: TeamId | null }
  | { type: 'autoAssign' }
  /** Spin the team wheel: a random unassigned player joins the next team in turn. */
  | { type: 'spinTeam' }
  /** Take everyone off their team so the wheel can start over. */
  | { type: 'resetTeams' }
  /** Lobby: drop the player. Mid-match: remove them from the turn order; their team keeps its score. */
  | { type: 'removePlayer'; playerId: PlayerId }
  /** Lobby only: change match pacing settings (rounds, auto end turn, away skip, roll timer). */
  | { type: 'setSettings'; settings: Partial<MatchSettings> }
  | { type: 'startMatch' }
  /** Turn-order phase: skip the reveal's hold and start round 1 immediately. No-op before the order is final. */
  | { type: 'startRound' }
  | { type: 'pause' }
  | { type: 'resume' }
  | { type: 'skipTurn'; turnId: number }
  | { type: 'startMinigame'; instanceId: number }
  | { type: 'closeSubmissions'; instanceId: number }
  | { type: 'continue'; instanceId: number }
  /** Debug only: add a seat nobody holds, for testing with fewer phones. */
  | { type: 'addTestPlayer' }
  /** Debug only: perform a player command on that player's behalf. */
  | { type: 'actAs'; playerId: PlayerId; command: PlayerCommand }
  | { type: 'newRoom' };

export interface CommandEnvelope<C = PlayerCommand | HostCommand> {
  /** Unique per button press. Re-sending the same id never applies twice. */
  commandId: string;
  command: C;
}

/** `queued`: it takes its turn in a live minigame, and the real answer follows. Never sent to a device. */
export type CommandResult = { ok: true; duplicate?: boolean; queued?: boolean } | { ok: false; error: string };

export type JoinResult =
  | { ok: true; playerId: PlayerId; token: string }
  | { ok: false; error: string };

/** Socket.IO event names shared by client and server. */
export const EV = {
  snapshot: 'snapshot',
  command: 'command',
  join: 'join',
  sync: 'sync',
  sessionEnded: 'session_ended',
  authError: 'auth_error',
  replaced: 'replaced',
  /** Sent to a player's own socket when the host removes them mid-match, then the socket is disconnected. */
  removed: 'removed',
  /** NTP-style ping used by `useServerClock`: client sends `t0`, server acks with its own clock reading. */
  clockSync: 'clock_sync',
  /**
   * "Look around on the TV": the active player's phone emits `CameraMessage` payloads (see
   * `src/shared/camera.ts`); the server relays them (validated, clamped, and only from that player)
   * to the host socket under the same event name, adding `playerId`/`name`. Presentational only —
   * never a command, never journaled. See `src/server/room.ts`.
   */
  camera: 'camera',
} as const;

/** What the host receives after the server relays and annotates a player's `CameraMessage`. */
export interface CameraFeedMessage {
  playerId: PlayerId;
  name: string;
  active: boolean;
  view?: { x: number; y: number; w: number; h: number };
}

export interface HandshakeAuth {
  role: 'host' | 'player';
  hostKey?: string;
  room?: string;
  token?: string;
  /** Greybox only: a computer player, whose program knows the key that this server was started with. `n` counts them from 1. */
  bot?: { key: string; n: number };
}
