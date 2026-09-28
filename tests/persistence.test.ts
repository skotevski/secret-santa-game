import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { io as ioc, type Socket } from 'socket.io-client';
import { startGameServer } from '../src/server/app';
import { resolveHostKey, readJournal, currentPointerPath, journalsDir } from '../src/server/journal';
import { EV, type CommandResult, type JoinResult, type PublicState, type Snapshot } from '../src/shared/types';

type Srv = Awaited<ReturnType<typeof startGameServer>>;

const openServers: Srv[] = [];
const openSockets: Socket[] = [];
const openDirs: string[] = [];

afterEach(async () => {
  openSockets.splice(0).forEach((s) => s.close());
  for (const s of openServers.splice(0)) await s.close();
  for (const d of openDirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

function tmpDataDir(): string {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'persist-test-'));
  openDirs.push(dir);
  return dir;
}

interface Client {
  socket: Socket;
  last: () => Snapshot;
  events: string[];
  next: (pred?: (s: Snapshot) => boolean) => Promise<Snapshot>;
}

function connect(url: string, auth: object): Promise<Client> {
  const socket = ioc(url, { auth, transports: ['websocket'], reconnection: false, forceNew: true });
  openSockets.push(socket);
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

let n = 0;
const command = (s: Socket, command: object, commandId = `id${++n}`) =>
  s.timeout(2000).emitWithAck(EV.command, { commandId, command }) as Promise<CommandResult>;
const join = (s: Socket, name: string) => s.timeout(2000).emitWithAck(EV.join, { name }) as Promise<JoinResult>;
const tick = () => new Promise((r) => setTimeout(r, 80));

/**
 * Fields that legitimately differ right after a restart (nobody has reconnected yet): connection
 * flags, and `version`, which is bumped once more per player (plus the host) as the restored room
 * marks everyone disconnected through normal engine inputs, since their sockets are gone.
 */
function stripConnection(pub: PublicState) {
  // serverNow is the server's clock at snapshot time, so it always moves on across a restart.
  const { hostConnected, paused, pauseReason, players, version, serverNow, ...rest } = pub;
  return { ...rest, players: players.map(({ connected, ...p }) => p) };
}

describe('persistence', () => {
  it('replays a journal after a restart: state, seat tokens, host key, dedupe and continued play all survive', async () => {
    const dataDir = tmpDataDir();
    const hostKey = resolveHostKey(dataDir, undefined, () => 'generated-host-key');

    const srv1 = await startGameServer({
      port: 0,
      lanAddress: '127.0.0.1',
      hostKey,
      roomCode: 'PERS',
      seed: 42,
      dataDir,
    });
    openServers.push(srv1);
    const url1 = `http://127.0.0.1:${srv1.port}`;

    const host1 = await connect(url1, { role: 'host', hostKey });
    const names = ['P0', 'P1', 'P2'];
    const seats: { token: string; id: string }[] = [];
    const players1: Client[] = [];
    for (const name of names) {
      const c = await connect(url1, { role: 'player', room: 'PERS' });
      const r = await join(c.socket, name);
      if (!r.ok) throw new Error(r.error);
      seats.push({ token: r.token, id: r.playerId });
      players1.push(c);
    }
    expect(await command(host1.socket, { type: 'autoAssign' })).toEqual({ ok: true });
    expect(await command(host1.socket, { type: 'startMatch' })).toEqual({ ok: true });
    await tick();

    // Turn-order roll-off: this server uses a real seed, so who goes first isn't ours to pick. Roll for
    // everyone (in join order; the value each gets depends only on when they roll, not on this order),
    // skip the reveal, then work out the resulting turn order so the rest of this test can drive it.
    for (const [i, p] of players1.entries()) {
      expect(await command(p.socket, { type: 'rollOrder' }, `order-${i}`)).toEqual({ ok: true });
    }
    expect(await command(host1.socket, { type: 'startRound' })).toEqual({ ok: true });
    await tick();
    const turnOrder = host1.last().public.turnOrder;
    // Index into `seats`/`players1`/`names` (joining order) for each turn-order position.
    const orderedSeatIdx = turnOrder.map((id) => seats.findIndex((s) => s.id === id));
    const [firstIdx, secondIdx, thirdIdx] = orderedSeatIdx;

    /**
     * Rolls (seed 42) for this seed and this join order: with seat `firstIdx` going first in round 2, its
     * roll lands exactly on the star space with enough team coins to afford it: a real star decision (see
     * the manual round-2 driving below, which exercises that instead of using this generic helper).
     */
    async function driveTurn(seatIdx: number, commandId: string) {
      const p = players1[seatIdx];
      const turnId = p.last().public.turn!.turnId;
      expect(await command(p.socket, { type: 'roll', turnId }, commandId)).toEqual({ ok: true });
      await host1.next((s) => s.public.turn?.turnId === turnId && (s.public.phase === 'starDecision' || s.public.phase === 'turnEnd'));
      if (host1.last().public.phase === 'starDecision') {
        expect(await command(p.socket, { type: 'passStar', turnId })).toEqual({ ok: true });
      }
      expect(await command(p.socket, { type: 'endTurn', turnId })).toEqual({ ok: true });
      await tick();
    }

    // Round 1: reaches the first minigame.
    await driveTurn(firstIdx, 'r1-first-roll');
    await driveTurn(secondIdx, 'r1-second-roll');
    await driveTurn(thirdIdx, 'r1-third-roll');
    await host1.next((s) => s.public.phase === 'minigameInstructions');

    for (const p of players1) expect(await command(p.socket, { type: 'minigameReady', instanceId: host1.last().public.minigame!.instanceId })).toEqual({ ok: true });
    await tick();
    expect(await command(host1.socket, { type: 'startMinigame', instanceId: host1.last().public.minigame!.instanceId })).toEqual({ ok: true });
    await tick();
    for (const [i, p] of players1.entries()) {
      expect(
        await command(p.socket, { type: 'minigameInput', instanceId: host1.last().public.minigame!.instanceId, input: { guess: 1 + i } }),
      ).toEqual({ ok: true });
    }
    await host1.next((s) => s.public.phase === 'minigameResults');
    expect(await command(host1.socket, { type: 'continue', instanceId: host1.last().public.minigame!.instanceId })).toEqual({ ok: true });
    await tick();
    expect(host1.last().public.round).toBe(2);

    // Round 2: whoever goes first this seed lands exactly on the star space (a real star decision);
    // the other two roll normally.
    const firstPlayer = players1[firstIdx];
    const firstTurnId = firstPlayer.last().public.turn!.turnId;
    expect(await command(firstPlayer.socket, { type: 'roll', turnId: firstTurnId }, 'r2-first-roll')).toEqual({ ok: true });
    await host1.next((s) => s.public.phase === 'starDecision');
    expect(host1.last().public.phase).toBe('starDecision');
    expect(await command(firstPlayer.socket, { type: 'passStar', turnId: firstTurnId }, 'r2-first-pass')).toEqual({ ok: true });
    expect(await command(firstPlayer.socket, { type: 'endTurn', turnId: firstTurnId })).toEqual({ ok: true });
    await tick();
    await driveTurn(secondIdx, 'r2-second-roll');
    await driveTurn(thirdIdx, 'r2-third-roll');
    await host1.next((s) => s.public.phase === 'minigameInstructions');

    const preCrash = stripConnection(host1.last().public);
    const preCrashTeams = host1.last().public.teams;

    // Crash: close the server without a clean shutdown of any room state.
    await srv1.close();
    openServers.splice(openServers.indexOf(srv1), 1);

    // The saved host key must still work without HOST_KEY being set again.
    const hostKeyAgain = resolveHostKey(dataDir, undefined, () => 'should-not-be-used');
    expect(hostKeyAgain).toBe(hostKey);

    const srv2 = await startGameServer({ port: 0, lanAddress: '127.0.0.1', hostKey: hostKeyAgain, dataDir });
    openServers.push(srv2);
    const url2 = `http://127.0.0.1:${srv2.port}`;

    // Public state matches, apart from connection flags.
    const guest = await connect(url2, { role: 'player', room: 'PERS' });
    const guestSnap = await guest.next();
    expect(guestSnap.kind).toBe('guest');
    expect(stripConnection(guestSnap.public)).toEqual(preCrash);
    expect(guestSnap.public.teams).toEqual(preCrashTeams);
    expect(guestSnap.public.hostConnected).toBe(false);
    expect(guestSnap.public.players.every((p) => !p.connected)).toBe(true);

    // The host key still works.
    const host2 = await connect(url2, { role: 'host', hostKey: hostKeyAgain });
    const host2Snap = await host2.next();
    expect(host2.events).not.toContain(EV.authError);
    expect(host2Snap.kind).toBe('host');

    // A seat token reconnects to the same seat.
    const p0Again = await connect(url2, { role: 'player', room: 'PERS', token: seats[0].token });
    const p0Snap = await p0Again.next();
    expect(p0Snap.kind).toBe('player');
    expect(p0Snap.kind === 'player' && p0Snap.me.playerId).toBe(seats[0].id);

    // Reconnect the other two seats (any order); one of them holds the retried command below.
    const p2Again = await connect(url2, { role: 'player', room: 'PERS', token: seats[2].token });
    const p1Again = await connect(url2, { role: 'player', room: 'PERS', token: seats[1].token });
    const bySeatIdx = [p0Again, p1Again, p2Again];

    // A retried command id from before the restart is still a duplicate, replayed against whichever
    // seat actually sent it (the one that went first in round 2 - see `firstTurnId` above).
    expect(
      await command(bySeatIdx[firstIdx].socket, { type: 'roll', turnId: firstTurnId }, 'r2-first-roll'),
    ).toEqual({ ok: true, duplicate: true });

    // Play continues normally: finish round 2's minigame and round 3.
    const playersAgain = bySeatIdx;
    for (const p of playersAgain) {
      expect(await command(p.socket, { type: 'minigameReady', instanceId: host2.last().public.minigame!.instanceId })).toEqual({ ok: true });
    }
    await tick();
    expect(await command(host2.socket, { type: 'startMinigame', instanceId: host2.last().public.minigame!.instanceId })).toEqual({ ok: true });
    await tick();
    const mg2 = host2.last().public.minigame!;
    if (mg2.gameId === 'number-guess') {
      for (const [i, p] of playersAgain.entries()) {
        expect(await command(p.socket, { type: 'minigameInput', instanceId: mg2.instanceId, input: { guess: 1 + i } })).toEqual({ ok: true });
      }
    } else {
      // Rounds alternate with the real-time Tap Frenzy; the host ends it early rather than waiting out the clock.
      expect(await command(host2.socket, { type: 'closeSubmissions', instanceId: mg2.instanceId })).toEqual({ ok: true });
    }
    await host2.next((s) => s.public.phase === 'minigameResults');
    expect(await command(host2.socket, { type: 'continue', instanceId: host2.last().public.minigame!.instanceId })).toEqual({ ok: true });
    await tick();
    expect(host2.last().public.round).toBe(3);

    async function driveTurn2(seatIdx: number) {
      const p = playersAgain[seatIdx];
      const turnId = p.last().public.turn!.turnId;
      expect(await command(p.socket, { type: 'roll', turnId })).toEqual({ ok: true });
      await host2.next((s) => s.public.turn?.turnId === turnId && (s.public.phase === 'starDecision' || s.public.phase === 'turnEnd'));
      if (host2.last().public.phase === 'starDecision') {
        expect(await command(p.socket, { type: 'passStar', turnId })).toEqual({ ok: true });
      }
      expect(await command(p.socket, { type: 'endTurn', turnId })).toEqual({ ok: true });
      await tick();
    }
    await driveTurn2(firstIdx);
    await driveTurn2(secondIdx);
    await driveTurn2(thirdIdx);
    await host2.next((s) => s.public.phase === 'minigameInstructions');
    for (const p of playersAgain) {
      expect(await command(p.socket, { type: 'minigameReady', instanceId: host2.last().public.minigame!.instanceId })).toEqual({ ok: true });
    }
    await tick();
    expect(await command(host2.socket, { type: 'startMinigame', instanceId: host2.last().public.minigame!.instanceId })).toEqual({ ok: true });
    await tick();
    for (const [i, p] of playersAgain.entries()) {
      expect(
        await command(p.socket, { type: 'minigameInput', instanceId: host2.last().public.minigame!.instanceId, input: { guess: 1 + i } }),
      ).toEqual({ ok: true });
    }
    await host2.next((s) => s.public.phase === 'minigameResults');
    expect(await command(host2.socket, { type: 'continue', instanceId: host2.last().public.minigame!.instanceId })).toEqual({ ok: true });
    await host2.next((s) => s.public.phase === 'matchEnd');
    expect(host2.last().public.standings).not.toBeNull();
  }, 20000);

  it('counts the outage as paused, so turn timers keep the time they had left', async () => {
    const dataDir = tmpDataDir();
    const opts = { port: 0, lanAddress: '127.0.0.1', hostKey: 'k', roomCode: 'TIME', seed: 7, dataDir };
    const srv1 = await startGameServer(opts);
    openServers.push(srv1);
    const url1 = `http://127.0.0.1:${srv1.port}`;
    const host1 = await connect(url1, { role: 'host', hostKey: 'k' });
    const players = new Map<string, Client>();
    for (const name of ['A', 'B', 'C']) {
      const c = await connect(url1, { role: 'player', room: 'TIME' });
      const r = await join(c.socket, name);
      if (!r.ok) throw new Error(r.error);
      players.set(r.playerId, c);
    }
    await command(host1.socket, { type: 'autoAssign' });
    expect(await command(host1.socket, { type: 'startMatch' })).toEqual({ ok: true });
    for (const c of players.values()) expect(await command(c.socket, { type: 'rollOrder' })).toEqual({ ok: true });
    expect(await command(host1.socket, { type: 'startRound' })).toEqual({ ok: true });
    const first = await host1.next((s) => s.public.phase === 'awaitRoll');
    const active = players.get(first.public.turn!.activePlayerId)!;
    expect(await command(active.socket, { type: 'roll', turnId: first.public.turn!.turnId })).toEqual({ ok: true });
    const waiting = await host1.next((s) => s.public.phase === 'turnEnd');
    const leftBefore = waiting.public.turn!.turnEndDeadline! - waiting.public.serverNow;

    // Crash hard (nothing more reaches the journal, not even the disconnects a clean shutdown would record),
    // stay down for 1.5 s, restart, and bring the shared screen back.
    (srv1.rooms as unknown as { journal: unknown }).journal = null;
    await srv1.close();
    openServers.splice(openServers.indexOf(srv1), 1);
    await new Promise((r) => setTimeout(r, 1500));
    const srv2 = await startGameServer({ ...opts, port: 0 });
    openServers.push(srv2);
    const host2 = await connect(`http://127.0.0.1:${srv2.port}`, { role: 'host', hostKey: 'k' });
    const back = await host2.next((s) => s.public.phase === 'turnEnd' && s.public.hostConnected);
    const leftAfter = back.public.turn!.turnEndDeadline! - back.public.serverNow;
    // Only the moments around the crash itself may be lost, not the 1.5 s outage.
    expect(leftAfter).toBeGreaterThan(leftBefore - 500);
    expect(leftAfter).toBeLessThanOrEqual(leftBefore);
  });

  it('ignores a truncated last journal line (a crash mid-write)', async () => {
    const dataDir = tmpDataDir();
    const srv1 = await startGameServer({ port: 0, lanAddress: '127.0.0.1', hostKey: 'hk', roomCode: 'TRNC', seed: 7, dataDir });
    openServers.push(srv1);
    const url1 = `http://127.0.0.1:${srv1.port}`;
    const host1 = await connect(url1, { role: 'host', hostKey: 'hk' });
    const c = await connect(url1, { role: 'player', room: 'TRNC' });
    const r = await join(c.socket, 'Solo');
    if (!r.ok) throw new Error(r.error);
    await tick();
    await srv1.close();
    openServers.splice(openServers.indexOf(srv1), 1);

    // Simulate a crash mid-write: append a truncated (invalid) JSON line to the current journal.
    const pointer = JSON.parse(readFileSync(currentPointerPath(dataDir), 'utf8')) as { file: string };
    const journalFile = path.join(journalsDir(dataDir), pointer.file);
    const before = readJournal(journalFile);
    writeFileSync(journalFile, readFileSync(journalFile, 'utf8') + '{"kind":"playerCommand","now":123,"pl');

    // readJournal tolerates it directly...
    const after = readJournal(journalFile);
    expect(after.entries.length).toBe(before.entries.length);

    // ...and so does a full server restore.
    const srv2 = await startGameServer({ port: 0, lanAddress: '127.0.0.1', hostKey: 'hk', dataDir });
    openServers.push(srv2);
    const url2 = `http://127.0.0.1:${srv2.port}`;
    const guest = await connect(url2, { role: 'player', room: 'TRNC' });
    const snap = await guest.next();
    expect(snap.public.players).toHaveLength(1);
    expect(snap.public.players[0].name).toBe('Solo');
  });

  it('--fresh / FRESH ignores saved state and starts a clean room', async () => {
    const dataDir = tmpDataDir();
    const srv1 = await startGameServer({ port: 0, lanAddress: '127.0.0.1', hostKey: 'hk', roomCode: 'FRSH', seed: 3, dataDir });
    openServers.push(srv1);
    const url1 = `http://127.0.0.1:${srv1.port}`;
    const c = await connect(url1, { role: 'player', room: 'FRSH' });
    const r = await join(c.socket, 'Ghost');
    if (!r.ok) throw new Error(r.error);
    await tick();
    await srv1.close();
    openServers.splice(openServers.indexOf(srv1), 1);

    const srv2 = await startGameServer({ port: 0, lanAddress: '127.0.0.1', hostKey: 'hk', roomCode: 'FRSH', dataDir, fresh: true });
    openServers.push(srv2);
    const url2 = `http://127.0.0.1:${srv2.port}`;
    const guest = await connect(url2, { role: 'player', room: 'FRSH' });
    const snap = await guest.next();
    expect(snap.public.players).toHaveLength(0);
    expect(snap.public.phase).toBe('lobby');
  });
});
