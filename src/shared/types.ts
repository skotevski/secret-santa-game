import type { Rules, TeamDef } from './config';

export type PlayerId = string;
export type TeamId = string;

export type Phase =
  | 'lobby'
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
  /** Joining order; also the fixed turn order. */
  order: number;
}

export interface PublicTeam {
  id: TeamId;
  name: string;
  color: string;
  coins: number;
  stars: number;
}

export interface TurnInfo {
  turnId: number;
  /** Index of this turn within the round, 0-based. */
  index: number;
  activePlayerId: PlayerId;
  lastRoll: number | null;
  stepsRemaining: number | null;
}

export interface MinigameResultSummary {
  rewards: Record<TeamId, number>;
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

export interface PublicState {
  roomCode: string;
  version: number;
  /** Server started with --debug: relaxed lobby rules and host test helpers. */
  debug: boolean;
  phase: Phase;
  paused: boolean;
  pauseReason: PauseReason | null;
  hostConnected: boolean;
  players: PublicPlayer[];
  teams: PublicTeam[];
  /** Lobby only: the teams players can be put on (one per `teamSize` players, rounded up). */
  lobbyTeams: TeamDef[];
  /** Lobby only: the most recent wheel spin, or null. */
  lastSpin: WheelSpin | null;
  rules: Rules;
  round: number;
  totalRounds: number;
  turn: TurnInfo | null;
  minigame: PublicMinigame | null;
  standings: Standing[] | null;
  log: string[];
}

export type PlayerAction = 'roll' | 'buyStar' | 'passStar' | 'endTurn' | 'minigameReady' | 'minigameInput';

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
  | { type: 'removePlayer'; playerId: PlayerId }
  | { type: 'startMatch' }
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

export type CommandResult = { ok: true; duplicate?: boolean } | { ok: false; error: string };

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
  /** NTP-style ping used by `useServerClock`: client sends `t0`, server acks with its own clock reading. */
  clockSync: 'clock_sync',
} as const;

export interface HandshakeAuth {
  role: 'host' | 'player';
  hostKey?: string;
  room?: string;
  token?: string;
}
