import { randomBytes, randomInt } from 'node:crypto';
import type { Server, Socket } from 'socket.io';
import QRCode from 'qrcode';
import { GameEngine } from '../engine/game';
import { scriptedRng, seededRng, type Rng } from '../engine/rng';
import type { MatchSettings } from '../shared/config';
import {
  EV,
  type CommandEnvelope,
  type CommandResult,
  type HandshakeAuth,
  type HostCommand,
  type JoinResult,
  type PlayerCommand,
  type PlayerId,
  type Snapshot,
} from '../shared/types';

type Session =
  | { role: 'host' }
  | { role: 'player'; playerId: PlayerId }
  | { role: 'guest' };

export interface RoomManagerOptions {
  hostKey: string;
  joinBaseUrl: string;
  /** Fixed room code (tests). Otherwise random. */
  roomCode?: string;
  seed?: number;
  debug?: boolean;
}

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ';

export function randomRoomCode(): string {
  return Array.from({ length: 4 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('');
}

const secureRng: Rng = { int: (min, max) => randomInt(min, max + 1) };

/** How often the engine's clock advances (deadlines, real-time minigames). */
const TICK_MS = 100;

/**
 * Owns the single active room: binds sockets to seats, routes commands to the engine,
 * and pushes a fresh per-socket snapshot after every change.
 */
export class RoomManager {
  engine!: GameEngine;
  private tokens = new Map<string, PlayerId>();
  private seatSockets = new Map<PlayerId, string>();
  private hostSocketId: string | null = null;
  private sessions = new Map<string, Session>();
  private qrDataUrl = '';
  private joinUrl = '';

  private ticker: ReturnType<typeof setInterval>;

  constructor(private io: Server, private opts: RoomManagerOptions) {
    io.on('connection', (socket) => this.onConnection(socket));
    this.ticker = setInterval(() => {
      if (this.engine?.tick(Date.now())) this.broadcast();
    }, TICK_MS);
    // Don't keep the process alive just for the clock.
    this.ticker.unref();
  }

  /**
   * `script` and `settings` (tests only): `script` fixes every random draw in order (die rolls and
   * minigame targets); `settings` applies match pacing overrides (e.g. disabling the auto end turn
   * timer) right away, before any player joins.
   */
  async newRoom(
    overrides: { roomCode?: string; seed?: number; script?: number[]; settings?: Partial<MatchSettings> } = {},
  ): Promise<string> {
    const code = overrides.roomCode ?? this.opts.roomCode ?? randomRoomCode();
    const seed = overrides.seed ?? this.opts.seed;
    const rng = overrides.script ? scriptedRng(overrides.script) : seed === undefined ? secureRng : seededRng(seed);
    const hostWasConnected = this.hostSocketId !== null;
    // Every existing player/guest connection belongs to the expired room.
    for (const [socketId, s] of this.sessions) {
      if (s.role === 'host') continue;
      const sock = this.io.sockets.sockets.get(socketId);
      sock?.emit(EV.sessionEnded);
      sock?.disconnect(true);
    }
    this.tokens.clear();
    this.seatSockets.clear();
    this.engine = new GameEngine({ roomCode: code, rng, debug: this.opts.debug });
    this.engine.setHostConnected(hostWasConnected, Date.now());
    if (overrides.settings) {
      this.engine.hostCommand({ commandId: 'test-settings', command: { type: 'setSettings', settings: overrides.settings } }, Date.now());
    }
    this.joinUrl = `${this.opts.joinBaseUrl}/join/${code}`;
    this.qrDataUrl = await QRCode.toDataURL(this.joinUrl, { margin: 1, width: 320 });
    this.broadcast();
    return code;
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
      if (auth.room !== this.engine.roomCode) {
        socket.emit(EV.sessionEnded);
        socket.disconnect(true);
        return;
      }
      if (auth.token) {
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

    socket.on(EV.join, (payload: { name?: unknown }, ack?: (r: JoinResult) => void) => {
      const reply = typeof ack === 'function' ? ack : () => {};
      const session = this.sessions.get(socket.id);
      if (session?.role !== 'guest') return reply({ ok: false, error: 'already_seated' });
      const res = this.engine.addPlayer(String(payload?.name ?? ''), Date.now());
      if (!res.ok) return reply(res);
      const token = randomBytes(24).toString('base64url');
      this.tokens.set(token, res.playerId);
      reply({ ok: true, playerId: res.playerId, token });
      this.bindPlayer(socket, res.playerId);
    });

    socket.on(EV.command, async (env: CommandEnvelope, ack?: (r: CommandResult) => void) => {
      const reply = typeof ack === 'function' ? ack : () => {};
      const session = this.sessions.get(socket.id);
      let result: CommandResult;
      if (session?.role === 'host') {
        const hostCmd = (env?.command as HostCommand | undefined)?.type === 'newRoom' ? null : (env as CommandEnvelope<HostCommand>);
        if (!hostCmd) {
          await this.newRoom();
          result = { ok: true };
        } else {
          result = this.engine.hostCommand(hostCmd, Date.now());
          if (result.ok && !result.duplicate && hostCmd.command.type === 'removePlayer') this.kickPlayer(hostCmd.command.playerId);
        }
      } else if (session?.role === 'player') {
        result = this.engine.playerCommand(session.playerId, env as CommandEnvelope<PlayerCommand>, Date.now());
      } else {
        result = { ok: false, error: 'unauthorized' };
      }
      reply(result);
      if (result.ok && !result.duplicate) this.broadcast();
      // Rejected commands still get a fresh snapshot so the client can re-sync its view.
      else this.sendSnapshot(socket);
    });

    socket.on(EV.sync, () => this.sendSnapshot(socket));

    socket.on('disconnect', () => {
      const session = this.sessions.get(socket.id);
      this.sessions.delete(socket.id);
      if (session?.role === 'host' && this.hostSocketId === socket.id) {
        this.hostSocketId = null;
        this.engine.setHostConnected(false, Date.now());
        this.broadcast();
      } else if (session?.role === 'player' && this.seatSockets.get(session.playerId) === socket.id) {
        this.seatSockets.delete(session.playerId);
        this.engine.setPlayerConnected(session.playerId, false, Date.now());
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
    this.engine.setHostConnected(true, Date.now());
    this.broadcast();
  }

  private bindPlayer(socket: Socket, playerId: PlayerId): void {
    this.replaceOld(this.seatSockets.get(playerId) ?? null);
    this.seatSockets.set(playerId, socket.id);
    this.sessions.set(socket.id, { role: 'player', playerId });
    this.engine.setPlayerConnected(playerId, true, Date.now());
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

  private snapshotFor(session: Session): Snapshot | null {
    const pub = this.engine.publicState();
    if (session.role === 'host') return { kind: 'host', public: pub, host: { joinUrl: this.joinUrl, qrDataUrl: this.qrDataUrl } };
    if (session.role === 'player') {
      const me = this.engine.privateState(session.playerId);
      return me ? { kind: 'player', public: pub, me } : null;
    }
    return { kind: 'guest', public: pub };
  }

  private sendSnapshot(socket: Socket): void {
    const session = this.sessions.get(socket.id);
    const snap = session && this.snapshotFor(session);
    if (snap) socket.emit(EV.snapshot, snap);
  }

  /** Stops the clock; the server calls this when shutting down. */
  close(): void {
    clearInterval(this.ticker);
  }

  broadcast(): void {
    for (const [socketId] of this.sessions) {
      const sock = this.io.sockets.sockets.get(socketId);
      if (sock) this.sendSnapshot(sock);
    }
  }
}
