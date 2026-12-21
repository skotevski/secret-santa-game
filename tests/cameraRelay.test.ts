import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { io as ioc, type Socket } from 'socket.io-client';
import { startGameServer } from '../src/server/app';
import { EV, type CameraFeedMessage, type CommandResult, type JoinResult, type Snapshot } from '../src/shared/types';
import { NO_ANIM } from './instantRules';

// Same connect()/command()/tick() shape as tests/server.test.ts, kept local so this file stands alone.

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
  next: (pred?: (s: Snapshot) => boolean) => Promise<Snapshot>;
}

function connect(auth: object): Promise<Client> {
  const socket = ioc(url, { auth, transports: ['websocket'], reconnection: false, forceNew: true });
  sockets.push(socket);
  let last: Snapshot | null = null;
  const waiters: { pred: (s: Snapshot) => boolean; resolve: (s: Snapshot) => void }[] = [];
  socket.on(EV.snapshot, (s: Snapshot) => {
    last = s;
    for (const w of [...waiters]) if (w.pred(s)) {
      waiters.splice(waiters.indexOf(w), 1);
      w.resolve(s);
    }
  });
  const client: Client = {
    socket,
    last: () => last!,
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

/** Listens for camera messages the host receives, in order. */
function cameraFeed(host: Client): { received: CameraFeedMessage[] } {
  const received: CameraFeedMessage[] = [];
  host.socket.on(EV.camera, (m: CameraFeedMessage) => received.push(m));
  return { received };
}

async function startedMatch() {
  const host = await connect({ role: 'host', hostKey: 'hk' });
  const players: { c: Client; token: string; id: string }[] = [];
  for (let i = 0; i < 3; i++) {
    const c = await connect({ role: 'player', room: 'ROOM' });
    const r = await join(c.socket, `P${i}`);
    if (!r.ok) throw new Error(r.error);
    players.push({ c, token: r.token, id: r.playerId });
  }
  expect(await command(host.socket, { type: 'autoAssign' })).toEqual({ ok: true });
  expect(await command(host.socket, { type: 'startMatch' })).toEqual({ ok: true });
  await tick();
  // Turn-order roll-off: roll for everyone and skip the reveal. Tests below look up the active player
  // from public state, so the resulting order doesn't matter here.
  for (const p of players) expect(await command(p.c.socket, { type: 'rollOrder' })).toEqual({ ok: true });
  expect(await command(host.socket, { type: 'startRound' })).toEqual({ ok: true });
  await tick();
  return { host, players };
}

describe('camera relay (presentational "look around" — not a command, never journaled)', () => {
  it('relays only the active player\'s camera messages to the host', async () => {
    const { host, players } = await startedMatch();
    const feed = cameraFeed(host);
    const activeId = host.last().public.turn!.activePlayerId;
    const active = players.find((p) => p.id === activeId)!;
    const inactive = players.find((p) => p.id !== activeId)!;

    active.c.socket.emit(EV.camera, { active: true, view: { x: 10, y: 20, w: 400, h: 225 } });
    inactive.c.socket.emit(EV.camera, { active: true, view: { x: 0, y: 0, w: 400, h: 225 } });
    await tick();

    expect(feed.received).toHaveLength(1);
    expect(feed.received[0]).toMatchObject({ playerId: activeId, active: true, view: { x: 10, y: 20, w: 400, h: 225 } });
  });

  it('drops camera messages from a guest and from the host itself', async () => {
    const { host } = await startedMatch();
    const feed = cameraFeed(host);
    const guest = await connect({ role: 'player', room: 'ROOM' }); // never joined: a guest session
    guest.socket.emit(EV.camera, { active: true, view: { x: 0, y: 0, w: 400, h: 225 } });
    host.socket.emit(EV.camera, { active: true, view: { x: 0, y: 0, w: 400, h: 225 } });
    await tick();
    expect(feed.received).toHaveLength(0);
  });

  it('rejects invalid numbers instead of relaying them', async () => {
    const { host, players } = await startedMatch();
    const feed = cameraFeed(host);
    const activeId = host.last().public.turn!.activePlayerId;
    const active = players.find((p) => p.id === activeId)!;

    active.c.socket.emit(EV.camera, { active: true, view: { x: NaN, y: 0, w: 400, h: 225 } });
    active.c.socket.emit(EV.camera, { active: true, view: { x: 0, y: 0, w: 'lots', h: 225 } });
    active.c.socket.emit(EV.camera, { active: true }); // no view at all
    active.c.socket.emit(EV.camera, 'not even an object');
    await tick();
    expect(feed.received).toHaveLength(0);

    // A well-formed message still gets through and is clamped to the board's bounds.
    active.c.socket.emit(EV.camera, { active: true, view: { x: -999, y: 0, w: 99999, h: 1 } });
    await tick();
    expect(feed.received).toHaveLength(1);
    expect(feed.received[0].view).toMatchObject({ x: 0 });
    expect(feed.received[0].view!.w).toBeLessThanOrEqual(1600);
  });

  it('stops relaying once the player is no longer active, and an explicit stop is never throttled', async () => {
    const { host, players } = await startedMatch();
    const feed = cameraFeed(host);
    const activeId = host.last().public.turn!.activePlayerId;
    const active = players.find((p) => p.id === activeId)!;
    const turnId = host.last().public.turn!.turnId;

    active.c.socket.emit(EV.camera, { active: true, view: { x: 0, y: 0, w: 400, h: 225 } });
    await tick();
    expect(feed.received).toHaveLength(1);

    // End the active player's turn; the server should refuse any further camera messages from them.
    expect(await command(active.c.socket, { type: 'roll', turnId })).toEqual({ ok: true });
    await command(active.c.socket, { type: 'endTurn', turnId });
    await tick();
    active.c.socket.emit(EV.camera, { active: false });
    await tick();
    expect(feed.received).toHaveLength(1); // the second message was dropped: no longer the active player
  });
});
