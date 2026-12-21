import {
  DEFAULT_SETTINGS,
  RULES,
  TEAM_DEFS,
  lobbyTeams,
  teamDef,
  teamDefById,
  validateSettings,
  type MatchSettings,
  type Rules,
} from '../shared/config';
import type {
  CommandEnvelope,
  CommandResult,
  HostCommand,
  Item,
  MinigameResultSummary,
  Phase,
  PlayerAction,
  PlayerCommand,
  PlayerId,
  PlayerPrivateState,
  PublicState,
  Standing,
  TeamId,
  WheelSpin,
} from '../shared/types';
import { nextSpinTeam, startProblem } from '../shared/lobby';
import { defaultRegistry, type MinigameRegistry } from './minigames/registry';
import { scoreMinigame, sharedMinigameInstructions } from './minigames/scoring';
import type { MinigameContext, MinigameDefinition } from './minigames/types';
import { mathRng, type Rng } from './rng';

interface Player {
  id: PlayerId;
  name: string;
  teamId: TeamId | null;
  connected: boolean;
  position: number;
  order: number;
}

interface Team {
  id: TeamId;
  name: string;
  color: string;
  coins: number;
  stars: number;
  /** Nothing grants these yet; see `PublicTeam.items` in shared/types.ts. */
  items: Item[];
}

/**
 * Live state for the `turnOrder` phase (see `PublicTurnOrder`). Exists only while that phase is active;
 * the resolved order itself lives on in `GameEngine.turnOrder` afterwards.
 */
interface TurnOrderState {
  rolls: Record<PlayerId, number>;
  awayDeadlines: Record<PlayerId, number | null>;
  rollDeadlines: Record<PlayerId, number | null>;
  order: PlayerId[] | null;
  revealDeadline: number | null;
  notes: string[];
}

/** How long the final order stays on screen before round 1 starts on its own. */
const TURN_ORDER_REVEAL_MS = 5_000;

interface Turn {
  turnId: number;
  index: number;
  activePlayerId: PlayerId;
  lastRoll: number | null;
  stepsRemaining: number | null;
  starOffered: boolean;
  /** Absolute engine times; null when that timer isn't running right now. See `refreshTurnDeadlines`. */
  turnEndDeadline: number | null;
  awayDeadline: number | null;
  /** The roll timer in `awaitRoll`; the same timer on the star decision in `starDecision`. */
  rollDeadline: number | null;
  /** While the TV animates the move: the mover's next action and its timers wait until then. See `continueMove`. */
  holdUntil: number | null;
}

interface MinigameRun {
  instanceId: number;
  def: MinigameDefinition;
  ctx: MinigameContext | null;
  state: unknown;
  ready: Set<PlayerId>;
  results: MinigameResultSummary | null;
  /** Real-time games only: absolute server time for the live window, set once the host starts it. */
  realtime: { startsAt: number; endsAt: number } | null;
}

export interface EngineOptions {
  roomCode: string;
  rng?: Rng;
  rules?: Rules;
  registry?: MinigameRegistry;
  /** Playtest mode: relaxed lobby rules and host-only test helpers. */
  debug?: boolean;
}

const TEAM_ORDER = TEAM_DEFS.map((t) => t.id);
const LOG_LIMIT = 8;
const MAX_COMMAND_ID = 64;

const fail = (error: string): CommandResult => ({ ok: false, error });
const OK: CommandResult = { ok: true };
/**
 * High-frequency real-time inputs (tap reports every ~150-250ms) get their own small, bounded dedupe store
 * instead of the main `processed` map, so a long tapping burst can't grow it without limit. One-shot commands
 * (roll, buyStar, minigameInput on a turn-based game, …) are rare enough per match that the main map is left
 * unbounded, same as before. See `dedupeStoreFor`.
 */
const MAX_REALTIME_DEDUPE = 64;

/**
 * Authoritative game engine. Pure in-memory logic; knows nothing about sockets or rendering.
 * All mutations go through commands or connection updates, and every accepted change bumps `version`.
 */
export class GameEngine {
  readonly roomCode: string;
  readonly rules: Rules;
  readonly debug: boolean;
  private rng: Rng;
  private registry: MinigameRegistry;

  private phase: Phase = 'lobby';
  private players: Player[] = [];
  private teams: Team[] = [];
  private nextPlayerNum = 1;
  private joinCounter = 0;
  private hostConnected = false;
  private pausedByHost = false;
  private settings: MatchSettings = { ...DEFAULT_SETTINGS };
  /** Engine time when the match most recently became paused, or null while unpaused. See `syncPauseTracking`. */
  private pauseStartedAt: number | null = null;
  private round = 0;
  /** The roll-off's turn order; empty until it resolves. Even rounds play it reversed, see `roundOrderFor`. */
  private turnOrder: PlayerId[] = [];
  /** This round's turn order: `turnOrder`, reversed by whole teams in even rounds (see `roundOrderFor`). Empty before round 1. */
  private roundOrder: PlayerId[] = [];
  /** Live only while `phase === 'turnOrder'`. See `TurnOrderState`. */
  private turnOrderState: TurnOrderState | null = null;
  private turn: Turn | null = null;
  private turnCounter = 0;
  private minigame: MinigameRun | null = null;
  private minigameCounter = 0;
  private standings: Standing[] | null = null;
  private log: string[] = [];
  private lastSpin: WheelSpin | null = null;
  private spinCounter = 0;
  /** Where the star currently sits; relocates on each purchase. Starts at `rules.starSpace`. */
  private starSpace: number;
  private processed = new Map<string, CommandResult>();
  /** Bounded dedupe store for high-frequency real-time inputs; see `MAX_REALTIME_DEDUPE`. */
  private realtimeInputDedupe = new Map<string, CommandResult>();
  version = 0;
  /**
   * Server time in ms of the latest input. The engine never reads the clock (or Math.random) itself: time arrives
   * as `now` with each input and through `tick`, and randomness through `rng`. Given the same inputs in the same
   * order, the engine reaches the same state, which is what makes a room replayable after a server restart.
   */
  private now = 0;

  constructor(opts: EngineOptions) {
    this.roomCode = opts.roomCode;
    this.rules = opts.rules ?? RULES;
    this.debug = opts.debug ?? false;
    this.rng = opts.rng ?? mathRng;
    this.registry = opts.registry ?? defaultRegistry();
    this.starSpace = this.rules.starSpace;
  }

  // ---------- lobby & connections ----------

  addPlayer(name: string, now?: number): { ok: true; playerId: PlayerId } | { ok: false; error: string } {
    this.at(now);
    if (this.phase !== 'lobby') return { ok: false, error: 'match_started' };
    const clean = typeof name === 'string' ? name.trim().replace(/\s+/g, ' ') : '';
    if (!clean) return { ok: false, error: 'name_required' };
    if (clean.length > this.rules.maxNameLength) return { ok: false, error: 'name_too_long' };
    if (this.players.some((p) => p.name.toLowerCase() === clean.toLowerCase()))
      return { ok: false, error: 'name_taken' };
    const player: Player = {
      id: `p${this.nextPlayerNum++}`,
      name: clean,
      teamId: null,
      connected: true,
      position: 0,
      order: this.joinCounter++,
    };
    this.players.push(player);
    this.addLog(`${clean} joined`);
    this.changed();
    return { ok: true, playerId: player.id };
  }

  hasPlayer(id: PlayerId): boolean {
    return this.players.some((p) => p.id === id);
  }

  setPlayerConnected(id: PlayerId, connected: boolean, now?: number): void {
    this.at(now);
    const p = this.player(id);
    if (!p || p.connected === connected) return;
    p.connected = connected;
    // The away-skip timer restarts (rather than resumes) on every disconnect, and stops while connected;
    // the roll timer only ever runs for a connected player, so it starts fresh here too.
    if (this.turn && this.turn.activePlayerId === id) {
      this.turn.awayDeadline = !connected && this.settings.awaySkipSec !== null ? this.now + this.settings.awaySkipSec * 1000 : null;
      if (this.phase === 'awaitRoll' || (this.phase === 'starDecision' && this.turn.holdUntil === null)) {
        this.turn.rollDeadline = connected && this.settings.rollTimerSec !== null ? this.now + this.settings.rollTimerSec * 1000 : null;
      }
    }
    if (this.phase === 'turnOrder') this.refreshOrderDeadline(id);
    this.changed();
  }

  setHostConnected(connected: boolean, now?: number): void {
    this.at(now);
    if (this.hostConnected === connected) return;
    this.hostConnected = connected;
    this.syncPauseTracking();
    this.changed();
  }

  get isPaused(): boolean {
    return this.matchActive && (this.pausedByHost || !this.hostConnected);
  }

  private get matchActive(): boolean {
    return this.phase !== 'lobby' && this.phase !== 'matchEnd';
  }

  // ---------- time ----------

  /** The engine's current time (ms), as last given by an input or `tick`. */
  get clock(): number {
    return this.now;
  }

  /**
   * Moves the engine's clock forward and applies anything that is due (deadlines, real-time minigames).
   * The server calls this several times a second. Returns true when the state changed and should be broadcast.
   */
  tick(now: number): boolean {
    const before = this.version;
    this.at(now);
    this.onTick();
    return this.version !== before;
  }

  /** Time-based rules hook in here. Anything that changes state must call `changed()`. */
  private onTick(): void {
    this.syncPauseTracking();
    this.tickMinigame();
    if (this.isPaused) return;
    if (this.phase === 'turnOrder') {
      this.tickTurnOrder();
      return;
    }
    if (!this.turn) return;
    const turn = this.turn;
    if (turn.awayDeadline !== null && this.now >= turn.awayDeadline) {
      this.applySkipLikeAction('away');
      this.changed();
      return;
    }
    if (turn.holdUntil !== null && this.now >= turn.holdUntil) {
      // The TV has finished showing the move: the mover can act now, and their timers start.
      turn.holdUntil = null;
      this.refreshActionDeadlines();
      this.changed();
      return;
    }
    if (turn.rollDeadline !== null && this.now >= turn.rollDeadline) {
      if (this.phase === 'starDecision') this.performAutoPass();
      else this.performAutoRoll();
      this.changed();
      return;
    }
    if (turn.turnEndDeadline !== null && this.now >= turn.turnEndDeadline) {
      this.performAutoEndTurn();
      this.changed();
      return;
    }
  }

  /**
   * Time-based rules for the `turnOrder` phase: auto-rolls whoever's deadline has passed (disconnected
   * players via `awaySkipSec`, slow-but-connected players via `rollTimerSec`, mirroring board turns),
   * and once the order is final, starts round 1 on its own once the reveal's hold time is up.
   */
  private tickTurnOrder(): void {
    const st = this.turnOrderState;
    if (!st) return;
    if (st.order) {
      if (st.revealDeadline !== null && this.now >= st.revealDeadline) {
        this.beginFirstRound();
        this.changed();
      }
      return;
    }
    for (const p of this.players) {
      if (st.rolls[p.id] !== undefined) continue;
      const away = st.awayDeadlines[p.id] ?? null;
      const rollT = st.rollDeadlines[p.id] ?? null;
      if ((away !== null && this.now >= away) || (rollT !== null && this.now >= rollT)) {
        this.performOrderRoll(p.id, true);
        this.changed();
        return;
      }
    }
  }

  /**
   * Keeps `pauseStartedAt` in sync with `isPaused`, and shifts any live deadlines forward by however
   * long the match was paused, so pausing freezes the remaining time instead of losing it: a turn
   * that had 4s left when paused still has 4s left when the match resumes, whenever that is. The same
   * applies to a real-time minigame's countdown and live window.
   */
  private syncPauseTracking(): void {
    const paused = this.isPaused;
    if (paused) {
      if (this.pauseStartedAt === null) this.pauseStartedAt = this.now;
      return;
    }
    if (this.pauseStartedAt === null) return;
    const delta = this.now - this.pauseStartedAt;
    this.pauseStartedAt = null;
    if (delta <= 0) return;
    const rt = this.minigame?.realtime;
    if (rt) {
      rt.startsAt += delta;
      rt.endsAt += delta;
    }
    const ts = this.turnOrderState;
    if (ts) {
      for (const id of Object.keys(ts.awayDeadlines)) {
        const v = ts.awayDeadlines[id];
        if (v !== null) ts.awayDeadlines[id] = v + delta;
      }
      for (const id of Object.keys(ts.rollDeadlines)) {
        const v = ts.rollDeadlines[id];
        if (v !== null) ts.rollDeadlines[id] = v + delta;
      }
      if (ts.revealDeadline !== null) ts.revealDeadline += delta;
    }
    const t = this.turn;
    if (!t) return;
    if (t.awayDeadline !== null) t.awayDeadline += delta;
    if (t.rollDeadline !== null) t.rollDeadline += delta;
    if (t.turnEndDeadline !== null) t.turnEndDeadline += delta;
    if (t.holdUntil !== null) t.holdUntil += delta;
  }

  /** Time never runs backwards, even if inputs arrive with an older timestamp. */
  private at(now: number | undefined): void {
    if (now !== undefined && now > this.now) this.now = now;
  }

  /**
   * Real-time minigames only: advances any live per-tick game state and auto-finishes exactly at `endsAt`.
   * Kept as its own call from `onTick()` so other clock-driven rules can sit beside it without colliding.
   */
  private tickMinigame(): void {
    const mg = this.minigame;
    if (!mg || !mg.realtime || this.phase !== 'minigameSubmissions') return;
    // Paused freezes the live window: deadlines are shifted forward on resume instead (see `syncPauseTracking`).
    if (this.isPaused) return;
    if (mg.def.tick) {
      const next = mg.def.tick(mg.state, this.now, mg.ctx!);
      if (next !== mg.state) {
        mg.state = next;
        this.changed();
      }
    }
    if (this.now >= mg.realtime.endsAt) {
      this.finishMinigame();
      this.changed();
    }
  }

  // ---------- commands ----------

  playerCommand(playerId: PlayerId, env: CommandEnvelope<PlayerCommand>, now?: number): CommandResult {
    this.at(now);
    return this.dedupe(`player:${playerId}`, env, (cmd) => this.applyPlayer(playerId, cmd as PlayerCommand));
  }

  hostCommand(env: CommandEnvelope<HostCommand>, now?: number): CommandResult {
    this.at(now);
    return this.dedupe('host', env, (cmd) => this.applyHost(cmd as HostCommand));
  }

  private dedupe(actor: string, env: CommandEnvelope, apply: (cmd: unknown) => CommandResult): CommandResult {
    if (!env || typeof env !== 'object') return fail('malformed');
    const { commandId, command } = env;
    if (typeof commandId !== 'string' || !commandId || commandId.length > MAX_COMMAND_ID) return fail('malformed');
    if (!command || typeof command !== 'object' || typeof (command as { type?: unknown }).type !== 'string')
      return fail('malformed');
    const key = `${actor}|${commandId}`;
    const store = this.dedupeStoreFor(command as { type: string });
    const prior = store.get(key);
    if (prior) return prior.ok ? { ok: true, duplicate: true } : prior;
    const result = apply(command);
    store.set(key, result);
    if (store === this.realtimeInputDedupe) {
      // FIFO eviction: oldest reports are the ones least likely to still be in flight or retried.
      while (store.size > MAX_REALTIME_DEDUPE) {
        const oldest = store.keys().next().value;
        if (oldest === undefined) break;
        store.delete(oldest);
      }
    }
    if (result.ok) this.changed();
    return result;
  }

  /**
   * Picks which dedupe map a command's result is recorded in. `minigameInput` on a live real-time game can
   * arrive dozens of times a round (a tap report every ~150-250ms per player), so it gets the small bounded
   * store instead of growing the main one forever. This is safe because those reports are idempotent by
   * construction (the handler only ever accepts a total that's gone up, see `tapFrenzy.ts`): if an old
   * report's id is ever evicted and somehow replayed, re-applying it is a harmless no-op, unlike a one-shot
   * command such as `roll` where replay must stay blocked for the command's lifetime.
   */
  private dedupeStoreFor(command: { type: string }): Map<string, CommandResult> {
    if (command.type === 'minigameInput' && this.minigame?.realtime) return this.realtimeInputDedupe;
    return this.processed;
  }

  private applyPlayer(playerId: PlayerId, cmd: PlayerCommand): CommandResult {
    const me = this.player(playerId);
    if (!me) return fail('unknown_player');
    if (this.isPaused) return fail('paused');
    switch (cmd.type) {
      case 'rollOrder': {
        if (this.phase !== 'turnOrder') return fail('wrong_phase');
        const st = this.turnOrderState!;
        if (st.order) return fail('wrong_phase');
        if (st.rolls[playerId] !== undefined) return fail('already_rolled');
        this.performOrderRoll(playerId, false);
        return OK;
      }
      case 'roll': {
        if (this.phase !== 'awaitRoll') return fail('wrong_phase');
        if (!this.isCurrentTurn(cmd.turnId)) return fail('stale');
        if (this.turn!.activePlayerId !== playerId) return fail('not_your_turn');
        const roll = this.rng.int(1, this.rules.dieSides);
        this.turn!.lastRoll = roll;
        this.turn!.stepsRemaining = roll;
        this.addLog(`${me.name} rolled ${roll}`);
        this.continueMove({ fromRoll: true });
        return OK;
      }
      case 'buyStar':
      case 'passStar': {
        if (this.phase !== 'starDecision') return fail('wrong_phase');
        if (!this.isCurrentTurn(cmd.turnId)) return fail('stale');
        if (this.turn!.activePlayerId !== playerId) return fail('not_your_turn');
        if (this.turn!.holdUntil !== null) return fail('animating');
        const bought = cmd.type === 'buyStar';
        if (cmd.type === 'buyStar') {
          const team = this.team(me.teamId)!;
          if (team.coins < this.rules.starCost) return fail('cannot_afford');
          team.coins -= this.rules.starCost;
          team.stars += 1;
          const from = this.starSpace;
          this.starSpace = this.pickNewStarSpace(from);
          this.addLog(`${me.name} bought a star for ${team.name}; a new one appears at space ${this.starSpace}`);
        } else {
          this.addLog(`${me.name} passed on the star`);
        }
        this.continueMove({ boughtStar: bought });
        return OK;
      }
      case 'endTurn': {
        if (this.phase !== 'turnEnd') return fail('wrong_phase');
        if (!this.isCurrentTurn(cmd.turnId)) return fail('stale');
        if (this.turn!.activePlayerId !== playerId) return fail('not_your_turn');
        if (this.turn!.holdUntil !== null) return fail('animating');
        this.advanceTurn();
        return OK;
      }
      case 'minigameReady': {
        if (this.phase !== 'minigameInstructions') return fail('wrong_phase');
        if (!this.isCurrentMinigame(cmd.instanceId)) return fail('stale');
        if (this.minigame!.ready.has(playerId)) return fail('already_ready');
        this.minigame!.ready.add(playerId);
        return OK;
      }
      case 'minigameInput': {
        if (this.phase !== 'minigameSubmissions') return fail('wrong_phase');
        if (!this.isCurrentMinigame(cmd.instanceId)) return fail('stale');
        const mg = this.minigame!;
        // Real-time games only accept input inside the live window; the server's clock decides, never the phone's.
        if (mg.realtime) {
          if (this.now < mg.realtime.startsAt) return fail('too_early');
          if (this.now >= mg.realtime.endsAt) return fail('too_late');
        }
        const res = mg.def.handleInput(mg.state, playerId, cmd.input, mg.ctx!, this.now);
        if (!res.ok) return res;
        mg.state = res.state;
        if (mg.def.isComplete(mg.state, mg.ctx!)) this.finishMinigame();
        return OK;
      }
      default:
        return fail('unknown_command');
    }
  }

  private applyHost(cmd: HostCommand): CommandResult {
    switch (cmd.type) {
      case 'assignTeam': {
        if (this.phase !== 'lobby') return fail('wrong_phase');
        const p = this.player(cmd.playerId);
        if (!p) return fail('unknown_player');
        if (cmd.teamId !== null && !lobbyTeams(this.players.length, this.rules.teamSize).some((t) => t.id === cmd.teamId))
          return fail('unknown_team');
        if (cmd.teamId !== null && cmd.teamId !== p.teamId) {
          const count = this.players.filter((o) => o.teamId === cmd.teamId).length;
          if (count >= this.rules.teamSize) return fail('team_full');
        }
        p.teamId = cmd.teamId;
        return OK;
      }
      case 'autoAssign': {
        if (this.phase !== 'lobby') return fail('wrong_phase');
        this.orderedPlayers().forEach((p, i) => {
          p.teamId = teamDef(Math.floor(i / this.rules.teamSize)).id;
        });
        this.lastSpin = null;
        return OK;
      }
      case 'spinTeam': {
        if (this.phase !== 'lobby') return fail('wrong_phase');
        const candidates = this.orderedPlayers().filter((p) => !p.teamId);
        if (candidates.length === 0) return fail('everyone_assigned');
        const teamId = nextSpinTeam(this.players, this.rules);
        if (!teamId) return fail('teams_full');
        const picked = candidates[this.rng.int(0, candidates.length - 1)];
        picked.teamId = teamId;
        this.lastSpin = { spinId: ++this.spinCounter, candidates: candidates.map((p) => p.id), playerId: picked.id, teamId };
        return OK;
      }
      case 'resetTeams': {
        if (this.phase !== 'lobby') return fail('wrong_phase');
        for (const p of this.players) p.teamId = null;
        this.lastSpin = null;
        return OK;
      }
      case 'removePlayer': {
        const p = this.player(cmd.playerId);
        if (!p) return fail('unknown_player');
        if (this.phase === 'lobby') {
          this.players = this.players.filter((o) => o !== p);
          this.addLog(`${p.name} was removed`);
          return OK;
        }
        if (this.phase === 'matchEnd') return fail('wrong_phase');
        if (this.phase === 'turnOrder') {
          // Still rolling for turn order (or resolved but not yet revealed): drop them from the roll-off too.
          this.players = this.players.filter((o) => o !== p);
          this.addLog(`${p.name} was removed from the match`);
          const st = this.turnOrderState;
          if (st) {
            delete st.rolls[p.id];
            delete st.awayDeadlines[p.id];
            delete st.rollDeadlines[p.id];
            if (st.order) st.order = st.order.filter((id) => id !== p.id);
            this.turnOrder = this.turnOrder.filter((id) => id !== p.id);
            if (!st.order && this.players.length > 0 && Object.keys(st.rolls).length === this.players.length) {
              this.resolveTurnOrder();
            }
          }
          this.dropEmptyTeams();
          if (this.players.length === 0) this.endMatch();
          return OK;
        }
        // Mid-match: they leave the turn order but their team keeps its coins and stars, unless they
        // were its last player: then the team leaves the match too (see `dropEmptyTeams`).
        const wasActive = this.turn?.activePlayerId === p.id;
        const activeIndex = this.turn?.index ?? null;
        this.players = this.players.filter((o) => o !== p);
        this.turnOrder = this.turnOrder.filter((id) => id !== p.id);
        this.roundOrder = this.roundOrder.filter((id) => id !== p.id);
        this.addLog(`${p.name} was removed from the match`);
        this.dropEmptyTeams();
        if (this.players.length === 0) {
          this.turn = null;
          this.endMatch();
          return OK;
        }
        if (this.minigame) this.refreshMinigamePlayers();
        if (wasActive && activeIndex !== null) {
          // Whoever now sits at the same slot (everyone after them shifted down) takes the turn.
          this.turn = null;
          const order = this.orderedPlayers();
          if (activeIndex < order.length) this.startTurn(activeIndex);
          else this.enterMinigame();
        } else if (this.turn) {
          const idx = this.orderedPlayers().findIndex((o) => o.id === this.turn!.activePlayerId);
          if (idx >= 0) this.turn.index = idx;
        }
        return OK;
      }
      case 'setSettings': {
        if (this.phase !== 'lobby') return fail('wrong_phase');
        const result = validateSettings(cmd.settings, this.settings);
        if (typeof result === 'string') return fail(result);
        this.settings = result;
        this.addLog('Match settings updated');
        return OK;
      }
      case 'startMatch': {
        if (this.phase !== 'lobby') return fail('wrong_phase');
        const problem = this.startProblem();
        if (problem) return fail(problem);
        const teamIds = new Set(this.players.map((p) => p.teamId!));
        this.teams = [...teamIds]
          .map((id) => teamDefById(id)!)
          .map((t) => ({ id: t.id, name: t.name, color: t.color, coins: this.rules.startingCoins, stars: 0, items: [] }));
        // Keep the lobby's team order (Red, Blue, …) rather than the order teams were first used.
        const order = (id: string) => this.teamOrder(id);
        this.teams.sort((a, b) => order(a.id) - order(b.id));
        this.lastSpin = null;
        this.players.forEach((p) => (p.position = 0));
        this.starSpace = this.rules.starSpace;
        this.addLog('Match started');
        this.enterTurnOrder();
        return OK;
      }
      case 'startRound': {
        if (this.phase !== 'turnOrder') return fail('wrong_phase');
        if (!this.turnOrderState?.order) return fail('not_ready');
        this.beginFirstRound();
        return OK;
      }
      case 'pause':
        if (!this.matchActive) return fail('wrong_phase');
        if (this.pausedByHost) return fail('already_paused');
        this.pausedByHost = true;
        this.syncPauseTracking();
        this.addLog('Game paused');
        return OK;
      case 'resume':
        if (!this.pausedByHost) return fail('not_paused');
        this.pausedByHost = false;
        this.syncPauseTracking();
        this.addLog('Game resumed');
        return OK;
      case 'skipTurn': {
        if (this.isPaused) return fail('paused');
        if (this.phase !== 'awaitRoll' && this.phase !== 'starDecision' && this.phase !== 'turnEnd') return fail('wrong_phase');
        if (!this.isCurrentTurn(cmd.turnId)) return fail('stale');
        this.applySkipLikeAction('host');
        return OK;
      }
      case 'startMinigame': {
        if (this.isPaused) return fail('paused');
        if (this.phase !== 'minigameInstructions') return fail('wrong_phase');
        if (!this.isCurrentMinigame(cmd.instanceId)) return fail('stale');
        const mg = this.minigame!;
        mg.ctx = {
          players: this.orderedPlayers().map((p) => ({ id: p.id, teamId: p.teamId! })),
          teamIds: this.teams.map((t) => t.id),
          rules: this.rules,
          rng: this.rng,
        };
        mg.state = mg.def.init(mg.ctx, this.now);
        this.phase = 'minigameSubmissions';
        if (mg.def.realtime) {
          const cfg = mg.def.realtime(this.rules);
          mg.realtime = { startsAt: this.now + cfg.countdownMs, endsAt: this.now + cfg.countdownMs + cfg.durationMs };
        }
        return OK;
      }
      case 'closeSubmissions':
        if (this.isPaused) return fail('paused');
        if (this.phase !== 'minigameSubmissions') return fail('wrong_phase');
        if (!this.isCurrentMinigame(cmd.instanceId)) return fail('stale');
        this.addLog('Host closed submissions');
        this.finishMinigame();
        return OK;
      case 'addTestPlayer': {
        if (!this.debug) return fail('debug_only');
        let n = 1;
        while (this.players.some((p) => p.name.toLowerCase() === `test ${n}`)) n++;
        const res = this.addPlayer(`Test ${n}`);
        if (!res.ok) return fail(res.error);
        // Nobody holds this seat; the host plays it with actAs or skips its turns.
        this.player(res.playerId)!.connected = false;
        return OK;
      }
      case 'actAs':
        if (!this.debug) return fail('debug_only');
        if (!cmd.command || typeof cmd.command !== 'object') return fail('malformed');
        return this.applyPlayer(cmd.playerId, cmd.command);
      case 'continue':
        if (this.isPaused) return fail('paused');
        if (this.phase !== 'minigameResults') return fail('wrong_phase');
        if (!this.isCurrentMinigame(cmd.instanceId)) return fail('stale');
        if (this.round >= this.settings.rounds) {
          this.endMatch();
        } else {
          this.round += 1;
          this.minigame = null;
          this.beginRound();
        }
        return OK;
      default:
        return fail('unknown_command');
    }
  }

  /** Why the host cannot start yet, or null if they can. */
  startProblem(): string | null {
    return startProblem(this.players, this.rules, this.debug);
  }

  // ---------- turn order roll-off ----------

  /** Right after Start match: every player rolls once before round 1 begins. See `resolveTurnOrder`. */
  private enterTurnOrder(): void {
    this.phase = 'turnOrder';
    this.turnOrder = [];
    this.turnOrderState = { rolls: {}, awayDeadlines: {}, rollDeadlines: {}, order: null, revealDeadline: null, notes: [] };
    for (const p of this.players) this.refreshOrderDeadline(p.id);
  }

  /**
   * (Re)computes when `playerId` auto-rolls if they don't roll themselves, from their connection state:
   * disconnected uses `awaySkipSec` (mirrors the away-skip during board turns), connected uses
   * `rollTimerSec` (mirrors the roll timer). No-op once they've already rolled.
   */
  private refreshOrderDeadline(playerId: PlayerId): void {
    const st = this.turnOrderState;
    if (!st || st.rolls[playerId] !== undefined) return;
    const connected = this.player(playerId)?.connected ?? false;
    st.awayDeadlines[playerId] = !connected && this.settings.awaySkipSec !== null ? this.now + this.settings.awaySkipSec * 1000 : null;
    st.rollDeadlines[playerId] = connected && this.settings.rollTimerSec !== null ? this.now + this.settings.rollTimerSec * 1000 : null;
  }

  /** Rolls the die for `playerId`'s turn-order roll; resolves the order once everyone has rolled. */
  private performOrderRoll(playerId: PlayerId, auto: boolean): void {
    const st = this.turnOrderState!;
    const p = this.player(playerId)!;
    const roll = this.rng.int(1, this.rules.dieSides);
    st.rolls[playerId] = roll;
    delete st.awayDeadlines[playerId];
    delete st.rollDeadlines[playerId];
    this.addLog(`${p.name} rolled ${roll} for turn order${auto ? ' (auto)' : ''}`);
    if (Object.keys(st.rolls).length === this.players.length) this.resolveTurnOrder();
  }

  /**
   * Once everyone has rolled: a team's position is set by the *higher* of its players' rolls, with the
   * team's own higher roller going first, then their teammate. Ties between teams compare their second
   * (lower) roll, then `this.rng`; ties between teammates go straight to `this.rng`. Each tie-break is a
   * single rng draw and is recorded in `notes` for the reveal screen.
   */
  private resolveTurnOrder(): void {
    const st = this.turnOrderState!;
    const notes: string[] = [];
    const teamName = (id: TeamId) => this.team(id)?.name ?? id;

    // Join order within each team decides who's "first" before any tie-break is needed.
    const byTeam = new Map<TeamId, Player[]>();
    for (const p of this.orderedByJoin()) {
      if (!p.teamId) continue;
      const arr = byTeam.get(p.teamId) ?? [];
      arr.push(p);
      byTeam.set(p.teamId, arr);
    }

    const teams: { teamId: TeamId; players: PlayerId[]; best: number; second: number }[] = [];
    for (const [teamId, members] of byTeam) {
      let ids = members.map((p) => p.id);
      if (ids.length === 2) {
        const [a, b] = ids;
        const [ra, rb] = [st.rolls[a], st.rolls[b]];
        if (rb > ra) {
          ids = [b, a];
        } else if (ra === rb) {
          const aFirst = this.rng.int(0, 1) === 0;
          notes.push(`${this.player(a)!.name} and ${this.player(b)!.name} tied on ${ra} for ${teamName(teamId)}; ${
            this.player(aFirst ? a : b)!.name
          } won the tiebreak`);
          if (!aFirst) ids = [b, a];
        }
      }
      const rolls = ids.map((id) => st.rolls[id]);
      teams.push({ teamId, players: ids, best: rolls[0], second: rolls.length > 1 ? rolls[1] : -Infinity });
    }

    // Stable sort on comparable keys only (no randomness in the comparator - see below for why).
    teams.sort((a, b) => b.best - a.best || b.second - a.second);
    // Walk consecutive runs that are still exactly tied and shuffle only within each run, via `this.rng`.
    // (Doing the tie-break inside the comparator itself would risk calling `rng` a different number of
    // times depending on the sort algorithm's comparison count, which would break replay determinism.)
    let i = 0;
    while (i < teams.length) {
      let j = i + 1;
      while (j < teams.length && teams[j].best === teams[i].best && teams[j].second === teams[i].second) j++;
      if (j - i > 1) {
        const group = teams.slice(i, j);
        for (let k = group.length - 1; k > 0; k--) {
          const r = this.rng.int(0, k);
          [group[k], group[r]] = [group[r], group[k]];
        }
        const names = group.map((t) => teamName(t.teamId));
        const onSecond = teams[i].second > -Infinity ? ` (and ${teams[i].second})` : '';
        notes.push(`${names.join(', ')} tied on ${teams[i].best}${onSecond}; ${teamName(group[0].teamId)} won the tiebreak`);
        for (let k = 0; k < group.length; k++) teams[i + k] = group[k];
      }
      i = j;
    }

    const order = teams.flatMap((t) => t.players);
    st.order = order;
    st.revealDeadline = this.now + TURN_ORDER_REVEAL_MS;
    st.notes = notes;
    this.turnOrder = order;
    this.addLog(`Turn order: ${order.map((id) => this.player(id)!.name).join(', ')}`);
  }

  /** The reveal's hold time is up, or the host skipped ahead: clear the roll-off and start round 1. */
  private beginFirstRound(): void {
    this.turnOrderState = null;
    this.round = 1;
    this.beginRound();
  }

  /** Starts `this.round`'s board turns, in that round's order. */
  private beginRound(): void {
    this.roundOrder = this.roundOrderFor(this.round);
    const first = this.orderedPlayers()[0];
    if (first && this.round > 1) this.addLog(`Round ${this.round}: ${first.name} goes first`);
    this.startTurn(0);
  }

  /**
   * Round `round`'s turn order: the roll-off order in odd rounds, and the same order reversed by whole
   * teams in even rounds (teammates still play back to back, in their rolled order). Turn order is worth
   * a lot while the star moves after each purchase (review F2). `scripts/simulate-economy.ts` compared
   * this with rotating one team per round: reversing leaves every roll-off position closest to a fair
   * share of wins at 6, 7 and 10 players, while rotating pushed the first team below its share.
   */
  private roundOrderFor(round: number): PlayerId[] {
    const blocks: PlayerId[][] = [];
    for (const id of this.turnOrder) {
      const teamId = this.player(id)?.teamId;
      const last = blocks[blocks.length - 1];
      if (last && this.player(last[0])?.teamId === teamId) last.push(id);
      else blocks.push([id]);
    }
    return (round % 2 === 0 ? [...blocks].reverse() : blocks).flat();
  }

  // ---------- board flow ----------

  private startTurn(index: number): void {
    const order = this.orderedPlayers();
    if (order.length === 0) {
      // Nobody left to play (everyone was removed): there is no turn to start.
      this.turn = null;
      this.endMatch();
      return;
    }
    this.turn = {
      turnId: ++this.turnCounter,
      index,
      activePlayerId: order[index].id,
      lastRoll: null,
      stepsRemaining: null,
      starOffered: false,
      turnEndDeadline: null,
      awayDeadline: null,
      rollDeadline: null,
      holdUntil: null,
    };
    this.phase = 'awaitRoll';
    this.refreshTurnDeadlines();
  }

  /**
   * (Re)computes which timers apply to the current turn and phase, from the match settings and the
   * active player's connection. Called whenever the phase changes for the current turn. `now` is the
   * base each running deadline counts from, so it must be called right after any phase transition
   * (not lazily), while `this.now` is still the moment that transition happened.
   */
  private refreshTurnDeadlines(): void {
    const turn = this.turn;
    if (!turn) return;
    const connected = this.player(turn.activePlayerId)?.connected ?? false;
    turn.awayDeadline = !connected && this.settings.awaySkipSec !== null ? this.now + this.settings.awaySkipSec * 1000 : null;
    this.refreshActionDeadlines();
  }

  /**
   * The timers on the mover's own action: the roll timer (rolling, or deciding at the Star Shop) and auto
   * end turn. Neither runs while the TV is still animating the move (`holdUntil`); they start when it ends.
   */
  private refreshActionDeadlines(): void {
    const turn = this.turn;
    if (!turn) return;
    const connected = this.player(turn.activePlayerId)?.connected ?? false;
    const held = turn.holdUntil !== null;
    turn.rollDeadline =
      (this.phase === 'awaitRoll' || this.phase === 'starDecision') && !held && connected && this.settings.rollTimerSec !== null
        ? this.now + this.settings.rollTimerSec * 1000
        : null;
    turn.turnEndDeadline =
      this.phase === 'turnEnd' && !held && this.settings.autoEndTurnSec !== null ? this.now + this.settings.autoEndTurnSec * 1000 : null;
  }

  /**
   * Moves the active piece one space at a time, pausing at the (current) star space if a purchase is possible.
   * Once the move is done the turn waits in `turnEnd` for the player (or the host) to end it.
   *
   * The engine jumps straight to the result, but the shared screen takes a while to show it. Whatever the
   * mover does next (the star decision, or End turn) is held until then (`holdUntil`), with its timers, so
   * nobody acts on, or is told, a result the TV hasn't shown yet. `fromRoll` means this move starts with the
   * dice (and its spin); `boughtStar` that it resumes after a purchase (and the star flies away meanwhile).
   */
  private continueMove(opts: { fromRoll?: boolean; boughtStar?: boolean } = {}): void {
    const turn = this.turn!;
    const p = this.player(turn.activePlayerId)!;
    const team = this.team(p.teamId)!;
    let steps = 0;
    const hold = (landing: boolean) => {
      const r = this.rules;
      let ms = (opts.fromRoll ? r.diceAnimMs : 0) + steps * r.hopAnimMs + (landing ? r.landingAnimMs : 0);
      if (opts.boughtStar) ms = Math.max(ms, r.starMoveAnimMs);
      turn.holdUntil = ms > 0 ? this.now + ms : null;
    };
    while ((turn.stepsRemaining ?? 0) > 0) {
      p.position = (p.position + 1) % this.rules.boardSize;
      turn.stepsRemaining! -= 1;
      steps += 1;
      if (p.position === this.starSpace && !turn.starOffered) {
        turn.starOffered = true;
        if (team.coins >= this.rules.starCost) {
          this.phase = 'starDecision';
          hold(false);
          this.refreshTurnDeadlines();
          return;
        }
        this.addLog(`${team.name} needs ${this.rules.starCost} coins for a star (has ${team.coins})`);
      }
    }
    const coinsChanged = this.applyLanding(p, team);
    this.phase = 'turnEnd';
    hold(coinsChanged);
    this.refreshTurnDeadlines();
  }

  /** A space's landing effect (coin gain or coin loss), independent of whether the star also sits there. Returns true if coins changed. */
  private applyLanding(p: Player, team: Team): boolean {
    if (this.rules.coinSpaces.includes(p.position)) {
      team.coins += this.rules.coinSpaceReward;
      this.addLog(`${p.name} landed on ${p.position}: +${this.rules.coinSpaceReward} coins for ${team.name}`);
      return true;
    } else if (this.rules.loseSpaces.includes(p.position)) {
      const lost = Math.min(this.rules.loseSpaceAmount, team.coins);
      if (lost > 0) {
        team.coins -= lost;
        this.addLog(`${p.name} landed on ${p.position}: -${lost} coins for ${team.name}`);
        return true;
      }
    }
    return false;
  }

  /**
   * Where the star reappears after a purchase: never the start space, never the space it was just
   * bought from, and — so it isn't an immediate re-buy for the same team — not directly adjacent to
   * that space either. Falls back to "anywhere but the old space" if the board is too small for that.
   */
  private pickNewStarSpace(prev: number): number {
    const n = this.rules.boardSize;
    const excluded = new Set([0, prev, (prev - 1 + n) % n, (prev + 1) % n]);
    const wide = Array.from({ length: n }, (_, i) => i).filter((i) => !excluded.has(i));
    const pool = wide.length > 0 ? wide : Array.from({ length: n }, (_, i) => i).filter((i) => i !== prev);
    return pool[this.rng.int(0, pool.length - 1)];
  }

  /** Same outcome as the host's Skip turn, used both for that command and for the away-skip timer. */
  private applySkipLikeAction(reason: 'host' | 'away'): void {
    const p = this.player(this.turn!.activePlayerId)!;
    if (this.phase === 'awaitRoll') {
      this.addLog(reason === 'host' ? `${p.name}'s turn was skipped` : `${p.name}'s turn was skipped (away)`);
    } else if (this.phase === 'starDecision') {
      this.addLog(
        reason === 'host' ? `${p.name}'s star decision was skipped (pass)` : `${p.name}'s star decision was skipped (away, pass)`,
      );
      // Finish the move; skipping means nobody is there to end the turn either.
      this.continueMove();
      // continueMove changes the phase, which TypeScript's narrowing can't see.
      if ((this.phase as Phase) !== 'turnEnd') return;
    } else {
      this.addLog(reason === 'host' ? `${p.name}'s turn was ended by the host` : `${p.name}'s turn ended automatically (away)`);
    }
    this.advanceTurn();
  }

  /** The roll timer fired: rolls for the active player exactly as their own `roll` command would. */
  private performAutoRoll(): void {
    const turn = this.turn!;
    const p = this.player(turn.activePlayerId)!;
    const roll = this.rng.int(1, this.rules.dieSides);
    turn.lastRoll = roll;
    turn.stepsRemaining = roll;
    this.addLog(`${p.name} rolled ${roll} (auto)`);
    this.continueMove({ fromRoll: true });
  }

  /** The roll timer ran out at the Star Shop: passes for the active player, as their own `passStar` would. */
  private performAutoPass(): void {
    const p = this.player(this.turn!.activePlayerId)!;
    this.addLog(`${p.name} ran out of time at the Star Shop (pass)`);
    this.continueMove();
  }

  /** Auto end turn fired: ends the turn exactly as the active player's own `endTurn` command would. */
  private performAutoEndTurn(): void {
    const p = this.player(this.turn!.activePlayerId)!;
    this.addLog(`${p.name}'s turn ended automatically`);
    this.advanceTurn();
  }

  private advanceTurn(): void {
    const next = this.turn!.index + 1;
    if (next < this.players.length) {
      this.startTurn(next);
    } else {
      this.turn = null;
      this.enterMinigame();
    }
  }

  private enterMinigame(): void {
    this.minigame = {
      instanceId: ++this.minigameCounter,
      def: this.registry.forRound(this.round),
      ctx: null,
      state: null,
      ready: new Set(),
      results: null,
      realtime: null,
    };
    // Last round's tap reports (if any) can never match this new instanceId anyway; drop them so the
    // bounded store starts fresh each round rather than slowly filling with entries that will never hit.
    this.realtimeInputDedupe.clear();
    this.phase = 'minigameInstructions';
  }

  private finishMinigame(): void {
    const mg = this.minigame!;
    const outcome = mg.def.finish(mg.state, mg.ctx!);
    // The shared rules: team averages over who took part, placement, payout (see `scoreMinigame`).
    const { placements, rewards } = scoreMinigame(outcome, mg.ctx!.players, mg.ctx!.teamIds, this.rules);
    for (const pl of placements) {
      const team = this.team(pl.teamId);
      if (team && pl.coins > 0) {
        team.coins += pl.coins;
        this.addLog(`${team.name} placed #${pl.place} and won ${pl.coins} coins`);
      }
    }
    mg.results = { rewards, placements, details: outcome.details };
    this.phase = 'minigameResults';
  }

  /**
   * Teams whose last player was removed leave the match: they no longer play, score or place in the
   * standings (review R4). Their coins and stars go with them.
   */
  private dropEmptyTeams(): void {
    const gone = this.teams.filter((t) => !this.players.some((p) => p.teamId === t.id));
    if (gone.length === 0) return;
    this.teams = this.teams.filter((t) => !gone.includes(t));
    for (const t of gone) this.addLog(`Team ${t.name} left the match`);
    if (this.minigame?.ctx) this.refreshMinigamePlayers();
  }

  /**
   * After a removal mid-minigame: the minigame's players and teams follow the match's (review R5), and a
   * turn-based game that was only waiting on the removed player finishes on its own.
   */
  private refreshMinigamePlayers(): void {
    const mg = this.minigame;
    if (!mg) return;
    for (const id of [...mg.ready]) if (!this.player(id)) mg.ready.delete(id);
    if (!mg.ctx) return;
    mg.ctx = {
      ...mg.ctx,
      players: this.orderedPlayers().map((p) => ({ id: p.id, teamId: p.teamId! })),
      teamIds: this.teams.map((t) => t.id),
    };
    if (this.phase === 'minigameSubmissions' && !mg.realtime && mg.def.isComplete(mg.state, mg.ctx)) this.finishMinigame();
  }

  private endMatch(): void {
    const sorted = [...this.teams].sort((a, b) => b.stars - a.stars || b.coins - a.coins);
    this.standings = sorted.map((t) => ({
      teamId: t.id,
      place: 1 + sorted.filter((o) => o.stars > t.stars || (o.stars === t.stars && o.coins > t.coins)).length,
      stars: t.stars,
      coins: t.coins,
    }));
    this.phase = 'matchEnd';
    this.pausedByHost = false;
    this.addLog('Match over');
  }

  // ---------- views ----------

  publicState(): PublicState {
    const mg = this.minigame;
    return {
      roomCode: this.roomCode,
      version: this.version,
      debug: this.debug,
      serverNow: this.now,
      settings: { ...this.settings },
      phase: this.phase,
      paused: this.isPaused,
      pausedAt: this.isPaused ? (this.pauseStartedAt ?? this.now) : null,
      pauseReason: !this.isPaused ? null : this.hostConnected ? 'host' : 'hostDisconnected',
      hostConnected: this.hostConnected,
      players: this.orderedPlayers().map((p) => ({ ...p })),
      teams: this.teams.map((t) => ({ ...t })),
      lobbyTeams: this.phase === 'lobby' ? lobbyTeams(this.players.length, this.rules.teamSize) : [],
      lastSpin: this.phase === 'lobby' && this.lastSpin ? { ...this.lastSpin, candidates: [...this.lastSpin.candidates] } : null,
      turnOrder: [...this.turnOrder],
      turnOrderReveal: this.turnOrderState && {
        rolls: { ...this.turnOrderState.rolls },
        order: this.turnOrderState.order ? [...this.turnOrderState.order] : null,
        notes: [...this.turnOrderState.notes],
        revealDeadline: this.turnOrderState.revealDeadline,
        awayDeadlines: { ...this.turnOrderState.awayDeadlines },
        rollDeadlines: { ...this.turnOrderState.rollDeadlines },
      },
      rules: this.rules,
      starSpace: this.starSpace,
      round: this.round,
      totalRounds: this.settings.rounds,
      turn: this.turn && {
        turnId: this.turn.turnId,
        index: this.turn.index,
        activePlayerId: this.turn.activePlayerId,
        lastRoll: this.turn.lastRoll,
        stepsRemaining: this.turn.stepsRemaining,
        turnEndDeadline: this.turn.turnEndDeadline,
        awayDeadline: this.turn.awayDeadline,
        rollDeadline: this.turn.rollDeadline,
        holdUntil: this.turn.holdUntil,
      },
      minigame: mg && {
        instanceId: mg.instanceId,
        gameId: mg.def.id,
        title: mg.def.title,
        instructions: [...mg.def.instructions(this.rules), ...sharedMinigameInstructions(this.rules)],
        ready: [...mg.ready],
        submitted: mg.ctx ? mg.ctx.players.filter((p) => mg.def.hasSubmitted(mg.state, p.id)).map((p) => p.id) : [],
        view: mg.ctx && !mg.results ? mg.def.publicView(mg.state, mg.ctx) : null,
        results: mg.results,
        realtime: mg.realtime,
      },
      standings: this.standings,
      log: [...this.log],
    };
  }

  privateState(playerId: PlayerId): PlayerPrivateState | null {
    const p = this.player(playerId);
    if (!p) return null;
    const mg = this.minigame;
    return {
      playerId: p.id,
      name: p.name,
      teamId: p.teamId,
      actions: this.actionsFor(p),
      minigame: mg?.ctx ? mg.def.privateView(mg.state, p.id, mg.ctx) : null,
    };
  }

  private actionsFor(p: Player): PlayerAction[] {
    if (this.isPaused) return [];
    const mine = this.turn?.activePlayerId === p.id;
    switch (this.phase) {
      case 'turnOrder': {
        const st = this.turnOrderState;
        return st && !st.order && st.rolls[p.id] === undefined ? ['rollOrder'] : [];
      }
      case 'awaitRoll':
        return mine ? ['roll'] : [];
      case 'starDecision':
        return mine && this.turn!.holdUntil === null ? ['buyStar', 'passStar'] : [];
      case 'turnEnd':
        return mine && this.turn!.holdUntil === null ? ['endTurn'] : [];
      case 'minigameInstructions':
        return this.minigame!.ready.has(p.id) ? [] : ['minigameReady'];
      case 'minigameSubmissions':
        return this.minigame!.def.hasSubmitted(this.minigame!.state, p.id) ? [] : ['minigameInput'];
      default:
        return [];
    }
  }

  // ---------- helpers ----------

  /**
   * Players in this round's turn order (`roundOrder`), else the roll-off's order once it has resolved
   * (`turnOrder`, during the reveal), else in joining order
   * (lobby, and while the roll-off is still in progress). Used for board turns, the players list in
   * `PublicState`, and anything else that walks players by turn.
   */
  private orderedPlayers(): Player[] {
    const ids = this.roundOrder.length > 0 ? this.roundOrder : this.turnOrder;
    if (ids.length === 0) return this.orderedByJoin();
    const byId = new Map(this.players.map((p) => [p.id, p]));
    return ids.map((id) => byId.get(id)).filter((p): p is Player => !!p);
  }

  /** Always joining order, regardless of the roll-off. Used to seed the roll-off itself. */
  private orderedByJoin(): Player[] {
    return [...this.players].sort((a, b) => a.order - b.order);
  }

  private player(id: PlayerId): Player | undefined {
    return this.players.find((p) => p.id === id);
  }

  private team(id: TeamId | null): Team | undefined {
    return this.teams.find((t) => t.id === id);
  }

  /** Position of a team in the lobby's order (Red = 0, Blue = 1, …, Team 13 = 12). */
  private teamOrder(id: string): number {
    const n = /^team-(\d+)$/.exec(id)?.[1];
    return n ? Number(n) - 1 : TEAM_ORDER.indexOf(id);
  }

  private isCurrentTurn(turnId: unknown): boolean {
    return this.turn !== null && turnId === this.turn.turnId;
  }

  private isCurrentMinigame(instanceId: unknown): boolean {
    return this.minigame !== null && instanceId === this.minigame.instanceId;
  }

  private addLog(line: string): void {
    this.log.push(line);
    if (this.log.length > LOG_LIMIT) this.log.shift();
  }

  private changed(): void {
    this.version += 1;
  }
}
