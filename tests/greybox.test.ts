import { appendFileSync, cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { io as ioc, type Socket } from 'socket.io-client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { startGameServer } from '../src/server/app';
import { currentPointerPath, journalsDir, readJournal } from '../src/server/journal';
import type { MatchSnapshot } from '../src/shared/match';
import { EV, type CommandResult, type JoinResult } from '../src/shared/types';
import { NO_ANIM } from './instantRules';

// A slow QR code gives the clock time to tick in the middle of a restore, which once lost the timers.
vi.mock('qrcode', () => ({
  default: { toDataURL: () => new Promise((resolve) => setTimeout(() => resolve('data:,'), 250)) },
}));

type Srv = Awaited<ReturnType<typeof startGameServer>>;
type PlayerView = Extract<MatchSnapshot, { kind: 'player' }>;
const servers: Srv[] = [];
const sockets: Socket[] = [];
const dirs: string[] = [];

afterEach(async () => {
  vi.restoreAllMocks();
  sockets.splice(0).forEach((s) => s.close());
  await Promise.all(servers.splice(0).map((s) => s.close()));
  dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true }));
});

function tmp(): string {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'greybox-test-'));
  dirs.push(dir);
  return dir;
}

/** The files exactly as a killed server would leave them, taken while it is still running. */
function crashCopy(dataDir: string): string {
  const copy = tmp();
  cpSync(dataDir, copy, { recursive: true });
  return copy;
}

async function serve(dataDir: string, greybox = true): Promise<Srv> {
  const srv = await startGameServer({ port: 0, lanAddress: '127.0.0.1', hostKey: 'hk', roomCode: 'GREY', seed: 1, dataDir, greybox, rules: NO_ANIM });
  servers.push(srv);
  return srv;
}

class Client {
  snap: MatchSnapshot | null = null;
  events: string[] = [];
  private constructor(readonly socket: Socket) {
    socket.on(EV.snapshot, (s: MatchSnapshot) => (this.snap = s));
    for (const e of [EV.authError, EV.sessionEnded, EV.replaced]) socket.on(e, () => this.events.push(e));
  }
  static async open(srv: Srv, auth: object): Promise<Client> {
    const socket = ioc(`http://127.0.0.1:${srv.port}`, { auth, transports: ['websocket'], reconnection: false, forceNew: true });
    sockets.push(socket);
    const client = new Client(socket);
    await vi.waitFor(() => expect(client.snap ?? client.events[0]).toBeTruthy());
    return client;
  }
  get pub() {
    return this.snap!.public;
  }
  get me() {
    return (this.snap as PlayerView).me;
  }
  send(command: object, commandId = Math.random().toString(36)): Promise<CommandResult> {
    return this.socket.timeout(2000).emitWithAck(EV.command, { commandId, command });
  }
  /** Asks for a current view, which also proves every earlier message has been handled. */
  async sync(): Promise<this> {
    this.snap = null;
    this.socket.emit(EV.sync);
    await vi.waitFor(() => expect(this.snap).toBeTruthy(), { interval: 2 });
    return this;
  }
}

const hostAuth = { role: 'host', hostKey: 'hk' };
const seat = (token?: string) => ({ role: 'player', room: 'GREY', token });

interface Table {
  srv: Srv;
  host: Client;
  phones: Map<string, Client>;
  tokens: Map<string, string>;
}

async function table(dataDir: string, players = 4): Promise<Table> {
  const srv = await serve(dataDir);
  const host = await Client.open(srv, hostAuth);
  const phones = new Map<string, Client>();
  const tokens = new Map<string, string>();
  for (let i = 1; i <= players; i++) {
    const c = await Client.open(srv, seat());
    const r: JoinResult = await c.socket.timeout(2000).emitWithAck(EV.join, { name: `P${i}` });
    if (!r.ok) throw new Error(r.error);
    phones.set(r.playerId, c);
    tokens.set(r.playerId, r.token);
  }
  expect(await host.send({ type: 'startMatch', rounds: 40 })).toEqual({ ok: true });
  await host.sync();
  return { srv, host, phones, tokens };
}

async function restart(dataDir: string, tokens: Map<string, string>): Promise<Table> {
  const srv = await serve(dataDir);
  const host = await Client.open(srv, hostAuth);
  const phones = new Map<string, Client>();
  for (const [id, token] of tokens) phones.set(id, await Client.open(srv, seat(token)));
  await host.sync();
  return { srv, host, phones, tokens };
}

/** Does whatever the current controller's phone offers, or closes the round. */
async function step({ host, phones }: Table, option = 'pass'): Promise<CommandResult> {
  const { phase, round, turn, choice } = (await host.sync()).pub;
  if (phase === 'scheduledGame') return host.send({ type: 'finishRound', round });
  const phone = await phones.get(choice?.playerId ?? turn!.activePlayerId)!.sync();
  if (phone.me.choice) return phone.send({ type: 'answer', choiceId: phone.me.choice.id, option });
  return phone.send({ type: phone.me.actions[0], turnId: turn!.turnId });
}

async function untilChoice(t: Table): Promise<void> {
  for (let i = 0; i < 300 && (await t.host.sync()).pub.phase !== 'choice'; i++) expect(await step(t)).toEqual({ ok: true });
  expect(t.host.pub.phase).toBe('choice');
}

const board = (c: Client) => {
  const { teams, star, round, phase, turn } = c.pub;
  return { teams, star, round, phase, turn: turn && { ...turn, endsAt: null } };
};

describe('greybox match over the network', () => {
  it('recovers a pending choice after a crash, applies it once and then plays on identically', async () => {
    const dataDir = tmp();
    const before = await table(dataDir);
    await untilChoice(before);
    const { playerId, price } = before.host.pub.choice!;
    const chooser = await before.phones.get(playerId)!.sync();
    const { choice } = chooser.me;
    const crashed = crashCopy(dataDir);

    const after = await restart(crashed, before.tokens);
    // The TV and every phone are back, but the match waits for the host to confirm.
    expect(after.host.pub).toMatchObject({ paused: true, pauseReason: 'recovered', phase: 'choice', hostConnected: true });
    expect(after.host.pub.players.every((p) => p.connected)).toBe(true);
    expect(board(after.host)).toEqual(board(before.host));
    const phone = await after.phones.get(playerId)!.sync();
    expect(phone.me.choice).toEqual(choice);
    const buy = { type: 'answer', choiceId: choice!.id, option: 'buy' };
    expect(await phone.send(buy, 'buy')).toEqual({ ok: false, error: 'paused' });
    expect(await after.host.send({ type: 'resume' })).toEqual({ ok: true });

    const { team } = after.host.pub.turn!;
    const coins = after.host.pub.teams[team].coins;
    // Two copies in flight together, as a double tap or a resend would arrive.
    const answers = await Promise.all([phone.send(buy, 'buy'), phone.send(buy, 'buy')]);
    expect(answers).toEqual([{ ok: true }, { ok: true, duplicate: true }]);
    expect(await phone.send(buy)).toEqual({ ok: false, error: 'stale' });
    await after.host.sync();
    expect(after.host.pub.teams[team].stars).toBe(before.host.pub.teams[team].stars + 1);
    expect(after.host.pub.teams[team].coins).toBeLessThanOrEqual(coins - price + 3);

    // The original server never stopped. Give it the same answers and compare.
    expect(await chooser.send(buy)).toEqual({ ok: true });
    for (let i = 0; i < 40; i++) {
      expect(await step(after, i % 2 ? 'buy' : 'pass')).toEqual(await step(before, i % 2 ? 'buy' : 'pass'));
      expect(board(await after.host.sync())).toEqual(board(await before.host.sync()));
    }

    // Crash again straight after a purchase: the resent answer is still recognised.
    const again = await restart(crashCopy(crashed), before.tokens);
    expect(await again.phones.get(playerId)!.send(buy, 'buy')).toEqual({ ok: true, duplicate: true });
    expect(board(again.host)).toEqual(board(after.host));
    const pointer = JSON.parse(readFileSync(currentPointerPath(crashed), 'utf8'));
    const kinds = readJournal(path.join(journalsDir(crashed), pointer.file)).entries.map((e) => e.kind as string);
    expect(kinds).toContain('checkpoint');
  }, 30_000);

  it('only the right phone can act, and other phones never see the choice', async () => {
    const t = await table(tmp());
    await untilChoice(t);
    const { playerId } = t.host.pub.choice!;
    const { choice } = (await t.phones.get(playerId)!.sync()).me;
    const guest = await Client.open(t.srv, seat());
    const buy = { type: 'answer', choiceId: choice!.id, option: 'buy' };
    expect(await guest.send(buy)).toEqual({ ok: false, error: 'unauthorized' });
    expect(await t.host.send(buy)).toEqual({ ok: false, error: 'unknown_command' });
    for (const [id, phone] of t.phones) {
      expect(await phone.send({ type: 'resume' })).toEqual({ ok: false, error: 'unknown_command' });
      if (id === playerId) continue;
      expect(await phone.send(buy)).toEqual({ ok: false, error: 'not_your_choice' });
      expect((await phone.sync()).me).toMatchObject({ choice: null, actions: [] });
    }
    const views = JSON.stringify([t.host.snap, guest.snap, ...[...t.phones].filter(([id]) => id !== playerId).map(([, c]) => c.snap)]);
    for (const secret of [choice!.id, 'hk"', '"next"', '"seed"', '"streams"', ...t.tokens.values()]) expect(views).not.toContain(secret);
    expect((await t.host.sync()).pub.phase).toBe('choice');

    const stranger = await Client.open(t.srv, seat('made-up-token'));
    expect(stranger.events).toContain(EV.authError);
    // A second phone on the same seat takes over; the first can no longer act.
    const newer = await Client.open(t.srv, seat(t.tokens.get(playerId)));
    expect((await newer.sync()).me.choice).toEqual(choice);
    await vi.waitFor(() => expect(t.phones.get(playerId)!.events).toContain(EV.replaced));
    expect(await newer.send(buy)).toEqual({ ok: true });
  }, 20_000);

  it('a dropped phone returns to its pending choice without a restart', async () => {
    const t = await table(tmp());
    await untilChoice(t);
    const { playerId } = t.host.pub.choice!;
    const { choice } = (await t.phones.get(playerId)!.sync()).me;
    t.phones.get(playerId)!.socket.close();
    await vi.waitFor(async () => expect((await t.host.sync()).pub.players.find((p) => p.id === playerId)!.connected).toBe(false));
    expect(t.host.pub).toMatchObject({ phase: 'choice', paused: false });
    const back = await Client.open(t.srv, seat(t.tokens.get(playerId)));
    expect(back.me).toMatchObject({ choice, actions: ['answer'] });
  }, 20_000);

  it('a repeated new-room request opens one room', async () => {
    const dataDir = tmp();
    const srv = await serve(dataDir);
    const host = await Client.open(srv, hostAuth);
    expect(await host.send({ type: 'newRoom' }, 'new')).toEqual({ ok: true });
    expect(await host.send({ type: 'newRoom' }, 'new')).toEqual({ ok: true, duplicate: true });
    expect(readdirSync(journalsDir(dataDir))).toHaveLength(2);
  });
});

describe('damaged and mismatched saves', () => {
  const journalOf = (dir: string) => path.join(journalsDir(dir), JSON.parse(readFileSync(currentPointerPath(dir), 'utf8')).file);

  it('survives a half-written last line across two restarts', async () => {
    const dataDir = tmp();
    const first = await table(dataDir);
    await untilChoice(first);
    const one = crashCopy(dataDir);
    appendFileSync(journalOf(one), '{"kind":"playerCommand","now":123,"pl');
    const second = await restart(one, first.tokens);
    expect(board(second.host)).toEqual(board(first.host));
    const third = await restart(crashCopy(one), first.tokens);
    expect(board(third.host)).toEqual(board(first.host));
  }, 20_000);

  it('sets an unreadable save aside and still starts', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const dataDir = tmp();
    await table(dataDir);
    const copy = crashCopy(dataDir);
    const file = journalOf(copy);
    const lines = readFileSync(file, 'utf8').split('\n');
    lines[2] = lines[2].slice(0, 10);
    writeFileSync(file, lines.join('\n'));
    const host = await Client.open(await serve(copy), hostAuth);
    expect(host.pub).toMatchObject({ phase: 'lobby', players: [] });
    expect(readdirSync(journalsDir(copy)).some((f) => f.includes('.bad-'))).toBe(true);
  });

  it('never loads a greybox save into the original game', async () => {
    const dataDir = tmp();
    await table(dataDir);
    const copy = crashCopy(dataDir);
    const saved = path.basename(journalOf(copy));
    const host = await Client.open(await serve(copy, false), hostAuth);
    expect(host.pub).toMatchObject({ phase: 'lobby', players: [] });
    expect(readdirSync(journalsDir(copy))).toContain(saved);
  });
});

it.each([true, false])('a slow restart does not use up the turn timer (greybox: %s)', async (greybox) => {
  const dataDir = tmp();
  const srv = await serve(dataDir, greybox);
  const host = await Client.open(srv, hostAuth);
  const phones: Client[] = [];
  for (let i = 0; i < 4; i++) {
    const c = await Client.open(srv, seat());
    await c.socket.timeout(2000).emitWithAck(EV.join, { name: `P${i}` });
    phones.push(c);
  }
  if (!greybox) await host.send({ type: 'autoAssign' });
  expect(await host.send({ type: 'startMatch' })).toEqual({ ok: true });
  if (!greybox) {
    for (const c of phones) await c.send({ type: 'rollOrder' });
    expect(await host.send({ type: 'startRound' })).toEqual({ ok: true });
  }
  const { turnId } = (await host.sync()).pub.turn!;
  for (const c of phones) await c.send({ type: 'roll', turnId });
  const left = (c: Client) => {
    const turn = c.pub.turn as unknown as { endsAt?: number; turnEndDeadline?: number };
    return (turn.endsAt ?? turn.turnEndDeadline)! - c.pub.serverNow;
  };
  const beforeCrash = left(await host.sync());
  expect(beforeCrash).toBeGreaterThan(4000);
  const copy = crashCopy(dataDir);
  await new Promise((r) => setTimeout(r, 1200));
  const back = await Client.open(await serve(copy, greybox), hostAuth);
  if (greybox) expect(await back.send({ type: 'resume' })).toEqual({ ok: true });
  expect(left(await back.sync())).toBeGreaterThan(beforeCrash - 700);
}, 15_000);
