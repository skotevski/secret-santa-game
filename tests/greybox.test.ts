import { appendFileSync, cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { io as ioc, type Socket } from 'socket.io-client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { startGameServer } from '../src/server/app';
import { currentPointerPath, journalsDir, readJournal } from '../src/server/journal';
import { HealthMonitor, summarise } from '../src/server/health';
import { GREYBOX_EV, type HealthReport, type MatchSnapshot } from '../src/shared/match';
import { EV, type CommandResult, type JoinResult } from '../src/shared/types';
import { MatchEngine } from '../src/engine/match';
import { BET_RULES } from '../src/shared/betting';
import { AUCTION_RULES } from '../src/shared/boss';
import { cellAt, CHANCE_RULES } from '../src/shared/chance';
import { ITEM } from '../src/shared/items';
import { setUpMatch } from '../scripts/setup-match';
import { towardsStar } from '../scripts/steer';
import { NO_ANIM } from './instantRules';

// A slow QR code gives the clock time to tick in the middle of a restore, which once lost the timers.
vi.mock('qrcode', () => ({
  default: { toDataURL: () => new Promise((resolve) => setTimeout(() => resolve('data:,'), 250)) },
}));

// These tests play hundreds of turns in real time, so moves take no time to show unless a test asks for it.
const pace = vi.hoisted(() => ({ real: false }));
vi.mock('../src/shared/turnEvents', async (original) => {
  const real = await original<typeof import('../src/shared/turnEvents')>();
  return { ...real, playbackMs: (events: Parameters<typeof real.playbackMs>[0]) => (pace.real ? real.playbackMs(events) : 0) };
});

type Srv = Awaited<ReturnType<typeof startGameServer>>;
type PlayerView = Extract<MatchSnapshot, { kind: 'player' }>;
const servers: Srv[] = [];
const sockets: Socket[] = [];
const dirs: string[] = [];

afterEach(async () => {
  vi.restoreAllMocks();
  pace.real = false;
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

async function serve(dataDir: string, greybox = true, scenario?: string): Promise<Srv> {
  const srv = await startGameServer({ port: 0, lanAddress: '127.0.0.1', hostKey: 'hk', roomCode: 'GREY', seed: 1, dataDir, greybox, scenario, rules: NO_ANIM });
  servers.push(srv);
  return srv;
}

class Client {
  snap: MatchSnapshot | null = null;
  /** Every view it was ever sent, exactly as it arrived. */
  heard: string[] = [];
  events: string[] = [];
  private constructor(readonly socket: Socket) {
    socket.on(EV.snapshot, (s: MatchSnapshot) => {
      this.snap = s;
      this.heard.push(JSON.stringify(s));
    });
    for (const e of [EV.authError, EV.sessionEnded, EV.replaced, EV.removed]) socket.on(e, () => this.events.push(e));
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
  async view() {
    return (await this.sync()).snap as PlayerView;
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

/** `opensWith` has the host open the room with a new-room request of that id instead of using the first room. */
async function table(dataDir: string, { players = 4, opensWith }: { players?: number; opensWith?: string } = {}): Promise<Table> {
  const srv = await serve(dataDir);
  const host = await Client.open(srv, hostAuth);
  if (opensWith) expect(await host.send({ type: 'newRoom' }, opensWith)).toEqual({ ok: true });
  const phones = new Map<string, Client>();
  const tokens = new Map<string, string>();
  for (let i = 1; i <= players; i++) {
    const c = await Client.open(srv, seat());
    const r: JoinResult = await c.socket.timeout(2000).emitWithAck(EV.join, { name: `P${i}` });
    if (!r.ok) throw new Error(r.error);
    phones.set(r.playerId, c);
    tokens.set(r.playerId, r.token);
  }
  await setUpMatch(host, phones, { length: 'reference' });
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
  const mine = phone.me.choice;
  if (mine?.kind === 'reel') return phone.send({ type: 'stopReel', reelId: mine.id, at: Date.now() });
  if (mine) return phone.send({ type: 'answer', choiceId: mine.id, option: mine.kind === 'star' ? option : towardsStar(host.pub) });
  return phone.send({ type: phone.me.actions[0], turnId: turn!.turnId, ...(phone.me.actions[0] === 'roll' ? { extra: turn!.again } : {}) });
}

async function untilStar(t: Table): Promise<void> {
  for (let i = 0; i < 1000 && (await t.host.sync()).pub.choice?.kind !== 'star'; i++) expect(await step(t)).toEqual({ ok: true });
  expect(t.host.pub.choice?.kind).toBe('star');
}

const board = (c: Client) => {
  const { teams, star, round, phase, turn } = c.pub;
  return { teams, star, round, phase, turn: turn && { ...turn, endsAt: null } };
};

describe('greybox match over the network', () => {
  it('recovers a pending choice after a crash, applies it once and then plays on identically', async () => {
    const dataDir = tmp();
    const before = await table(dataDir);
    await untilStar(before);
    const { playerId } = before.host.pub.choice!;
    const { price } = before.host.pub.star!;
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
    expect(after.host.pub.teams[team].coins).toBeLessThanOrEqual(coins - price + 6);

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
    await untilStar(t);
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
    for (const secret of [choice!.id, 'hk"', '"waiting"', '"games"', '"seed"', '"streams"', ...t.tokens.values()]) expect(views).not.toContain(secret);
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
    await untilStar(t);
    const { playerId } = t.host.pub.choice!;
    const { choice } = (await t.phones.get(playerId)!.sync()).me;
    t.phones.get(playerId)!.socket.close();
    await vi.waitFor(async () => expect((await t.host.sync()).pub.players.find((p) => p.id === playerId)!.connected).toBe(false));
    expect(t.host.pub).toMatchObject({ phase: 'choice', paused: false });
    const back = await Client.open(t.srv, seat(t.tokens.get(playerId)));
    expect(back.me).toMatchObject({ choice, actions: ['answer'] });
  }, 20_000);

  it('tells every phone when a move has been shown, refuses to be hurried, and skips the rest of it after a crash', async () => {
    const dataDir = tmp();
    const t = await table(dataDir);
    pace.real = true;
    const { turnId, activePlayerId } = t.host.pub.turn!;
    const phone = t.phones.get(activePlayerId)!;
    const said: { ready: boolean; actions: string[]; at: number }[] = [];
    phone.socket.on(EV.snapshot, (s: PlayerView) => s.public.turn && said.push({ ready: s.public.turn.readyAt === null, actions: s.me.actions, at: s.public.serverNow }));
    expect(await phone.send({ type: 'roll', turnId, extra: false })).toEqual({ ok: true });
    await phone.sync();
    const { readyAt, events } = phone.pub.turn!;
    expect(events.length).toBeGreaterThan(1);
    const next = phone.me.choice ? { type: 'answer', choiceId: phone.me.choice.id, option: phone.me.choice.options[0] } : { type: 'endTurn', turnId };
    expect(await phone.send(next)).toEqual({ ok: false, error: 'still_moving' });
    const crashed = crashCopy(dataDir);

    // Nobody asks for this update and no screen has to report that it is done.
    await vi.waitFor(() => expect(said.at(-1)).toMatchObject({ ready: true, actions: [next.type] }), { timeout: 8000 });
    expect(said.at(-1)!.at).toBeGreaterThanOrEqual(readyAt!);
    for (const s of said.slice(0, -1)) if (!s.ready) expect(s.actions).toEqual([]);
    expect(await phone.send(next)).toEqual({ ok: true });

    const after = await restart(crashed, t.tokens);
    expect(after.host.pub).toMatchObject({ pauseReason: 'recovered', turn: { readyAt: null, events } });
    expect(await after.host.send({ type: 'resume' })).toEqual({ ok: true });
    expect(await after.phones.get(activePlayerId)!.send(next)).toEqual({ ok: true });
  }, 20_000);

  it('a repeated new-room request opens one room', async () => {
    const dataDir = tmp();
    const srv = await serve(dataDir);
    const host = await Client.open(srv, hostAuth);
    expect(await Promise.all([host.send(newRoom, 'new'), host.send(newRoom, 'new')])).toContainEqual({ ok: true });
    expect(await host.send(newRoom, 'new')).toEqual(duplicate);
    expect(readdirSync(journalsDir(dataDir))).toHaveLength(2);
  });
});

const newRoom = { type: 'newRoom' };
const duplicate = { ok: true, duplicate: true };
const rooms = (dataDir: string) => readdirSync(journalsDir(dataDir));

describe('new-room requests across restarts', () => {
  it('a repeat after each restart keeps the recovered greybox match and its pending choice', async () => {
    let dataDir = tmp();
    const first = await table(dataDir, { opensWith: 'open' });
    await untilStar(first);
    const { playerId } = first.host.pub.choice!;
    const { choice } = (await first.phones.get(playerId)!.sync()).me;

    let t = first;
    for (let restarts = 1; restarts <= 3; restarts++) {
      dataDir = crashCopy(dataDir);
      t = await restart(dataDir, first.tokens);
      const saved = rooms(dataDir);
      expect(await t.host.send(newRoom, 'open')).toEqual(duplicate);
      expect(rooms(dataDir)).toEqual(saved);
      expect(board(await t.host.sync())).toEqual(board(first.host));
      expect(t.host.pub.players).toEqual(first.host.pub.players);
      expect((await t.phones.get(playerId)!.sync()).me.choice).toEqual(choice);
      expect([...t.phones.values()].flatMap((c) => c.events)).toEqual([]);
    }
    // The recovered choice still works, and a different request still opens a room.
    expect(await t.host.send({ type: 'resume' })).toEqual({ ok: true });
    expect(await t.phones.get(playerId)!.send({ type: 'answer', choiceId: choice!.id, option: 'buy' })).toEqual({ ok: true });
    expect(await t.host.send(newRoom, 'another')).toEqual({ ok: true });
    expect((await t.host.sync()).pub).toMatchObject({ phase: 'lobby', players: [] });
  }, 30_000);

  it('a repeat after each restart keeps the recovered original game', async () => {
    let dataDir = tmp();
    const srv = await serve(dataDir, false);
    const host = await Client.open(srv, hostAuth);
    expect(await host.send(newRoom, 'open')).toEqual({ ok: true });
    const tokens: string[] = [];
    for (let i = 1; i <= 4; i++) {
      const c = await Client.open(srv, seat());
      const joined: JoinResult = await c.socket.timeout(2000).emitWithAck(EV.join, { name: `P${i}` });
      if (joined.ok) tokens.push(joined.token);
    }
    expect(await host.send({ type: 'autoAssign' })).toEqual({ ok: true });
    expect(await host.send({ type: 'startMatch' })).toEqual({ ok: true });
    // The match is paused while the TV is away, so its deadlines rightly move on by the length of the outage.
    const moves = ['version', 'serverNow', 'paused', 'pausedAt', 'pauseReason', 'rollDeadlines'];
    const view = (c: Client) => JSON.parse(JSON.stringify(c.pub, (key, value) => (moves.includes(key) ? undefined : value)));
    const before = view(await host.sync());

    for (let restarts = 1; restarts <= 2; restarts++) {
      dataDir = crashCopy(dataDir);
      const again = await serve(dataDir, false);
      const tv = await Client.open(again, hostAuth);
      const phones = await Promise.all(tokens.map((token) => Client.open(again, seat(token))));
      const saved = rooms(dataDir);
      expect(await tv.send(newRoom, 'open')).toEqual(duplicate);
      expect(rooms(dataDir)).toEqual(saved);
      expect(view(await tv.sync())).toEqual(before);
      expect(phones.flatMap((c) => c.events)).toEqual([]);
      if (restarts === 2) expect(await tv.send(newRoom, 'another')).toEqual({ ok: true });
    }
  }, 20_000);

  it.each([true, false])('remembers earlier requests as well as the latest (greybox: %s)', async (greybox) => {
    const dataDir = tmp();
    const host = await Client.open(await serve(dataDir, greybox), hostAuth);
    expect(await host.send(newRoom, 'one')).toEqual({ ok: true });
    expect(await host.send(newRoom, 'two')).toEqual({ ok: true });
    expect(await host.send(newRoom, 'one')).toEqual(duplicate);
    const copy = crashCopy(dataDir);
    const back = await Client.open(await serve(copy, greybox), hostAuth);
    for (const id of ['one', 'two']) expect(await back.send(newRoom, id)).toEqual(duplicate);
    expect(rooms(copy)).toHaveLength(3);
  });
});

describe('damaged and mismatched saves', () => {
  it.each([true, false])('restores a save from before new-room requests were recorded (greybox: %s)', async (greybox) => {
    const dataDir = tmp();
    const srv = await serve(dataDir, greybox);
    const phone = await Client.open(srv, seat());
    await phone.socket.timeout(2000).emitWithAck(EV.join, { name: 'P1' });
    const copy = crashCopy(dataDir);
    const [header, ...rest] = readFileSync(journalOf(copy), 'utf8').split('\n');
    const { openedBy: _, ...old } = JSON.parse(header);
    writeFileSync(journalOf(copy), [JSON.stringify(old), ...rest].join('\n'));
    const host = await Client.open(await serve(copy, greybox), hostAuth);
    expect(host.pub.players.map((p) => p.name)).toEqual(['P1']);
    expect(await host.send(newRoom, 'open')).toEqual({ ok: true });
    expect(await host.send(newRoom, 'open')).toEqual(duplicate);
  });

  const journalOf = (dir: string) => path.join(journalsDir(dir), JSON.parse(readFileSync(currentPointerPath(dir), 'utf8')).file);

  it('survives a half-written last line across two restarts', async () => {
    const dataDir = tmp();
    const first = await table(dataDir);
    await untilStar(first);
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

  it.each([
    [undefined, 'shops'],
    ['shops', undefined],
    ['shops', 'bags'],
  ])('never carries a match opened as "%s" on as "%s", and keeps its file', async (saved, now) => {
    const dataDir = tmp();
    const phone = await Client.open(await serve(dataDir, true, saved), seat());
    await phone.socket.timeout(2000).emitWithAck(EV.join, { name: 'P1' });
    const again = await Client.open(await serve(crashCopy(dataDir), true, saved), hostAuth);
    expect(again.pub).toMatchObject({ scenario: saved ?? null, players: [{ name: 'P1' }] });
    const copy = crashCopy(dataDir);
    const file = path.basename(journalOf(copy));
    const host = await Client.open(await serve(copy, true, now), hostAuth);
    expect(host.pub).toMatchObject({ scenario: now ?? null, players: [] });
    expect(readdirSync(journalsDir(copy))).toContain(file);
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
  if (greybox) await setUpMatch(host, new Map(await Promise.all(phones.map(async (c) => [(await c.view()).me.playerId, c] as const))), {});
  else {
    expect(await host.send({ type: 'startMatch' })).toEqual({ ok: true });
    for (const c of phones) await c.send({ type: 'rollOrder' });
    expect(await host.send({ type: 'startRound' })).toEqual({ ok: true });
  }
  const { turnId } = (await host.sync()).pub.turn!;
  for (const c of phones) await c.send({ type: 'roll', turnId, extra: false });
  for (let i = 0; greybox && i < 20; i++)
    for (const c of phones) {
      const { choice } = (await c.view()).me;
      if (choice) await c.send({ type: 'answer', choiceId: choice.id, option: choice.options[0] });
    }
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

it('names the pending decision to the host only', async () => {
  const t = await table(tmp());
  await untilStar(t);
  const { host, phones } = t;
  const { playerId } = (await host.sync()).pub.choice!;
  const { decisionId } = (host.snap as Extract<MatchSnapshot, { kind: 'host' }>).host;
  expect(decisionId).toMatch(/^GREY\/decision\/\d+\/0$/);
  for (const phone of phones.values()) expect(JSON.stringify(await phone.view())).not.toContain(decisionId);
  // It identifies the decision without letting anyone answer it.
  expect(await phones.get(playerId)!.send({ type: 'answer', choiceId: decisionId, option: 'buy' })).toEqual({ ok: false, error: 'stale' });
  phones.get(playerId)!.socket.close();
  await vi.waitFor(async () => expect((await host.sync()).pub.players.find((p) => p.id === playerId)!.connected).toBe(false));
  expect(await host.send({ type: 'letTeammateAnswer', decisionId })).toEqual({ ok: true });
});

/** Round 1 of a prepared test situation, with the TV and every phone. */
const opened = async (dataDir: string, scenario: string, players = 4): Promise<Table> => {
  const srv = await serve(dataDir, true, scenario);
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
  await setUpMatch(host, phones, { length: 'test' });
  await host.sync();
  return { srv, host, phones, tokens };
};

describe('Stage 4 review, over the network', () => {
  const decision = (host: Client) => (host.snap as Extract<MatchSnapshot, { kind: 'host' }>).host.decisionId;

  it('a missing player with a full bag: help works, and neither the TV nor a rival hears what it is about', async () => {
    const dataDir = tmp();
    const { host, phones, tokens } = await opened(dataDir, 'bags');
    const { activePlayerId: ana, team, turnId } = host.pub.turn!;
    const ben = host.pub.teams[team].members.find((id) => id !== ana)!;
    const rivals = [...phones].filter(([id]) => id !== ana && id !== ben).map(([, c]) => c);
    const helper = phones.get(ben)!;
    const mine = (await helper.view()).me.bags.find((b) => b.playerId === ben)!;
    const { uid, sends } = mine.items.find((i) => i.item === ITEM.secondChance)!;
    const send = { type: 'sendItem', turnId, from: mine.pawn, uid, sends };
    for (const c of [host, ...rivals]) c.heard = [];
    expect(await helper.send(send)).toEqual({ ok: true });
    phones.get(ana)!.socket.close();
    await vi.waitFor(async () => expect((await host.sync()).pub.recovery).toEqual([{ playerId: ana, what: 'team', helpers: [ben], allowed: false }]));
    expect(await host.send({ type: 'rollFor', turnId, extra: false })).toEqual({ ok: false, error: 'item_waiting' });
    expect(await host.send({ type: 'letTeammateAnswer', decisionId: decision(await host.sync()) })).toEqual({ ok: true });

    // A crash keeps the permission. Ana stays away, and comes back only at the very end.
    const copy = crashCopy(dataDir);
    const srv = await serve(copy, true, 'bags');
    const tv = await Client.open(srv, hostAuth);
    const again = await Client.open(srv, seat(tokens.get(ben)));
    expect(await tv.send({ type: 'resume' })).toEqual({ ok: true });
    for (const c of [helper, again]) {
      const { choice, bags } = (await c.view()).me;
      expect(choice).toMatchObject({ kind: 'transfer', playerId: ana, item: ITEM.secondChance });
      const out = bags.find((b) => b.playerId === ana)!.items[0].uid;
      expect(await c.send({ type: 'answer', choiceId: choice!.id, option: `swap/${out}` })).toEqual({ ok: true });
      expect((await c.view()).me.bags.map((b) => b.items.length).sort()).toEqual([2, 3]);
      expect(await c.send(send)).toMatchObject({ ok: false });
    }
    expect((await host.sync()).pub.recovery).toEqual([{ playerId: ana, what: 'roll', helpers: [ben], allowed: false }]);

    const heard = [host, ...rivals].flatMap((c) => c.heard);
    expect(heard.length).toBeGreaterThan(6);
    for (const text of heard) expect(text).not.toMatch(/transfer|swap\/|sending":\{|full bag|passed .* to pawn/i);
    for (const text of host.heard) expect(text).not.toMatch(/"uid"|"bags":|"sends"/);
    const back = await Client.open(srv, seat(tokens.get(ana)));
    expect((await back.view()).me.actions).toContain('roll');
  }, 15_000);

  it('a press that comes too late settles the attack, and everyone is told at once', async () => {
    const { host, phones } = await opened(tmp(), 'attacks');
    // Let the turns go by until an attack on a shielded pawn is possible, and make it.
    const attack = async () => {
      const { turnId, activePlayerId } = (await host.sync()).pub.turn!;
      const { usable } = (await phones.get(activePlayerId)!.view()).me;
      const shielded = host.pub.teams.flatMap((t, i) => (i === host.pub.turn!.team ? [] : [`pawn/${t.pawns[0].id}`]));
      const pick = usable.flatMap((u) => u.targets.filter((x) => shielded.includes(x)).map((target) => ({ uid: u.uid, target })))[0];
      expect(await phones.get(activePlayerId)!.send({ type: 'useItem', turnId, ...pick })).toEqual({ ok: true });
    };
    await attack();
    const { playerId } = (await host.sync()).pub.choice!;
    const defender = phones.get(playerId)!;
    const { choice } = (await defender.view()).me;
    const bag = JSON.stringify((await defender.view()).me.bags);
    const option = choice!.options.find((o) => o.startsWith('block/'))!;
    expect(option).toBeTruthy();
    // The timer sleeps through the deadline.
    vi.spyOn(MatchEngine.prototype, 'tick').mockReturnValue(false);
    const now = Date.now;
    vi.spyOn(Date, 'now').mockImplementation(() => now() + 5100);
    const others = [host, ...phones.values()].filter((c) => c !== defender);
    for (const c of others) c.snap = null;
    expect(await defender.send({ type: 'answer', choiceId: choice!.id, option })).toEqual({ ok: false, error: 'stale' });
    await vi.waitFor(() => others.forEach((c) => expect(c.snap?.public.choice).toBeNull()));
    expect(JSON.stringify((await defender.view()).me.bags)).toBe(bag);
  }, 15_000);
});

describe('betting, over the network', () => {
  /** Plays to the first contest that somebody can bet on. */
  const untilBets = async (t: Table): Promise<void> => {
    for (let i = 0; i < 60 && (await t.host.sync()).pub.phase !== 'betting'; i++) expect(await step(t)).toEqual({ ok: true });
    expect(t.host.pub.phase).toBe('betting');
  };
  const bet = (t: Table, outcome: number, amount: number) => ({ type: 'bet', bettingId: t.host.pub.betting!.id, outcome, amount });
  /** Who may bet, and everyone else who listens. */
  const groups = (t: Table) => {
    const { bettors } = t.host.pub.betting!;
    const team = t.host.pub.teams.find((x) => x.members.includes(bettors[0]))!.members;
    return { team, others: [t.host, ...[...t.phones].filter(([id]) => !team.includes(id)).map(([, c]) => c)] };
  };
  // Sockets go by the same clock, so time can't be moved ahead for one of these. A shorter window will do.
  const { windowMs } = BET_RULES;
  afterEach(() => void (BET_RULES.windowMs = windowMs));

  it('no message tells anybody else that a bet was placed, changed or taken back', async () => {
    const t = await opened(tmp(), 'duel', 8);
    await untilBets(t);
    const { team, others } = groups(t);
    const [a, b] = team.map((id) => t.phones.get(id)!);
    const guest = await Client.open(t.srv, seat());
    const quiet = [...others, guest];
    await Promise.all([...quiet, a, b].map((c) => c.sync()));
    const before = quiet.map((c) => JSON.stringify({ ...c.pub, serverNow: 0 }));
    for (const c of [...quiet, b]) c.heard = [];
    expect(await a.send(bet(t, 0, 2))).toEqual({ ok: true });
    expect(await a.send(bet(t, 1, 6))).toEqual({ ok: true });
    expect(await a.send({ type: 'cancelBet', bettingId: t.host.pub.betting!.id })).toEqual({ ok: true });
    expect(await a.send(bet(t, 1, 4))).toEqual({ ok: true });
    // Refused ones aren't heard either.
    expect(await a.send(bet(t, 1, 5))).toEqual({ ok: false, error: 'invalid_bet' });
    expect(await others[1].send(bet(t, 1, 2))).toMatchObject({ ok: expect.any(Boolean) });
    await vi.waitFor(() => expect(b.heard).toHaveLength(4));
    // Only the coins that are left, and never whose bet it is or on what (Q382 A).
    expect(b.heard.map((x) => (JSON.parse(x) as PlayerView).me.bet).map((x) => [x!.free, x!.reserved, x!.mine])).toEqual([[18, 2, null], [14, 6, null], [20, 0, null], [16, 4, null]]);
    for (const c of quiet) if (c !== others[1]) expect(c.heard).toEqual([]);
    // Nor does asking for a fresh view, or coming back.
    await Promise.all(quiet.map((c) => c.sync()));
    expect(quiet.map((c) => JSON.stringify({ ...c.pub, serverNow: 0 }))).toEqual(before);
    for (const c of [...quiet, b]) for (const text of c.heard) expect(text).not.toMatch(/"outcome":|"slips"|"holds"|"seat"|"quiet"/);
  }, 20_000);

  it('everyone hears the bets together, then the result, and coins only move with that', async () => {
    const t = await opened(tmp(), 'solo');
    BET_RULES.windowMs = 1200;
    await untilBets(t);
    pace.real = true;
    const { team, others } = groups(t);
    const [a, b] = team.map((id) => t.phones.get(id)!);
    expect(await a.send(bet(t, 0, 6))).toEqual({ ok: true });
    expect(await b.send(bet(t, 1, 2))).toEqual({ ok: true });
    for (const c of [...others, a, b]) c.heard = [];
    await vi.waitFor(() => [...others, a, b].forEach((c) => expect(c.snap?.public.betting?.bets).toHaveLength(2)), { timeout: 3000 });
    const first = others.map((c) => JSON.parse(c.heard.find((x) => x.includes('"outcome":'))!) as MatchSnapshot);
    for (const { public: s } of first) {
      expect(s.betting!.contest.won).toBeNull();
      expect(s.teams.map((x) => x.coins)).toEqual([20, 20]);
      expect(s.turn!.events.at(-1)).toMatchObject({ type: 'bets' });
    }
    // Too late now, for a new bet and for the old one.
    expect(await a.send(bet(t, 0, 2))).toEqual({ ok: false, error: 'betting_closed' });
    expect(await b.send({ type: 'cancelBet', bettingId: t.host.pub.betting!.id })).toEqual({ ok: false, error: 'betting_closed' });
    await vi.waitFor(() => expect(others[0].snap?.public.betting).toBeNull(), { timeout: 5000 });
    const { pub } = await t.host.sync();
    const index = pub.teams.findIndex((x) => x.members.includes(team[0]));
    // Six came back as ten, and two are gone.
    expect(pub.teams[index].coins).toBe(22);
    expect(pub.turn!.events.find((e) => e.type === 'betsSettled')).toMatchObject({ changes: [{ team: index, coins: 2 }] });
  }, 20_000);

  it('a crash while bets are open keeps bets, rates and time, and nothing is paid twice', async () => {
    BET_RULES.windowMs = 3000;
    const dataDir = tmp();
    const t = await opened(dataDir, 'solo');
    await untilBets(t);
    const { team } = groups(t);
    const [a, b] = team;
    const press = bet(t, 0, 4);
    expect(await t.phones.get(a)!.send(press, 'press')).toEqual({ ok: true });
    await t.phones.get(b)!.sync();
    const open = crashCopy(dataDir);

    const srv = await serve(open, true, 'solo');
    const host = await Client.open(srv, hostAuth);
    const phones = new Map<string, Client>();
    for (const [id, token] of t.tokens) phones.set(id, await Client.open(srv, seat(token)));
    await host.sync();
    expect(host.pub).toMatchObject({ paused: true, pauseReason: 'recovered', phase: 'betting' });
    expect(host.pub.betting).toEqual(t.host.pub.betting);
    const mine = (await phones.get(a)!.view()).me.bet;
    expect(mine).toEqual((await t.phones.get(a)!.view()).me.bet);
    expect(mine).toMatchObject({ free: 16, reserved: 4, mine: { outcome: 0, amount: 4, gross: 7 } });
    expect((await phones.get(b)!.view()).me.bet).toMatchObject({ free: 16, reserved: 4, mine: null });
    expect(await phones.get(a)!.send(bet(t, 1, 6))).toEqual({ ok: false, error: 'paused' });
    const left = host.pub.endsAt! - host.pub.pausedAt!;
    expect(left).toBeGreaterThan(1500);
    // A bet doesn't save the clock, which would tell when it was made. So up to a second is given back, as ever.
    expect(left).toBeLessThanOrEqual(3000);
    expect(await host.send({ type: 'resume' })).toEqual({ ok: true });
    await host.sync();
    expect(Math.abs(host.pub.endsAt! - host.pub.serverNow - left)).toBeLessThan(500);
    // The press is known, so a phone that sends it again changes nothing.
    expect(await phones.get(a)!.send(press, 'press')).toEqual({ ok: true, duplicate: true });

    await vi.waitFor(async () => expect((await host.sync()).pub.betting).toBeNull(), { timeout: 5000 });
    const paid = host.pub.teams.map((x) => x.coins);
    expect(paid[(await phones.get(a)!.view()).me.team!]).toBe(23);
    // And once more, now that they have been paid.
    const last = await serve(crashCopy(open), true, 'solo');
    expect((await Client.open(last, hostAuth)).pub.teams.map((x) => x.coins)).toEqual(paid);
  }, 30_000);

  it('a phone that drops finds its bet again, and only a player in the contest holds things up', async () => {
    const t = await opened(tmp(), 'solo');
    await untilBets(t);
    const { team } = groups(t);
    const [player] = t.host.pub.betting!.contest.sides[0].players;
    expect(await t.phones.get(team[0])!.send(bet(t, 1, 6))).toEqual({ ok: true });
    t.phones.get(team[0])!.socket.close();
    await vi.waitFor(async () => expect((await t.host.sync()).pub.players.filter((p) => !p.connected)).toHaveLength(1));
    expect(t.host.pub).toMatchObject({ recovery: [], betting: { left: null } });
    const back = await Client.open(t.srv, seat(t.tokens.get(team[0])));
    expect(back.me).toMatchObject({ actions: ['bet', 'cancelBet'], bet: { mine: { outcome: 1, amount: 6 } } });

    t.phones.get(player)!.socket.close();
    await vi.waitFor(async () => expect((await t.host.sync()).pub.betting!.left).not.toBeNull());
    expect(t.host.pub).toMatchObject({ endsAt: null, recovery: [{ playerId: player, what: 'contest' }] });
    const goOn = { type: 'playWithout', bettingId: t.host.pub.betting!.id, playerIds: [player] };
    expect(await back.send(goOn)).toEqual({ ok: false, error: 'unknown_command' });
    expect(await t.host.send(goOn)).toEqual({ ok: true });
    expect((await t.host.sync()).pub).toMatchObject({ endsAt: expect.any(Number), recovery: [], betting: { left: null } });
  }, 20_000);

  it('a second player who drops is waited for too, whatever the host decided about the first', async () => {
    const t = await opened(tmp(), 'duel', 6);
    await untilBets(t);
    const [a, b] = t.host.pub.betting!.contest.sides.flatMap((x) => x.players);
    const recovery = async () => (await t.host.sync()).pub.recovery.map((r) => r.playerId);
    const goOn = (id: string) => t.host.send({ type: 'playWithout', bettingId: t.host.pub.betting!.id, playerIds: [id] });
    t.phones.get(a)!.socket.close();
    await vi.waitFor(async () => expect(await recovery()).toEqual([a]));
    expect(await goOn(a)).toEqual({ ok: true });
    expect(await recovery()).toEqual([]);
    t.phones.get(b)!.socket.close();
    await vi.waitFor(async () => expect(await recovery()).toEqual([b]));
    expect(t.host.pub).toMatchObject({ endsAt: null, waitingFor: [b], betting: { left: expect.any(Number) } });
    await Client.open(t.srv, seat(t.tokens.get(b)));
    expect(await recovery()).toEqual([]);
    expect(t.host.pub).toMatchObject({ endsAt: expect.any(Number), betting: { left: null } });
  }, 20_000);

  it('fresh views on the TV, a guest and a rival move on the same way while somebody bets', async () => {
    const t = await opened(tmp(), 'solo');
    await untilBets(t);
    const { team, others } = groups(t);
    const a = t.phones.get(team[0])!;
    const watchers = [...others, await Client.open(t.srv, seat())];
    const versions = async () => (await Promise.all(watchers.map((c) => c.sync()))).map((c) => c.pub.version);
    const before = await versions();
    // Somebody presses all the time, more often than the clock is saved.
    const until = Date.now() + 3300;
    for (let i = 0; Date.now() < until; i++) {
      expect(await a.send(i % 3 === 2 ? { type: 'cancelBet', bettingId: t.host.pub.betting!.id } : bet(t, i % 2, 2 + 2 * (i % 3)))).toEqual({ ok: true });
      await new Promise((r) => setTimeout(r, 250));
    }
    const after = await versions();
    expect(new Set(before).size).toBe(1);
    expect(new Set(after).size).toBe(1);
    // As in a window without bets, where the clock is saved once a second.
    expect(after[0] - before[0]).toBeGreaterThanOrEqual(2);
    expect(after[0] - before[0]).toBeLessThanOrEqual(3);
  }, 20_000);

  it('a fresh view between two beats of the clock is the same, whether or not somebody just pressed', async () => {
    const t = await opened(tmp(), 'solo');
    await untilBets(t);
    const { team, others } = groups(t);
    const a = t.phones.get(team[0])!;
    const watchers = [...others, await Client.open(t.srv, seat())];
    // Nothing but the presses could move the clock now.
    vi.spyOn(MatchEngine.prototype, 'tick').mockReturnValue(false);
    const views = async () => (await Promise.all(watchers.map((c) => c.sync()))).map((c) => JSON.stringify(c.snap));
    const before = await views();
    for (const command of [bet(t, 0, 2), bet(t, 1, 6), bet(t, 1, 5), { type: 'cancelBet', bettingId: t.host.pub.betting!.id }]) {
      await new Promise((r) => setTimeout(r, 30));
      await a.send(command);
      expect(await views()).toEqual(before);
    }
  }, 20_000);
});

describe('Boss Auctions and reels, over the network', () => {
  /** The first player takes card 1, which is the auction, and keeps it. */
  const untilBids = async (t: Table): Promise<void> => {
    for (let i = 0; i < 6 && (await t.host.sync()).pub.phase !== 'auction'; i++) expect(await step(t)).toEqual({ ok: true });
    expect(t.host.pub.phase).toBe('auction');
  };
  const bid = (t: Table, amount: number) => ({ type: 'bid', auctionId: t.host.pub.auction!.id, amount });
  /** One team, and everyone else who listens. */
  const groups = (t: Table) => {
    const [team] = t.host.pub.teams.map((x) => x.members);
    return { team, others: [t.host, ...[...t.phones].filter(([id]) => !team.includes(id)).map(([, c]) => c)] };
  };
  const recovered = async (t: Table, dataDir: string, scenario: string): Promise<Table> => {
    const srv = await serve(crashCopy(dataDir), true, scenario);
    const host = await Client.open(srv, hostAuth);
    const phones = new Map<string, Client>();
    for (const [id, token] of t.tokens) phones.set(id, await Client.open(srv, seat(token)));
    await host.sync();
    expect(host.pub).toMatchObject({ paused: true, pauseReason: 'recovered' });
    return { ...t, srv, host, phones };
  };
  const { windowMs } = AUCTION_RULES;
  afterEach(() => void (AUCTION_RULES.windowMs = windowMs));

  it('no message, time or fresh view tells anybody else that a team has bid', async () => {
    const t = await opened(tmp(), 'auction-half', 8);
    await untilBids(t);
    const { team, others } = groups(t);
    const [a, b] = team.map((id) => t.phones.get(id)!);
    const quiet = [...others, await Client.open(t.srv, seat())];
    // Nothing but the bids could move the clock now.
    vi.spyOn(MatchEngine.prototype, 'tick').mockReturnValue(false);
    const views = async () => (await Promise.all(quiet.map((c) => c.sync()))).map((c) => JSON.stringify(c.snap));
    const before = await views();
    await b.sync();
    for (const c of [...quiet, b]) c.heard = [];
    for (const [client, amount, answer] of [
      [a, 5, { ok: true }],
      [b, 9, { ok: true }],
      [a, 999, { ok: false, error: 'bid_too_high' }],
      [a, -1, { ok: false, error: 'invalid_bid' }],
      [a, 0, { ok: true }],
    ] as const) {
      await new Promise((r) => setTimeout(r, 30));
      expect(await client.send(bid(t, amount))).toEqual(answer);
    }
    await vi.waitFor(() => expect(b.heard).toHaveLength(3));
    expect(b.heard.map((x) => (JSON.parse(x) as PlayerView).me.auction).map((x) => [x!.bid, x!.by])).toEqual([[5, team[0]], [9, team[1]], [0, team[0]]]);
    for (const c of quiet) expect(c.heard).toEqual([]);
    expect(await views()).toEqual(before);
    // What the loser will get is already settled. Nobody is told that either, and least of all what it is.
    for (const c of [...quiet, a, b]) for (const text of c.heard) expect(text).not.toMatch(/"penalty"|"bids"/);
    expect(await t.host.send(bid(t, 3))).toMatchObject({ ok: false });
  }, 20_000);

  it('teammates who press at once leave one bid, and a crash keeps it, its time and the penalty', async () => {
    AUCTION_RULES.windowMs = 3000;
    const dataDir = tmp();
    const t = await opened(dataDir, 'auction-coins');
    await untilBids(t);
    const { team, others } = groups(t);
    const [a, b] = team.map((id) => t.phones.get(id)!);
    const press = bid(t, 4);
    expect(await Promise.all([a.send(press, 'press'), b.send(bid(t, 7))])).toEqual([{ ok: true }, { ok: true }]);
    const mine = (await a.view()).me.auction!;
    expect([4, 7]).toContain(mine.bid);
    expect((await b.view()).me.auction).toEqual(mine);
    expect(await others[1].send(bid(t, 2))).toEqual({ ok: true });

    const r = await recovered(t, dataDir, 'auction-coins');
    expect(r.host.pub.auction).toEqual(t.host.pub.auction);
    expect((await r.phones.get(team[0])!.view()).me.auction).toEqual(mine);
    expect(await r.phones.get(team[0])!.send(bid(t, 1))).toEqual({ ok: false, error: 'paused' });
    expect(await r.host.send({ type: 'resume' })).toEqual({ ok: true });
    // The press is known, so a phone that sends it again changes nothing.
    expect(await r.phones.get(team[0])!.send(press, 'press')).toEqual({ ok: true, duplicate: true });
    expect((await r.phones.get(team[0])!.view()).me.auction).toEqual(mine);
    await vi.waitFor(async () => expect((await r.host.sync()).pub.auction).toBeNull(), { timeout: 6000 });
    const events = r.host.pub.turn!.events;
    const bids = r.host.pub.teams.map((_, i) => (i === 0 ? mine.bid : 2));
    expect(events.find((e) => e.type === 'bids')).toMatchObject({ bids });
    expect(events.filter((e) => e.type === 'penalty')).toEqual([{ type: 'penalty', team: 1, penalty: 'coins', fine: null }]);
    expect(await r.phones.get(team[0])!.send({ ...press, amount: 1 })).toEqual({ ok: false, error: 'auction_closed' });
  }, 30_000);

  it('only a team with nobody left stops the clock, and the host may go on without it', async () => {
    const t = await opened(tmp(), 'auction-coins');
    await untilBids(t);
    const { team, others } = groups(t);
    expect(await t.phones.get(team[0])!.send(bid(t, 3))).toEqual({ ok: true });
    t.phones.get(team[0])!.socket.close();
    await vi.waitFor(async () => expect((await t.host.sync()).pub.players.filter((p) => !p.connected)).toHaveLength(1));
    expect(t.host.pub).toMatchObject({ recovery: [], auction: { left: null } });
    t.phones.get(team[1])!.socket.close();
    await vi.waitFor(async () => expect((await t.host.sync()).pub.auction!.left).not.toBeNull());
    expect(await others[1].send(bid(t, 5))).toEqual({ ok: false, error: 'auction_held' });
    expect(t.host.pub.recovery.map((x) => x.what)).toEqual(['auction', 'auction']);
    const goOn = { type: 'bidWithout', auctionId: t.host.pub.auction!.id, playerIds: team };
    expect(await others[1].send(goOn)).toEqual({ ok: false, error: 'unknown_command' });
    expect(await t.host.send(goOn)).toEqual({ ok: true });
    expect((await t.host.sync()).pub).toMatchObject({ endsAt: expect.any(Number), recovery: [], auction: { left: null } });
    // Coming back finds the bid as it was.
    const back = await Client.open(t.srv, seat(t.tokens.get(team[1])));
    expect((await back.view()).me).toMatchObject({ auction: { bid: 3, by: team[0] } });
    expect(back.me.actions).toContain('bid');
  }, 20_000);

  it('a reel stops where the press says, once, for its player only, and a crash brings the same reel back', async () => {
    const dataDir = tmp();
    const t = await opened(dataDir, 'chance', 6);
    for (let i = 0; i < 4 && (await t.host.sync()).pub.choice?.kind !== 'reel'; i++) expect(await step(t)).toEqual({ ok: true });
    const reelOf = (s: MatchSnapshot['public']) => (s.choice?.kind === 'reel' ? s.choice.reel : null)!;
    const reel = reelOf(t.host.pub);
    const by = t.host.pub.choice!.playerId;
    const page = t.phones.get(by)!;
    const reelId = (await page.view()).me.choice!.id;
    const stop = (at: number) => ({ type: 'stopReel', reelId, at });
    const now = Date.now();
    for (const [id, c] of t.phones) if (id !== by) expect(await c.send(stop(now))).toMatchObject({ ok: false });
    expect(await page.send({ ...stop(now), value: 2, cell: 2 })).toMatchObject({ ok: true });
    await vi.waitFor(async () => expect(reelOf((await t.host.sync()).pub)?.name).toBe('exchange'));
    const choice = t.host.pub.choice!;
    // It goes by the moment. Whatever else the press claims is ignored.
    expect(choice.kind === 'reel' && choice.deal.from).toBe(reel.cells[cellAt(reel, now)]);
    expect(await page.send(stop(now))).toMatchObject({ ok: false });

    const r = await recovered(t, dataDir, 'chance');
    expect(r.host.pub.choice).toEqual(t.host.pub.choice);
    const next = (await r.phones.get(by)!.view()).me.choice!.id;
    expect(await r.phones.get(by)!.send({ type: 'stopReel', reelId: next, at: Date.now() })).toEqual({ ok: false, error: 'paused' });
    const { pausedAt } = r.host.pub;
    const showing = cellAt(reelOf(r.host.pub), pausedAt!);
    expect(await r.host.send({ type: 'resume' })).toEqual({ ok: true });
    await r.host.sync();
    // It runs on from the entry that everyone was looking at.
    const moved = Math.floor((r.host.pub.serverNow - pausedAt!) / CHANCE_RULES.stepMs);
    expect(moved).toBeGreaterThanOrEqual(0);
    const resumed = reelOf(r.host.pub);
    expect(resumed.cells).toEqual(reelOf(t.host.pub).cells);
    expect(cellAt(resumed, resumed.startedAt + (pausedAt! - reelOf(t.host.pub).startedAt))).toBe(showing);
  }, 30_000);

  it('a reel that nobody touches keeps its time through a crash, and refuses what was pressed before it', async () => {
    const dataDir = tmp();
    const t = await opened(dataDir, 'chance', 6);
    for (let i = 0; i < 4 && (await t.host.sync()).pub.choice?.kind !== 'reel'; i++) expect(await step(t)).toEqual({ ok: true });
    const choice = t.host.pub.choice!;
    const reel = (choice.kind === 'reel' ? choice.reel : null)!;
    const id = (await t.phones.get(choice.playerId)!.view()).me.choice!.id;
    // Long enough for several saves of the clock. No phone sends anything.
    await new Promise((done) => setTimeout(done, reel.startedAt + 3500 - Date.now()));
    const crashed = Date.now();
    const r = await recovered(t, dataDir, 'chance');
    expect(r.host.pub.choice).toEqual(choice);
    const lost = crashed - r.host.pub.pausedAt!;
    expect(lost).toBeGreaterThanOrEqual(0);
    // A second between saves, and a little for the server's timer and this test's own.
    expect(lost).toBeLessThan(1400);
    expect(await r.host.send({ type: 'resume' })).toEqual({ ok: true });
    const page = r.phones.get(choice.playerId)!;
    expect(await page.send({ type: 'stopReel', reelId: id, at: Date.now() })).toEqual({ ok: false, error: 'press_late' });
    const now = (await page.view()).me.choice!;
    expect(now.kind === 'reel' && now.deal).toEqual(choice.kind === 'reel' && choice.deal);
    expect(await page.send({ type: 'stopReel', reelId: now.id, at: Date.now() })).toEqual({ ok: true });
  }, 30_000);
});

describe('joining and connection health', () => {
  /** A lobby with no phones yet. `joinAs` returns the seat's token. */
  const lobby = async (dataDir: string) => {
    const srv = await serve(dataDir);
    return { srv, host: await Client.open(srv, hostAuth) };
  };
  const joinAs = async (srv: Srv, name: string) => {
    const c = await Client.open(srv, seat());
    const r: JoinResult = await c.socket.timeout(2000).emitWithAck(EV.join, { name });
    if (!r.ok) throw new Error(r.error);
    return { c, id: r.playerId, token: r.token };
  };

  it('a removed seat stays gone after a restart, and every other phone keeps its own', async () => {
    const dataDir = tmp();
    const { srv, host } = await lobby(dataDir);
    const [a, b, c] = [await joinAs(srv, 'A'), await joinAs(srv, 'B'), await joinAs(srv, 'C')];
    expect(await host.send({ type: 'removePlayer', playerId: b.id })).toEqual({ ok: true });
    await vi.waitFor(() => expect(b.c.events).toEqual([EV.removed]));
    const d = await joinAs(srv, 'B');
    expect(d.id).toBe('p4');

    const again = await serve(crashCopy(dataDir));
    expect((await Client.open(again, seat(b.token))).events).toEqual([EV.authError]);
    for (const [{ token, id }, name] of [[a, 'A'], [c, 'C'], [d, 'B']] as const)
      expect((await Client.open(again, seat(token))).me).toMatchObject({ playerId: id, name });
  });

  it('a phone that reconnects during the draw keeps its seat, and a stranger can only watch', async () => {
    const { srv, host } = await lobby(tmp());
    const seats = [await joinAs(srv, 'A'), await joinAs(srv, 'B'), await joinAs(srv, 'C')];
    const { drawId } = (await host.sync()).pub;
    expect(await host.send({ type: 'startDraw', drawId })).toEqual({ ok: true });
    expect(await host.send({ type: 'spin', drawId, spin: 1 })).toEqual({ ok: true });
    seats[0].c.socket.close();
    const back = await Client.open(srv, seat(seats[0].token));
    expect(back.me.playerId).toBe('p1');
    expect(back.pub.draw!.spins).toBe(1);
    const stranger = await Client.open(srv, seat());
    expect(stranger.snap!.kind).toBe('guest');
    expect(await stranger.socket.timeout(2000).emitWithAck(EV.join, { name: 'D' })).toEqual({ ok: false, error: 'draw_started' });
  });

  it('checks every phone on request, and reports to the TV only', async () => {
    const { srv, host } = await lobby(tmp());
    const [a, b] = [await joinAs(srv, 'A'), await joinAs(srv, 'B')];
    const reports: HealthReport[] = [];
    const leaked = vi.fn();
    host.socket.on(GREYBOX_EV.health, (r: HealthReport) => reports.push(r));
    a.c.socket.on(GREYBOX_EV.health, leaked);
    a.c.socket.on(GREYBOX_EV.probe, (_m, ack) => ack());
    // B is awake for the connection, but its page never answers.
    a.c.socket.emit(GREYBOX_EV.startCheck);
    a.c.socket.emit(GREYBOX_EV.motion, 'made up');
    a.c.socket.emit(GREYBOX_EV.motion, 'blocked');
    await vi.waitFor(() => expect(reports.at(-1)?.devices[a.id]?.motion).toBe('blocked'));
    expect(reports.some((r) => r.checking)).toBe(false);

    host.socket.emit(GREYBOX_EV.startCheck);
    await vi.waitFor(() => expect(reports.at(-1)).toMatchObject({ checking: false, devices: { [b.id]: { check: { quality: 'poor' } } } }), { timeout: 12_000 });
    expect(reports.at(-1)!.devices[a.id].check).toMatchObject({ quality: 'good', missed: 0, checks: 20 });
    expect(reports.at(-1)!.devices[b.id].check).toMatchObject({ missed: 20 });
    b.c.socket.close();
    await vi.waitFor(() => expect(reports.at(-1)!.devices[b.id].drops).toBe(1));
    expect(leaked).not.toHaveBeenCalled();
  }, 20_000);

  it('rates connections by typical time, worst time and missed answers', () => {
    const quality = (samples: (number | null)[]) => summarise(samples)?.quality;
    const steady = Array<number | null>(9).fill(20);
    expect(quality([])).toBeUndefined();
    expect(quality([...steady, 30])).toBe('good');
    expect(quality([...steady, 700])).toBe('fair');
    expect(quality([...steady, null])).toBe('fair');
    expect(quality([...steady, null, null])).toBe('poor');
    expect(quality(Array(10).fill(200))).toBe('fair');
    expect(quality(Array(10).fill(500))).toBe('poor');
    expect(quality([null])).toBe('poor');
    const m = new HealthMonitor();
    for (let i = 0; i < 10; i++) m.probed('p1', null);
    for (let i = 0; i < 10; i++) m.probed('p1', 10);
    expect(m.recent('p1')).toMatchObject({ quality: 'good', checks: 10 });
  });

  it.each([
    [true, '/host?key=a', '/tv?key=a'],
    [true, '/join/GREY', '/play/GREY'],
    [false, '/tv?key=a', '/host?key=a'],
    [false, '/play/GREY', '/join/GREY'],
  ])('greybox %s: %s goes to %s', async (greybox, from, to) => {
    const srv = await serve(tmp(), greybox);
    const res = await fetch(`http://127.0.0.1:${srv.port}${from}`, { redirect: 'manual' });
    expect([res.status, res.headers.get('location')]).toEqual([302, to]);
  });
});
