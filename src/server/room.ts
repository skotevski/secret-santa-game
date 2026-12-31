import { randomBytes, randomInt } from 'node:crypto';
import type { Server, Socket } from 'socket.io';
import QRCode from 'qrcode';
import { GameEngine } from '../engine/game';
import { MatchEngine, type MatchInput, type MatchState } from '../engine/match';
import type { MatchGame } from '../engine/minigames';
import { scriptedRng, seededRng, type Rng } from '../engine/rng';
import { RULES, type MatchSettings, type Rules } from '../shared/config';
import { validateCameraMessage } from '../shared/camera';
import { GREYBOX_EV, MATCH_RULES, MOTION_RESULTS, type MatchSnapshot, type MotionResult } from '../shared/match';
import type { MoveAnswer } from '../shared/minigame';
import { BOT_STEPS, type BotStep, type PlaytestSetup } from '../shared/playtest';
import { findRemembered, rememberGames } from './catalogue';
import { HealthMonitor } from './health';
import { SignsOfLife } from './signs';
import {
  Journal,
  keepAside,
  loadCurrentJournal,
  readCurrentJournal,
  repairTail,
  UnreadableSave,
  quarantine,
  startNewJournal,
  type JournalEntry,
  type JournalHeader,
  type MatchJournalEntry,
} from './journal';
import {
  EV,
  type CameraFeedMessage,
  type CommandEnvelope,
  type CommandResult,
  type HandshakeAuth,
  type HostCommand,
  type JoinResult,
  type PlayerCommand,
  type PlayerId,
  type Snapshot,
} from '../shared/types';

/**
 * Floor on the gap between two accepted camera messages from the same socket, in ms. The phone
 * itself throttles to ~12/s (see `useCameraSender`); this is a server-side backstop against a
 * misbehaving or hostile client, set a little looser so normal traffic is never dropped. A "stop"
 * (`active: false`) always gets through immediately regardless, so the TV eases back promptly.
 */
const CAMERA_MIN_INTERVAL_MS = 60;

type Session =
  | { role: 'host' }
  /** `bot`: a computer player, which also gets to see what the TV shows of a minigame. */
  | { role: 'player'; playerId: PlayerId; bot?: true }
  | { role: 'guest' };

export interface PlaytestOptions {
  setup: PlaytestSetup;
  /** What a program has to know to play for the computer. It opens nothing else. */
  botKey: string;
}

export interface RoomManagerOptions {
  hostKey: string;
  joinBaseUrl: string;
  /** Fixed room code (tests). Otherwise random. */
  roomCode?: string;
  seed?: number;
  debug?: boolean;
  /**
   * Directory for the journal used to survive a restart. Left undefined for an ephemeral,
   * per-instance temp directory (tests that don't care about persistence across restarts).
   */
  dataDir: string;
  /** Ignore any saved journal and start clean. */
  fresh?: boolean;
  /** Rule overrides for every new room (tests), unless `newRoom` is given its own. */
  rules?: Partial<Rules>;
  /** Run the greybox match (`MatchEngine`) instead of the original game. */
  greybox?: boolean;
  /** Open every greybox match as this test scenario. Never set for ordinary play. */
  scenario?: string;
  /** Open every greybox match to try one minigame. Never set for ordinary play. */
  playtest?: PlaytestOptions;
  /** Every minigame there is. A new greybox room remembers the ones that are ready, and uses no others. */
  minigames?: readonly MatchGame[];
  /** Ids of ready minigames that new rooms leave out. */
  excludeMinigames?: readonly string[];
  codeVersion?: string;
}

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ';

export function randomRoomCode(): string {
  return Array.from({ length: 4 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('');
}

/** How often the engine's clock advances (deadlines, real-time minigames). */
const TICK_MS = 100;

/** Greybox match: accepted inputs between full checkpoints. Limits how much a restart has to replay. */
const CHECKPOINT_EVERY = 25;

/** New-room requests remembered, so a late repeat never replaces the room in play. */
const REMEMBERED_ROOM_REQUESTS = 16;

/** Greybox connection health: a steady probe, and a short burst when the host runs the check before play. */
const PROBE_EVERY_MS = 3000;
const PROBE_TIMEOUT_MS = 2000;
const CHECK_PROBES = 20;
const CHECK_GAP_MS = 200;

/**
 * Owns the single active room: binds sockets to seats, routes commands to the engine,
 * and pushes a fresh per-socket snapshot after every change.
 */
export class RoomManager {
  engine!: GameEngine | MatchEngine;
  private tokens = new Map<string, PlayerId>();
  private seatSockets = new Map<PlayerId, string>();
  private hostSocketId: string | null = null;
  private sessions = new Map<string, Session>();
  /** Last accepted camera-message time per socket, for the server-side throttle backstop. */
  private cameraThrottle = new Map<string, number>();
  private qrDataUrl = '';
  private joinUrl = '';
  private journal: Journal | null = null;
  private sinceCheckpoint = 0;
  /** Recent new-room requests, so a repeat doesn't open another room. Saved in each journal's header. */
  private openedBy: string[] = [];
  private health = new HealthMonitor();
  private signs = new SignsOfLife();
  /** What computer players say they are stuck on. Only for the host's screen: never saved, and no effect on the match. */
  private stuck = new Map<PlayerId, BotStep>();
  private prober: ReturnType<typeof setInterval> | null = null;

  private ticker: ReturnType<typeof setInterval>;

  constructor(private io: Server, private opts: RoomManagerOptions) {
    io.on('connection', (socket) => this.onConnection(socket));
    this.ticker = setInterval(() => this.tick(), TICK_MS);
    // Don't keep the process alive just for the clock.
    this.ticker.unref();
    if (opts.greybox) {
      this.prober = setInterval(() => void this.probeAll(), PROBE_EVERY_MS);
      this.prober.unref();
    }
  }

  private tick(): void {
    if (!this.engine) return;
    const now = Date.now();
    this.listenForSilence(now);
    const before = this.engine.version;
    let changed: boolean;
    try {
      changed = this.engine.tick(now);
    } catch (err) {
      // An engine bug must not take the server (and every phone) down with it. The tick may have
      // changed state before throwing, so it is still journaled when the version moved: replaying it
      // throws at the same point and reaches the same state (see `replay`).
      this.logEngineError('tick', err);
      changed = this.engine.version !== before;
    }
    // The TV has to say so when a minigame can't be saved any more, and when it can again.
    const notSaving = this.engine instanceof MatchEngine && this.engine.notSaving;
    if (changed) {
      // A tick that changed nothing needn't be replayed.
      this.record({ kind: 'tick', now });
    }
    if (changed || notSaving !== this.saidNotSaving) this.broadcast();
    this.saidNotSaving = notSaving;
  }

  private saidNotSaving = false;
  private soon: ReturnType<typeof setTimeout> | null = null;

  /** Saves what waits in a live minigame as soon as its millisecond is over, instead of at the next tick. */
  private tickSoon(): void {
    const at = this.engine instanceof MatchEngine ? this.engine.waitsUntil : null;
    if (at === null || this.soon) return;
    this.soon = setTimeout(() => {
      this.soon = null;
      this.tick();
      // Timers can be early. If it still waits after that, saving fails, and the ordinary tick tries again.
      if (Date.now() < at) this.tickSoon();
    }, Math.max(1, at - Date.now()));
    this.soon.unref();
  }

  /**
   * A phone that somebody locked can stay connected for ten seconds or more. In a running minigame its silence counts as
   * gone long before that, and the first sign of life as back.
   */
  private listenForSilence(now: number): void {
    const needed = this.engine instanceof MatchEngine ? this.engine.minigameNeeds : null;
    const { gone, back } = this.signs.look(now, needed && needed.filter((id) => this.seatSockets.has(id)));
    for (const id of gone) this.setPresent(id, false);
    for (const id of back) if (this.seatSockets.has(id)) this.setPresent(id, true);
  }

  private heard(playerId: PlayerId): void {
    if (this.signs.hear(playerId, Date.now())) this.setPresent(playerId, true);
  }

  /**
   * One move of this player in the live minigame. `reply` hears of it once it is saved. The player is always the one whose
   * seat it is, never one that the message names.
   */
  play(playerId: PlayerId, message: unknown, reply: (answer: MoveAnswer) => void): void {
    const now = Date.now();
    if (!(this.engine instanceof MatchEngine) || !this.engine.hasPlayer(playerId)) return;
    this.engine.receive(playerId, message, now, reply);
    this.tickSoon();
  }

  /** Whether this player's phone is there, as far as the room can tell. */
  setPresent(playerId: PlayerId, present: boolean): void {
    const now = Date.now();
    this.engine.setPlayerConnected(playerId, present, now);
    this.record({ kind: 'playerConnected', now, playerId, connected: present });
    this.tickSoon();
    this.broadcast();
  }

  /** Gives the engine a command. A live minigame answers a moment later, which is the only time this is a promise. */
  private command(what: string, run: (reply: (result: CommandResult) => void) => CommandResult): CommandResult | Promise<CommandResult> {
    let answer!: (result: CommandResult) => void;
    const later = new Promise<CommandResult>((resolve) => (answer = resolve));
    const result = this.guarded(what, () => run(answer));
    if (!result.ok || !result.queued) return result;
    this.tickSoon();
    return later;
  }

  /**
   * Restores the last saved room from its journal, or falls back to a fresh one. Call once, right
   * after construction, in place of `newRoom()`.
   */
  async start(): Promise<void> {
    const restored = this.opts.fresh ? false : await this.restoreLatest();
    if (!restored) await this.newRoom();
  }

  /**
   * Test-only overrides: `script` fixes every random draw in order (die rolls and minigame targets);
   * `settings` applies match pacing overrides (e.g. disabling the auto end turn timer) before anyone
   * joins; `rules` overrides individual rules on top of the defaults (e.g. a shorter Tap Frenzy so a
   * real-time minigame doesn't make the e2e suite slow). Rules are recorded in the journal header.
   */
  async newRoom(
    overrides: {
      roomCode?: string;
      seed?: number;
      script?: number[];
      settings?: Partial<MatchSettings>;
      rules?: Partial<Rules>;
      /** Id of the host request opening this room, saved with it so a repeat is recognised after a restart. */
      commandId?: string;
    } = {},
  ): Promise<string> {
    const code = overrides.roomCode ?? this.opts.roomCode ?? randomRoomCode();
    const scripted = !!overrides.script;
    // Every room's rng is a seeded PRNG (recorded in the journal header) so a replay rolls the same
    // dice. Scripted rooms (tests) aren't replayable; see journal.ts.
    const seed = scripted ? undefined : overrides.seed ?? this.opts.seed ?? randomInt(0, 0x100000000);
    const rng: Rng = scripted ? scriptedRng(overrides.script!) : seededRng(seed!);
    const ruleOverrides = overrides.rules ?? this.opts.rules;
    const rules = ruleOverrides ? { ...RULES, ...ruleOverrides } : undefined;
    const hostWasConnected = this.hostSocketId !== null;
    // Every existing player/guest connection belongs to the expired room.
    for (const [socketId, s] of this.sessions) {
      if (s.role === 'host') continue;
      const sock = this.io.sockets.sockets.get(socketId);
      sock?.emit(EV.sessionEnded);
      sock?.disconnect(true);
    }
    this.tokens.clear();
    this.health.clear();
    this.signs = new SignsOfLife();
    this.stuck.clear();
    this.seatSockets.clear();
    const playtest = this.opts.playtest?.setup;
    if (this.opts.greybox && scripted) throw new Error('the greybox match does not support scripted dice');
    const minigames = this.opts.greybox ? rememberGames(this.opts.minigames ?? [], { code: this.opts.codeVersion, exclude: this.opts.excludeMinigames, [playtest?.mode === 'board' ? 'also' : 'only']: playtest?.game ?? undefined }) : undefined;
    this.engine = minigames
      ? new MatchEngine({ roomCode: code, seed: seed!, scenario: this.opts.scenario, playtest, games: findRemembered(minigames, this.opts.minigames ?? []).games })
      : new GameEngine({ roomCode: code, rng, debug: this.opts.debug, rules });
    const createdAt = Date.now();
    const openedBy = overrides.commandId ? [...this.openedBy, overrides.commandId].slice(-REMEMBERED_ROOM_REQUESTS) : this.openedBy;
    this.journal = startNewJournal(this.opts.dataDir, {
      roomCode: code,
      seed,
      scripted,
      debug: !!this.opts.debug,
      rules: ruleOverrides,
      matchVersion: this.opts.greybox ? MATCH_RULES.version : undefined,
      minigames,
      scenario: this.opts.scenario,
      playtest,
      openedBy,
      createdAt,
    }, this.opts.greybox ? (header) => this.incompatible(header) === null : undefined);
    this.openedBy = openedBy;
    this.saveMatchInputs();
    this.engine.setHostConnected(hostWasConnected, createdAt);
    this.record({ kind: 'hostConnected', now: createdAt, connected: hostWasConnected });
    if (overrides.settings) {
      // Journaled like any host command, so a restored room keeps the same settings.
      const command: HostCommand = { type: 'setSettings', settings: overrides.settings };
      this.engine.hostCommand({ commandId: 'test-settings', command }, createdAt);
      this.record({ kind: 'hostCommand', now: createdAt, commandId: 'test-settings', command });
    }
    this.joinUrl = this.joinUrlFor(code);
    this.qrDataUrl = await QRCode.toDataURL(this.joinUrl, { margin: 1, width: 320 });
    this.broadcast();
    return code;
  }

  private joinUrlFor(code: string): string {
    return `${this.opts.joinBaseUrl}/${this.opts.greybox ? 'play' : 'join'}/${code}`;
  }

  /** Round-trip time to one phone, or null if it didn't answer in time. Undefined if it dropped out meanwhile. */
  private async probe(playerId: PlayerId): Promise<number | null | undefined> {
    const socketId = this.seatSockets.get(playerId);
    const socket = socketId && this.io.sockets.sockets.get(socketId);
    if (!socket) return undefined;
    const sent = performance.now();
    try {
      await socket.timeout(PROBE_TIMEOUT_MS).emitWithAck(GREYBOX_EV.probe, { quality: this.health.recent(playerId)?.quality ?? null });
      return performance.now() - sent;
    } catch {
      return this.seatSockets.get(playerId) === socketId ? null : undefined;
    }
  }

  private async probeAll(): Promise<void> {
    if (this.health.checking) return;
    await Promise.all(
      [...this.seatSockets.keys()].map(async (id) => {
        const ms = await this.probe(id);
        if (ms !== undefined) this.health.probed(id, ms);
      }),
    );
    this.sendHealth();
  }

  /** The check before play: every phone at once, as in a busy moment of the game. */
  private async checkConnections(): Promise<void> {
    if (this.health.checking) return;
    this.health.checking = true;
    this.sendHealth();
    const room = this.engine;
    const results = await Promise.all(
      [...this.seatSockets.keys()].map(async (id) => {
        const probes = Array.from({ length: CHECK_PROBES }, async (_, i) => {
          await new Promise((resolve) => setTimeout(resolve, i * CHECK_GAP_MS));
          return this.probe(id);
        });
        // A phone that drops out during the check has missed the rest of it.
        return [id, (await Promise.all(probes)).map((ms) => ms ?? null)] as const;
      }),
    );
    if (this.engine !== room) return;
    for (const [id, samples] of results) this.health.checked(id, samples);
    this.health.checking = false;
    this.sendHealth();
  }

  private sendHealth(): void {
    if (this.hostSocketId) this.io.sockets.sockets.get(this.hostSocketId)?.emit(GREYBOX_EV.health, this.health.report());
  }

  /**
   * Runs one engine input, turning an exception into a rejected command instead of an unhandled error
   * that would end the process. The input is journaled either way by the caller: the engine is
   * deterministic, so a replay throws at the same point and leaves the same state.
   */
  private guarded(what: string, fn: () => CommandResult): CommandResult {
    try {
      return fn();
    } catch (err) {
      this.logEngineError(what, err);
      return { ok: false, error: 'internal_error' };
    }
  }

  private lastEngineError = { message: '', at: 0 };

  /** Logs an engine exception, at most once a minute for the same message (a throwing tick repeats 10×/s). */
  private logEngineError(what: string, err: unknown): void {
    const message = err instanceof Error ? err.message : String(err);
    const now = Date.now();
    if (message === this.lastEngineError.message && now - this.lastEngineError.at < 60_000) return;
    this.lastEngineError = { message, at: now };
    console.error(`Engine error during ${what}:`, err);
  }

  /** Why this version can't open a greybox save, or null. Asked before anything of it is replayed. */
  private incompatible({ matchVersion, minigames }: JournalHeader): string | null {
    if (matchVersion !== MATCH_RULES.version) return `it was saved by a different version of the game (${matchVersion ?? 'the original game'}, and this is ${MATCH_RULES.version})`;
    if (!minigames) return 'it does not say which minigames it uses';
    const { problems } = findRemembered(minigames, this.opts.minigames ?? []);
    return problems.length ? `${problems.join(', and ')}. Code version ${minigames.code} can still open it` : null;
  }

  /** Tries to replay the journal the "current" pointer names. Returns false to fall back to a fresh room. */
  private async restoreLatest(): Promise<boolean> {
    // A board test can be hours long. If its save can't be opened, it stops and says so instead of starting over.
    const keep = this.opts.playtest?.setup.mode === 'board';
    const current = keep ? readCurrentJournal(this.opts.dataDir) : loadCurrentJournal(this.opts.dataDir);
    if (!current) return false;
    const { file, loaded } = current;
    try {
      if (loaded.header.scripted || loaded.header.seed === undefined) {
        console.log(`Skipping restore of room ${loaded.header.roomCode}: its dice were scripted for a test and can't be replayed.`);
        return false;
      }
      const problem = this.opts.greybox ? this.incompatible(loaded.header) : null;
      if (problem) {
        console.log(`Room ${loaded.header.roomCode} can't be opened: ${problem}. A new room opens, and the old one is kept in ${keepAside(file)}`);
        return false;
      }
      if (!this.opts.greybox && loaded.header.matchVersion !== undefined) {
        console.log(`Skipping restore of room ${loaded.header.roomCode}: it was saved by a different version of the game. Its journal is kept.`);
        return false;
      }
      // A test never carries on as an ordinary match, or the other way round.
      if (loaded.header.scenario !== this.opts.scenario) {
        console.log(`Skipping restore of room ${loaded.header.roomCode}: it was opened ${loaded.header.scenario ? `as the test scenario "${loaded.header.scenario}"` : 'as an ordinary match'}. Its journal is kept.`);
        return false;
      }
      if (JSON.stringify(loaded.header.playtest) !== JSON.stringify(this.opts.playtest?.setup)) {
        console.log(`Skipping restore of room ${loaded.header.roomCode}: it was opened ${loaded.header.playtest ? 'for a playtest with other settings' : 'as an ordinary match'}. Its journal is kept.`);
        return false;
      }
      if (this.opts.greybox) this.replayMatch(loaded.header, loaded.entries as MatchJournalEntry[]);
      else this.replay(loaded.header, loaded.entries);
      if (keep) repairTail(file);
    } catch (err) {
      if (keep) throw new UnreadableSave(`${file} can't be played back: ${(err as Error).message}`);
      console.error(`Failed to replay journal ${file}, starting a fresh room instead:`, err);
      quarantine(file);
      return false;
    }
    this.journal = new Journal(file);
    this.openedBy = loaded.header.openedBy ?? [];
    // The old sockets are gone; mark everyone disconnected through normal engine inputs so the
    // pause-on-host-disconnect rule applies, same as any other disconnect.
    // Disconnect everyone as of the last recorded input (about when the server went down), not now: the match
    // then counts as paused for the whole outage, so turn timers resume with the time they had left.
    // This has to happen before anything is awaited: a clock tick in between would count the outage as play.
    const now = this.engine.clock;
    if (this.engine instanceof MatchEngine) {
      this.saveMatchInputs();
      const res = this.engine.apply({ kind: 'recovered', now });
      if (!res.ok) throw new Error(`could not save the recovered match: ${res.error}`);
    } else {
      this.engine.setHostConnected(false, now);
      this.record({ kind: 'hostConnected', now, connected: false });
      for (const p of this.engine.publicState().players) {
        this.engine.setPlayerConnected(p.id, false, now);
        this.record({ kind: 'playerConnected', now, playerId: p.id, connected: false });
      }
    }
    this.joinUrl = this.joinUrlFor(this.engine.roomCode);
    this.qrDataUrl = await QRCode.toDataURL(this.joinUrl, { margin: 1, width: 320 });
    const pub = this.engine.publicState();
    console.log(`Restored room ${pub.roomCode}: round ${pub.round} of ${pub.totalRounds}, ${pub.players.length} players`);
    return true;
  }

  /** Rebuilds an engine (and the seat-token map) from a journal, in order. Throws on any inconsistency. */
  private replay(header: JournalHeader, entries: JournalEntry[]): void {
    const rng = seededRng(header.seed!);
    const engine = new GameEngine({
      roomCode: header.roomCode,
      rng,
      debug: header.debug,
      rules: header.rules ? { ...RULES, ...header.rules } : undefined,
    });
    const tokens = new Map<string, PlayerId>();
    // Engine exceptions were caught live (see `guarded`), so they are caught here too: replay must reach
    // the same state the live room had, including whatever a throwing input changed before it threw.
    const live = (fn: () => unknown) => {
      try {
        fn();
      } catch {
        /* same as live: the input was rejected after a partial change */
      }
    };
    for (const e of entries) {
      switch (e.kind) {
        case 'join': {
          const res = engine.addPlayer(e.name, e.now);
          if (!res.ok) throw new Error(`replay: join "${e.name}" failed: ${res.error}`);
          tokens.set(e.token, res.playerId);
          break;
        }
        case 'hostConnected':
          engine.setHostConnected(e.connected, e.now);
          break;
        case 'playerConnected':
          engine.setPlayerConnected(e.playerId, e.connected, e.now);
          break;
        case 'hostCommand':
          live(() => engine.hostCommand({ commandId: e.commandId, command: e.command }, e.now));
          break;
        case 'playerCommand':
          live(() => engine.playerCommand(e.playerId, { commandId: e.commandId, command: e.command }, e.now));
          break;
        case 'tick':
          live(() => engine.tick(e.now));
          break;
        default:
          throw new Error(`replay: unknown journal entry ${JSON.stringify(e)}`);
      }
    }
    this.engine = engine;
    this.tokens = tokens;
  }

  /** Rebuilds a greybox match from its last checkpoint and the inputs saved after it. */
  private replayMatch(header: JournalHeader, entries: MatchJournalEntry[]): void {
    const at = entries.map((e) => e.kind).lastIndexOf('checkpoint');
    const checkpoint = entries[at];
    const engine = new MatchEngine({
      roomCode: header.roomCode,
      seed: header.seed!,
      scenario: header.scenario,
      playtest: header.playtest,
      games: findRemembered(header.minigames!, this.opts.minigames ?? []).games,
      state: checkpoint?.kind === 'checkpoint' ? checkpoint.state : undefined,
    });
    const tokens = new Map<string, PlayerId>();
    let joined = 0;
    entries.forEach((e, i) => {
      // Only accepted joins are saved and seats are never removed, so ids follow joining order.
      if (e.kind === 'join') tokens.set(e.token, `p${++joined}`);
      if (e.kind === 'checkpoint' || i <= at) return;
      const res = engine.apply(e);
      if (!res.ok) throw new Error(`replay: ${e.kind} failed: ${res.error}`);
    });
    this.engine = engine;
    this.tokens = tokens;
  }

  /** Has the match write each accepted input to the current journal before it takes effect. */
  private saveMatchInputs(): void {
    if (!(this.engine instanceof MatchEngine)) return;
    const journal = this.journal!;
    this.sinceCheckpoint = 0;
    this.engine.onSave = (input: MatchInput, state: MatchState) => {
      journal.append(input);
      if (++this.sinceCheckpoint < CHECKPOINT_EVERY) return;
      try {
        journal.append({ kind: 'checkpoint', state });
        this.sinceCheckpoint = 0;
      } catch (err) {
        // The input itself is saved, so recovery still works. It just replays further back.
        console.error('Could not write a checkpoint:', err);
      }
    };
  }

  /** Journals an input to the original game. The greybox match saves its own; see `saveMatchInputs`. */
  private record(entry: JournalEntry): void {
    if (this.engine instanceof GameEngine) this.journal?.append(entry);
  }

  get hostJoinUrl(): string {
    return this.joinUrl;
  }

  private onConnection(socket: Socket): void {
    const auth = (socket.handshake.auth ?? {}) as HandshakeAuth;
    if (auth.role === 'host') {
      if (auth.hostKey !== this.opts.hostKey) {
        socket.emit(EV.authError, { reason: 'bad_host_key' });
        socket.disconnect(true);
        return;
      }
      this.bindHost(socket);
    } else {
      const computer = this.opts.playtest && auth.bot;
      if (computer && computer.key !== this.opts.playtest!.botKey) {
        socket.emit(EV.authError, { reason: 'bad_bot_key' });
        socket.disconnect(true);
        return;
      }
      // Computer players come along into every room that this server opens.
      if (!computer && auth.room !== this.engine.roomCode) {
        socket.emit(EV.sessionEnded);
        socket.disconnect(true);
        return;
      }
      // It watches like a guest until the match has a seat for it.
      const seat = computer && this.engine instanceof MatchEngine && this.engine.computerPlayer(computer.n);
      if (seat) {
        this.bindPlayer(socket, seat, true);
      } else if (auth.token) {
        const playerId = this.tokens.get(auth.token);
        if (!playerId || !this.engine.hasPlayer(playerId)) {
          socket.emit(EV.authError, { reason: 'unknown_seat' });
          socket.disconnect(true);
          return;
        }
        this.bindPlayer(socket, playerId);
      } else {
        this.sessions.set(socket.id, { role: 'guest' });
        this.sendSnapshot(socket);
      }
    }

    socket.on(EV.join, (payload: { name?: unknown; seat?: number }, ack?: (r: JoinResult) => void) => {
      const reply = typeof ack === 'function' ? ack : () => {};
      const session = this.sessions.get(socket.id);
      if (session?.role !== 'guest') return reply({ ok: false, error: 'already_seated' });
      const name = String(payload?.name ?? '');
      const now = Date.now();
      const token = randomBytes(24).toString('base64url');
      const res = this.engine instanceof MatchEngine ? this.engine.addPlayer(name, now, token, payload?.seat) : this.engine.addPlayer(name, now);
      if (!res.ok) return reply(res);
      this.tokens.set(token, res.playerId);
      this.record({ kind: 'join', now, name, token });
      reply({ ok: true, playerId: res.playerId, token });
      this.bindPlayer(socket, res.playerId);
    });

    socket.on(EV.command, async (env: CommandEnvelope, ack?: (r: CommandResult) => void) => {
      const reply = typeof ack === 'function' ? ack : () => {};
      const session = this.sessions.get(socket.id);
      let result: CommandResult;
      const { engine } = this;
      const before = engine instanceof MatchEngine && engine.version;
      if (session?.role === 'host') {
        const hostCmd = (env?.command as HostCommand | undefined)?.type === 'newRoom' ? null : (env as CommandEnvelope<HostCommand>);
        if (!hostCmd) {
          const commandId = env?.commandId;
          if (commandId && this.openedBy.includes(commandId)) {
            result = { ok: true, duplicate: true };
          } else {
            try {
              await this.newRoom({ commandId });
              result = { ok: true };
            } catch (err) {
              this.openedBy = this.openedBy.filter((id) => id !== commandId);
              this.logEngineError('new room', err);
              result = { ok: false, error: 'internal_error' };
            }
          }
        } else {
          const now = Date.now();
          const given = this.command('host command', (reply) => this.engine.hostCommand(hostCmd, now, reply));
          // Whatever it changed was already sent to everyone, together with the moves it had to wait for.
          if (given instanceof Promise) {
            reply((result = await given));
            if (!result.ok) this.sendSnapshot(socket);
            return;
          }
          result = given;
          // Rejected commands are journaled too: the engine's duplicate-command map records
          // failures, so a replay has to see them to reproduce the same "duplicate" answers.
          this.record({ kind: 'hostCommand', now, commandId: hostCmd.commandId, command: hostCmd.command });
          if (result.ok && !result.duplicate && hostCmd.command.type === 'removePlayer') this.kickPlayer(hostCmd.command.playerId);
        }
      } else if (session?.role === 'player') {
        this.heard(session.playerId);
        const now = Date.now();
        const given = this.command('player command', (reply) => this.engine.playerCommand(session.playerId, env as CommandEnvelope<PlayerCommand>, now, reply));
        if (given instanceof Promise) {
          reply((result = await given));
          if (!result.ok) this.sendSnapshot(socket);
          return;
        }
        result = given;
        this.record({
          kind: 'playerCommand',
          now,
          playerId: session.playerId,
          commandId: env?.commandId,
          command: env?.command as PlayerCommand,
        });
      } else {
        result = { ok: false, error: 'unauthorized' };
      }
      reply(result);
      // A press that came too late can still have brought a timeout with it, which everyone has to hear about.
      const { privateTo = null } = engine instanceof MatchEngine ? engine : {};
      // One step on, and only a team may know: even an unchanged message would tell the others that someone just bet.
      if (result.ok && !result.duplicate && privateTo !== null && engine instanceof MatchEngine && before !== false && engine.version === before + 1) this.sendToTeam(engine, privateTo);
      else if ((result.ok && !result.duplicate) || (engine instanceof MatchEngine && engine.version !== before)) this.broadcast();
      // Rejected commands still get a fresh snapshot so the client can re-sync its view.
      else this.sendSnapshot(socket);
    });

    socket.on(EV.sync, () => this.sendSnapshot(socket));

    if (this.opts.greybox) {
      // Both only ever count for the seat of this connection. One that was replaced has none any more.
      socket.on(GREYBOX_EV.move, (message: unknown, ack?: (answer: MoveAnswer) => void) => {
        const session = this.sessions.get(socket.id);
        if (session?.role !== 'player' || typeof ack !== 'function') return;
        this.heard(session.playerId);
        this.play(session.playerId, message, ack);
      });
      socket.on(GREYBOX_EV.alive, () => {
        const session = this.sessions.get(socket.id);
        if (session?.role === 'player') this.heard(session.playerId);
      });
      socket.on(GREYBOX_EV.stuck, (step: unknown) => {
        const session = this.sessions.get(socket.id);
        if (session?.role !== 'player' || !session.bot) return;
        if (typeof step === 'string' && Object.hasOwn(BOT_STEPS, step)) this.stuck.set(session.playerId, step as BotStep);
        else if (!this.stuck.delete(session.playerId)) return;
        const host = this.hostSocketId && this.io.sockets.sockets.get(this.hostSocketId);
        if (host) this.sendSnapshot(host);
      });
      socket.on(GREYBOX_EV.startCheck, () => {
        if (this.sessions.get(socket.id)?.role === 'host') void this.checkConnections();
      });
      socket.on(GREYBOX_EV.motion, (result: unknown) => {
        const session = this.sessions.get(socket.id);
        if (session?.role !== 'player' || !MOTION_RESULTS.includes(result as MotionResult)) return;
        this.health.motion(session.playerId, result as MotionResult);
        this.sendHealth();
      });
    }

    // "Look around on the TV": relay a camera message on to the host, but only from the socket that is
    // this room's current active player, and never through `hostCommand`/`playerCommand` — this is
    // presentational only and must stay out of the journal and the crash-recovery replay entirely.
    socket.on(EV.camera, (payload: unknown) => {
      const session = this.sessions.get(socket.id);
      if (session?.role !== 'player') return; // guests and the host itself never drive the camera
      const activePlayerId = this.engine.publicState().turn?.activePlayerId;
      if (!activePlayerId || session.playerId !== activePlayerId) return; // not their turn: ignore
      const msg = validateCameraMessage(payload);
      if (!msg) return; // malformed or out-of-range numbers
      const now = Date.now();
      if (msg.active) {
        const last = this.cameraThrottle.get(socket.id) ?? 0;
        if (now - last < CAMERA_MIN_INTERVAL_MS) return;
      }
      this.cameraThrottle.set(socket.id, now);
      if (!this.hostSocketId) return;
      const hostSocket = this.io.sockets.sockets.get(this.hostSocketId);
      if (!hostSocket) return;
      const name = this.engine.publicState().players.find((p) => p.id === session.playerId)?.name ?? '';
      const out: CameraFeedMessage = msg.active ? { playerId: session.playerId, name, active: true, view: msg.view } : { playerId: session.playerId, name, active: false };
      hostSocket.emit(EV.camera, out);
    });

    // NTP-style clock sync (see `useServerClock` on the client): no auth needed, it reveals nothing but the
    // server's clock, and every connection kind (host, player, guest) needs it for real-time countdowns.
    socket.on(EV.clockSync, (payload: { t0?: unknown }, ack?: (r: { t0: number; serverNow: number }) => void) => {
      if (typeof ack !== 'function') return;
      ack({ t0: typeof payload?.t0 === 'number' ? payload.t0 : 0, serverNow: Date.now() });
    });

    socket.on('disconnect', () => {
      const session = this.sessions.get(socket.id);
      this.sessions.delete(socket.id);
      this.cameraThrottle.delete(socket.id);
      if (session?.role === 'host' && this.hostSocketId === socket.id) {
        this.hostSocketId = null;
        const now = Date.now();
        this.engine.setHostConnected(false, now);
        this.record({ kind: 'hostConnected', now, connected: false });
        this.tickSoon();
        this.broadcast();
      } else if (session?.role === 'player' && this.seatSockets.get(session.playerId) === socket.id) {
        this.seatSockets.delete(session.playerId);
        this.signs.forget(session.playerId);
        this.stuck.delete(session.playerId);
        this.health.dropped(session.playerId);
        this.sendHealth();
        const now = Date.now();
        this.engine.setPlayerConnected(session.playerId, false, now);
        this.record({ kind: 'playerConnected', now, playerId: session.playerId, connected: false });
        this.tickSoon();
        this.broadcast();
      }
    });
  }

  /** Tells a just-removed player's own socket (if still connected) and disconnects it. */
  private kickPlayer(playerId: PlayerId): void {
    const socketId = this.seatSockets.get(playerId);
    if (!socketId) return;
    const sock = this.io.sockets.sockets.get(socketId);
    sock?.emit(EV.removed);
    sock?.disconnect(true);
  }

  private bindHost(socket: Socket): void {
    this.replaceOld(this.hostSocketId);
    this.hostSocketId = socket.id;
    this.sessions.set(socket.id, { role: 'host' });
    const now = Date.now();
    this.engine.setHostConnected(true, now);
    this.record({ kind: 'hostConnected', now, connected: true });
    this.tickSoon();
    this.broadcast();
    this.sendHealth();
  }

  private bindPlayer(socket: Socket, playerId: PlayerId, bot = false): void {
    this.replaceOld(this.seatSockets.get(playerId) ?? null);
    this.seatSockets.set(playerId, socket.id);
    this.sessions.set(socket.id, { role: 'player', playerId, ...(bot && { bot }) });
    const now = Date.now();
    this.signs.hear(playerId, now);
    this.engine.setPlayerConnected(playerId, true, now);
    this.record({ kind: 'playerConnected', now, playerId, connected: true });
    this.tickSoon();
    this.broadcast();
  }

  /** A newer connection for the same seat wins; the old one is told and dropped. */
  private replaceOld(socketId: string | null): void {
    if (!socketId) return;
    this.sessions.delete(socketId);
    const old = this.io.sockets.sockets.get(socketId);
    if (old) {
      old.emit(EV.replaced);
      old.disconnect(true);
    }
  }

  private snapshotFor(session: Session): Snapshot | MatchSnapshot | null {
    const pub = this.engine.publicState();
    const view = () => {
      if (session.role === 'host') return { kind: 'host', public: pub, host: { joinUrl: this.joinUrl, qrDataUrl: this.qrDataUrl, ...(this.engine instanceof MatchEngine && { decisionId: this.engine.decisionId, minigame: this.engine.tvMinigame(), stuck: [...this.stuck].map(([playerId, step]) => ({ playerId, step })) }) } };
      if (session.role === 'player') {
        const me = this.engine.privateState(session.playerId);
        return me ? { kind: 'player', public: pub, me, ...(session.bot && this.engine instanceof MatchEngine && { tv: this.hostSocketId === null ? { covered: true, view: null } : this.engine.tvCue }) } : null;
      }
      return { kind: 'guest', public: pub };
    };
    // Both parts always come from the same engine, which the type checker can't see.
    return view() as Snapshot | MatchSnapshot | null;
  }

  private sendSnapshot(socket: Socket): void {
    const session = this.sessions.get(socket.id);
    const snap = session && this.snapshotFor(session);
    if (snap) socket.emit(EV.snapshot, snap);
  }

  private sendToTeam(engine: MatchEngine, team: number): void {
    const members = engine.publicState().teams[team].members;
    for (const [socketId, session] of this.sessions) {
      const sock = this.io.sockets.sockets.get(socketId);
      if (sock && session.role === 'player' && members.includes(session.playerId)) this.sendSnapshot(sock);
    }
  }

  /** Stops the clock; the server calls this when shutting down. */
  close(): void {
    clearInterval(this.ticker);
    if (this.soon) clearTimeout(this.soon);
    if (this.prober) clearInterval(this.prober);
  }

  broadcast(): void {
    for (const [socketId] of this.sessions) {
      const sock = this.io.sockets.sockets.get(socketId);
      if (sock) this.sendSnapshot(sock);
    }
  }
}
