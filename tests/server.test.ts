import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { io as ioc, type Socket } from 'socket.io-client';
import { startGameServer } from '../src/server/app';
import { EV, type CommandResult, type JoinResult, type Snapshot } from '../src/shared/types';
import { NO_ANIM } from './instantRules';

type Srv = Awaited<ReturnType<typeof startGameServer>>;
let srv: Srv;
let url: string;
const sockets: Socket[] = [];
let n = 0;

beforeEach(async () => {
  srv = await startGameServer({ port: 0, lanAddress: '127.0.0.1', hostKey: 'hk', roomCode: 'ROOM', seed: 1, rules: NO_ANIM });
  url = `http://127.0.0.1:${srv.port}`;
});
afterEach(async () => {
  sockets.splice(0).forEach((s) => s.close());
  await srv.close();
});

interface Client {
  socket: Socket;
  last: () => Snapshot;
  events: string[];
  next: (pred?: (s: Snapshot) => boolean) => Promise<Snapshot>;
}

function connect(auth: object): Promise<Client> {
  const socket = ioc(url, { auth, transports: ['websocket'], reconnection: false, forceNew: true });
  sockets.push(socket);
  let last: Snapshot | null = null;
  const events: string[] = [];
  const waiters: { pred: (s: Snapshot) => boolean; resolve: (s: Snapshot) => void }[] = [];
  socket.on(EV.snapshot, (s: Snapshot) => {
    last = s;
    for (const w of [...waiters]) if (w.pred(s)) {
      waiters.splice(waiters.indexOf(w), 1);
      w.resolve(s);
    }
  });
  for (const ev of [EV.sessionEnded, EV.replaced, EV.authError, 'disconnect']) socket.on(ev, () => events.push(ev));
  const client: Client = {
    socket,
    last: () => last!,
    events,
    next: (pred = () => true) =>
      new Promise((resolve) => {
        if (last && pred(last)) return resolve(last);
        waiters.push({ pred, resolve });
      }),
  };
  return new Promise((resolve) => {
    socket.on('connect', () => resolve(client));
    socket.on('connect_error', () => resolve(client));
    setTimeout(() => resolve(client), 1000);
  });
}

const command = (s: Socket, command: object, commandId = `id${++n}`) =>
  s.timeout(2000).emitWithAck(EV.command, { commandId, command }) as Promise<CommandResult>;
const join = (s: Socket, name: string) => s.timeout(2000).emitWithAck(EV.join, { name }) as Promise<JoinResult>;
const tick = () => new Promise((r) => setTimeout(r, 80));

async function startedMatch() {
  const host = await connect({ role: 'host', hostKey: 'hk' });
  const players: { c: Client; token: string; id: string }[] = [];
  for (let i = 0; i < 4; i++) {
    const c = await connect({ role: 'player', room: 'ROOM' });
    const r = await join(c.socket, `P${i}`);
    if (!r.ok) throw new Error(r.error);
    players.push({ c, token: r.token, id: r.playerId });
  }
  expect(await command(host.socket, { type: 'autoAssign' })).toEqual({ ok: true });
  expect(await command(host.socket, { type: 'startMatch' })).toEqual({ ok: true });
  await tick();
  // Turn-order roll-off: this server uses a real seed, so who goes first isn't ours to pick. Roll for
  // everyone, skip the reveal, then reorder `players` to match the result (already the turn order in
  // `public.players`) so every test below can keep treating `players[0]` as "whoever goes first".
  for (const p of players) expect(await command(p.c.socket, { type: 'rollOrder' })).toEqual({ ok: true });
  expect(await command(host.socket, { type: 'startRound' })).toEqual({ ok: true });
  await tick();
  const order = host.last().public.players.map((p) => p.id);
  players.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  return { host, players };
}

describe('server', () => {
  it('survives an engine exception in a command or a tick (review R3)', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const { host } = await startedMatch();
      const engine = srv.rooms.engine;
      const hostCommand = engine.hostCommand.bind(engine);
      engine.hostCommand = () => {
        throw new Error('boom');
      };
      expect(await command(host.socket, { type: 'pause' })).toEqual({ ok: false, error: 'internal_error' });
      engine.hostCommand = hostCommand;
      const tick = engine.tick.bind(engine);
      engine.tick = () => {
        throw new Error('tick boom');
      };
      await new Promise((r) => setTimeout(r, 350));
      engine.tick = tick;
      // Still serving: commands work and the error was logged once, not on every tick.
      expect(await command(host.socket, { type: 'pause' })).toEqual({ ok: true });
      expect(quiet.mock.calls.filter((c) => String(c[0]).includes('during tick'))).toHaveLength(1);
    } finally {
      quiet.mockRestore();
    }
  });

  it('rejects a wrong host key and an unknown room', async () => {
    const bad = await connect({ role: 'host', hostKey: 'nope' });
    await tick();
    expect(bad.events).toContain(EV.authError);
    const wrongRoom = await connect({ role: 'player', room: 'ZZZZ' });
    await tick();
    expect(wrongRoom.events).toContain(EV.sessionEnded);
  });

  it('keeps credentials and hidden state out of snapshots', async () => {
    const { host, players } = await startedMatch();
    const text = JSON.stringify(host.last()) + JSON.stringify(players[0].c.last());
    for (const p of players) expect(text).not.toContain(p.token);
    expect(text).not.toContain('"hk"');
  });

  it('guests and players cannot use host commands; guests cannot play', async () => {
    const { host, players } = await startedMatch();
    const before = host.last().public.version;
    expect(await command(players[0].c.socket, { type: 'pause' })).toMatchObject({ ok: false });
    expect(await command(players[0].c.socket, { type: 'skipTurn', turnId: 1 })).toMatchObject({ ok: false });
    const guest = await connect({ role: 'player', room: 'ROOM' });
    expect(await command(guest.socket, { type: 'roll', turnId: 1 })).toEqual({ ok: false, error: 'unauthorized' });
    expect(await join(guest.socket, 'Late')).toEqual({ ok: false, error: 'match_started' });
    await tick();
    expect(host.last().public.version).toBe(before);
  });

  it('restores the same seat after reconnect with a fresh snapshot, and ignores a retried roll', async () => {
    const { host, players } = await startedMatch();
    const p0 = players[0];
    const turnId = p0.c.last().public.turn!.turnId;
    expect(await command(p0.c.socket, { type: 'roll', turnId }, 'roll-1')).toEqual({ ok: true });
    expect(await command(p0.c.socket, { type: 'endTurn', turnId }, 'end-1')).toEqual({ ok: true });
    await host.next((s) => s.public.turn?.activePlayerId !== p0.id);
    const posAfter = host.last().public.players.find((p) => p.id === p0.id)!.position;
    p0.c.socket.close();
    await host.next((s) => s.public.players.find((p) => p.id === p0.id)!.connected === false);

    const again = await connect({ role: 'player', room: 'ROOM', token: p0.token });
    const snap = await again.next();
    expect(snap.kind).toBe('player');
    expect(snap.kind === 'player' && snap.me.playerId).toBe(p0.id);
    expect(await command(again.socket, { type: 'roll', turnId }, 'roll-1')).toEqual({ ok: true, duplicate: true });
    await tick();
    expect(host.last().public.players.find((p) => p.id === p0.id)).toMatchObject({ position: posAfter, connected: true });
    expect(host.last().public.turn!.activePlayerId).toBe(players[1].id);
  });

  it('a newer connection replaces the older one for the same seat', async () => {
    const { players } = await startedMatch();
    const old = players[0].c;
    const newer = await connect({ role: 'player', room: 'ROOM', token: players[0].token });
    await tick();
    expect(old.events).toContain(EV.replaced);
    expect(old.socket.connected).toBe(false);
    expect(newer.socket.connected).toBe(true);
    const turnId = newer.last().public.turn!.turnId;
    expect(await command(newer.socket, { type: 'roll', turnId })).toEqual({ ok: true });
  });

  it('host disconnect pauses the match and reconnecting resumes it', async () => {
    const { host, players } = await startedMatch();
    host.socket.close();
    await players[0].c.next((s) => s.public.paused);
    expect(players[0].c.last().public.pauseReason).toBe('hostDisconnected');
    const turnId = players[0].c.last().public.turn!.turnId;
    expect(await command(players[0].c.socket, { type: 'roll', turnId })).toEqual({ ok: false, error: 'paused' });
    await connect({ role: 'host', hostKey: 'hk' });
    await players[0].c.next((s) => !s.public.paused);
    expect(await command(players[0].c.socket, { type: 'roll', turnId })).toEqual({ ok: true });
  });

  it('new room ends the old session for phones', async () => {
    const { host, players } = await startedMatch();
    expect(await command(host.socket, { type: 'newRoom' })).toEqual({ ok: true });
    await tick();
    expect(players[0].c.events).toContain(EV.sessionEnded);
    const oldSeat = await connect({ role: 'player', room: 'ROOM', token: players[0].token });
    await tick();
    // Fixed room code in this test, so the room matches but the old seat is gone.
    expect(oldSeat.events).toContain(EV.authError);
  });
});
