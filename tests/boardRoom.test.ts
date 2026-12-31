import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { io as ioc, type Socket } from 'socket.io-client';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { decide, type Decision } from '../scripts/board/policy';
import { RUNNER, startBoardBot, type BoardBotOptions, type BotEvent } from '../scripts/board/runner';
import { seatChance, viewOf } from '../scripts/board/view';
import type { MatchEngine } from '../src/engine/match';
import { startGameServer } from '../src/server/app';
import { GREYBOX_EV, type MatchSnapshot } from '../src/shared/match';
import type { PlaytestSetup } from '../src/shared/playtest';
import { EV, type CommandResult, type JoinResult } from '../src/shared/types';
import { boardSetup, openBoard, playBoard } from './boardTable';

/** Computer players over real connections: what they may do, and what happens when connections, saves or the server fail. */

type Srv = Awaited<ReturnType<typeof startGameServer>>;
const KEY = 'secret-bot-key';
const servers: Srv[] = [];
const stops: (() => void)[] = [];
const dirs: string[] = [];
afterAll(async () => {
  stops.splice(0).forEach((stop) => stop());
  await Promise.all(servers.splice(0).map((s) => s.close()));
  dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true }));
});
const tmp = () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'board-room-'));
  dirs.push(dir);
  return dir;
};
const serve = async (dataDir: string, setup: PlaytestSetup = boardSetup({ players: 4, bots: 3, rounds: 3 }), port = 0) => {
  const srv = await startGameServer({ port, lanAddress: '127.0.0.1', hostKey: 'hk', roomCode: 'ROOM', seed: 7, dataDir, greybox: true, minigames: [], codeVersion: 'now', playtest: { setup, botKey: KEY } });
  servers.push(srv);
  return srv;
};
const engineOf = (srv: Srv) => srv.rooms.engine as unknown as MatchEngine;

class Device {
  snap!: MatchSnapshot;
  constructor(readonly socket: Socket) {
    socket.on(EV.snapshot, (s: MatchSnapshot) => (this.snap = s));
    stops.push(() => void socket.close());
  }
  static async open(srv: Srv, auth: object): Promise<Device> {
    const d = new Device(ioc(`http://127.0.0.1:${srv.port}`, { auth, transports: ['websocket'], reconnection: false, forceNew: true }));
    let refused: unknown = null;
    d.socket.on(EV.authError, (reason) => (refused = reason)).on('connect_error', (err) => (refused = err.message));
    await vi.waitFor(() => expect(d.snap, JSON.stringify(refused)).toBeTruthy(), { timeout: 5_000 });
    return d;
  }
  command(command: object, commandId = Math.random().toString(36)): Promise<CommandResult> {
    return this.socket.timeout(2_000).emitWithAck(EV.command, { commandId, command });
  }
}
const tvOf = (srv: Srv) => Device.open(srv, { role: 'host', hostKey: 'hk' });
const guestOf = (srv: Srv) => Device.open(srv, { role: 'player', room: engineOf(srv).roomCode });
async function personIn(srv: Srv, seat = 1) {
  const phone = await guestOf(srv);
  const joined: JoinResult = await phone.socket.emitWithAck(EV.join, { name: `Person ${seat}`, seat });
  if (!joined.ok) throw new Error(joined.error);
  return { phone, id: joined.playerId, token: joined.token };
}
/** A person who plays along, as somebody with a phone would. Returns how to make them stop. */
function playAlong(phone: Device, seed = 'person') {
  const done = new Set<string>();
  const chance = seatChance(seed, 0);
  let busy = false;
  const timer = setInterval(async () => {
    if (busy || phone.snap.kind !== 'player') return;
    const now = Date.now();
    const d = decide(viewOf(phone.snap.public, phone.snap.me, now, done, chance));
    if (!d || done.has(d.key) || (d.at ?? 0) > now) return;
    busy = true;
    const result = await phone.command(d.command).catch(() => null);
    if (result?.ok) done.add(d.key);
    busy = false;
  }, 40);
  const stop = () => clearInterval(timer);
  stops.push(stop);
  return stop;
}
const bots = (srv: Srv, count = 3, more: Partial<BoardBotOptions> = {}) => {
  const events: BotEvent[] = [];
  const list = Array.from({ length: count }, (_, i) => {
    const bot = startBoardBot({ url: `http://127.0.0.1:${srv.port}`, key: KEY, n: i + 1, seed: 's', speed: 'instant', botFor: () => null, onEvent: (e) => events.push(e), ...more });
    stops.push(bot.stop);
    return bot;
  });
  return { list, events, of: <T extends BotEvent['type']>(type: T) => events.filter((e): e is Extract<BotEvent, { type: T }> => e.type === type) };
};
const settled = { timeout: 25_000, interval: 50 };
/** A save of a match a few turns on: played in memory up to a certain press of a computer player, and written as the server would. */
async function saveAt(setup: PlaytestSetup, seed: number, policy: string, stopAt: (m: MatchEngine, id: string, d: Decision) => boolean) {
  const dir = tmp();
  const first = await serve(dir, setup);
  const { token } = await personIn(first);
  const [file] = readdirSync(path.join(dir, 'journals'));
  await first.close();
  servers.splice(servers.indexOf(first), 1);
  const m = openBoard({ ...setup, seed });
  let asked = null as { id: string; decision: Decision } | null;
  playBoard(m, { seed: policy, until: () => !!asked, onDecision: (_match, id, decision) => {
    if (id !== 'p1' && stopAt(m, id, decision)) asked = { id, decision };
    return !asked;
  } });
  const at = path.join(dir, 'journals', file);
  const [header] = readFileSync(at, 'utf8').split('\n');
  writeFileSync(at, [header, JSON.stringify({ kind: 'join', now: 1, name: 'Person 1', token }), JSON.stringify({ kind: 'checkpoint', state: { ...m.checkpoint(), roomCode: 'ROOM' } })].join('\n') + '\n');
  return { dir, at, m, token, ...asked! };
}

describe.concurrent('computer players over the network', () => {
  it('play a whole short match beside one person, without a refused press or a stall', async () => {
    const srv = await serve(tmp(), boardSetup({ players: 4, bots: 3, rounds: 2 }));
    const { events, of } = bots(srv);
    const tv = await tvOf(srv);
    const { phone, id } = await personIn(srv, 3);
    playAlong(phone);
    expect(await tv.command({ type: 'startPlaytest' })).toEqual({ ok: true });
    await vi.waitFor(() => expect(engineOf(srv).publicState().phase).toBe('finished'), { timeout: 110_000, interval: 200 });
    const pub = engineOf(srv).publicState();
    expect(pub.round).toBe(2);
    expect(pub.playtest!.seats[2]).toBe(id);
    expect(of('refused')).toEqual([]);
    expect(of('stuck')).toEqual([]);
    expect(new Set(events.map((e) => e.n)).size).toBe(3);
  }, 120_000);

  it('come back after a lost connection while the match waits for them, and do it once', async () => {
    const srv = await serve(tmp());
    const { list, of } = bots(srv, 3, { speed: 'realistic' });
    const tv = await tvOf(srv);
    const { phone, id, token } = await personIn(srv);
    await tv.command({ type: 'startPlaytest' });
    const pub = () => engineOf(srv).publicState();
    await vi.waitFor(() => expect(pub().players.every((p) => p.connected)).toBe(true), settled);
    // It drops out before it has pressed, and again afterwards.
    list[0].socket.io.engine.close();
    await vi.waitFor(() => expect(pub().waitingFor).toEqual([id]), settled);
    expect(of('done').filter((e) => e.decision.key === 'ready' && e.n === 1)).toHaveLength(1);
    list[0].socket.io.engine.close();
    await vi.waitFor(() => expect(pub().players.every((p) => p.connected)).toBe(true), settled);
    // The person goes away. Their seat stays theirs, nobody presses for them, and no computer player counts as stuck.
    phone.socket.close();
    await vi.waitFor(() => expect(pub().players.find((p) => p.id === id)!.connected).toBe(false), settled);
    await new Promise((r) => setTimeout(r, 1_000));
    expect(pub()).toMatchObject({ phase: 'intro', waitingFor: [id] });
    expect(tv.snap).toMatchObject({ host: { stuck: [] } });
    const back = await Device.open(srv, { role: 'player', room: 'ROOM', token });
    expect(await back.command({ type: 'ready' })).toEqual({ ok: true });
    await vi.waitFor(() => expect(pub().phase).toBe('opening'), settled);
  }, 60_000);

  it('hold still in a pause, even with a press on its way', async () => {
    const srv = await serve(tmp());
    const { of } = bots(srv, 3, { speed: 'realistic' });
    const tv = await tvOf(srv);
    await personIn(srv);
    await tv.command({ type: 'startPlaytest' });
    // Everyone has their seat and is thinking, and nobody has pressed yet.
    await vi.waitFor(() => expect(engineOf(srv).publicState().players.every((p) => p.connected)).toBe(true), { timeout: 5_000, interval: 10 });
    expect(await tv.command({ type: 'pause' })).toEqual({ ok: true });
    const before = of('done').length;
    await new Promise((r) => setTimeout(r, 4_500));
    expect(of('done')).toHaveLength(before);
    expect(of('refused')).toEqual([]);
    expect(await tv.command({ type: 'resume' })).toEqual({ ok: true });
    await vi.waitFor(() => expect(of('done').filter((e) => e.decision.key === 'ready')).toHaveLength(3), settled);
  }, 60_000);

  it('send a press again under the same id when its answer was lost, and it counts once', async () => {
    const srv = await serve(tmp());
    const sent: { commandId: string; command: { type: string } }[] = [];
    const { list, of } = bots(srv, 3);
    // The first answer to every press never arrives.
    const { socket } = list[0];
    const real = socket.timeout.bind(socket);
    socket.timeout = ((ms: number) => {
      const flagged = real(ms);
      return { emitWithAck: async (event: string, message: (typeof sent)[number]) => {
        if (event !== EV.command) return real(ms).emitWithAck(event, message);
        const first = !sent.some((x) => x.commandId === message.commandId);
        sent.push(message);
        const answer = await flagged.emitWithAck(event, message);
        if (first) throw new Error('lost');
        return answer;
      } };
    }) as unknown as typeof socket.timeout;
    const tv = await tvOf(srv);
    const { id } = await personIn(srv);
    await tv.command({ type: 'startPlaytest' });
    await vi.waitFor(() => expect(engineOf(srv).publicState().waitingFor).toEqual([id]), settled);
    // Its phone may show that it worked before it asks again. Either way there is one press.
    await new Promise((r) => setTimeout(r, 1_500));
    expect(of('refused')).toEqual([]);
    expect(new Set(sent.filter((x) => x.command.type === 'ready').map((x) => x.commandId)).size).toBe(1);
  }, 60_000);

  it('tell the host which step they are stuck on, nobody else, and take it back', async () => {
    const srv = await serve(tmp());
    /** Presses something that is never allowed there. */
    let broken = true;
    const wrong: Decision = { key: 'ready', command: { type: 'roll', turnId: 99, extra: false }, why: 'broken', must: true };
    const { of } = bots(srv, 1, { think: (v) => (broken && v.me.actions.includes('ready') ? { ...wrong } : null) });
    bots(srv, 3).list[0].stop();
    const tv = await tvOf(srv);
    const { phone } = await personIn(srv);
    await tv.command({ type: 'startPlaytest' });
    // After two refusals it takes the plain way, so a wrong idea alone doesn't stop the match.
    await vi.waitFor(() => expect(of('done').map((e) => e.decision.command.type)).toEqual(['ready']), settled);
    expect(of('refused').length).toBe(RUNNER.plainAfter);
    broken = false;
    // And a message like that from a person's phone is ignored.
    const stuck = () => (tv.snap.kind === 'host' ? tv.snap.host.stuck : null);
    phone.socket.emit(GREYBOX_EV.stuck, 'ready');
    const bot = await Device.open(srv, { role: 'player', bot: { key: KEY, n: 1 } });
    for (const step of ['nonsense', 'constructor', { a: 1 }]) bot.socket.emit(GREYBOX_EV.stuck, step);
    await new Promise((r) => setTimeout(r, 300));
    expect(stuck()).toEqual([]);
    bot.socket.emit(GREYBOX_EV.stuck, 'answer');
    await vi.waitFor(() => expect(stuck()).toMatchObject([{ step: 'answer' }]));
    expect(JSON.stringify(phone.snap)).not.toContain('stuck');
    bot.socket.emit(GREYBOX_EV.stuck, null);
    await vi.waitFor(() => expect(stuck()).toEqual([]));
  }, 60_000);

  it('tell the host as well if there is no safer answer to fall back on', async () => {
    const srv = await serve(tmp());
    const tv = await tvOf(srv);
    const { id } = await personIn(srv);
    const hopeless: Decision = { key: 'withdraw/x', command: { type: 'withdraw', choiceId: 'x' }, why: 'broken', must: true };
    const { of } = bots(srv, 3, { think: (v) => (v.me.actions.includes('ready') ? decide(v) : v.me.playerId === engineOf(srv).publicState().playtest!.computers[0] ? hopeless : null) });
    await tv.command({ type: 'startPlaytest' });
    await vi.waitFor(() => expect(of('stuck')).toMatchObject([{ n: 1, step: 'answer' }]), settled);
    expect(of('refused')).toHaveLength(RUNNER.stuckAfter);
    expect(engineOf(srv).publicState().waitingFor).toEqual([id]);
  }, 60_000);

  it('can’t get in without the key, or into a person’s seat, and nobody can take theirs', async () => {
    const srv = await serve(tmp());
    const tv = await tvOf(srv);
    const { id, token } = await personIn(srv, 2);
    await tv.command({ type: 'startPlaytest' });
    const refused = (auth: object) =>
      new Promise<string>((resolve) => {
        const socket = ioc(`http://127.0.0.1:${srv.port}`, { auth, transports: ['websocket'], reconnection: false, forceNew: true });
        stops.push(() => void socket.close());
        socket.once(EV.authError, (reason: unknown) => resolve(JSON.stringify(reason))).once('connect_error', (err) => resolve(err.message)).once(EV.snapshot, (s: MatchSnapshot) => resolve(s.kind === 'player' ? `in as ${s.me.playerId}` : s.kind));
      });
    expect(await refused({ role: 'player', bot: { key: 'wrong', n: 1 } })).toContain('bad_bot_key');
    expect(await refused({ role: 'host', hostKey: KEY })).not.toBe('host');
    const { computers } = engineOf(srv).publicState().playtest!;
    for (const n of [1, 2, 3]) expect(await refused({ role: 'player', bot: { key: KEY, n } })).toBe(`in as ${computers[n - 1]}`);
    // A number beyond the computer players' seats isn't a person's.
    for (const n of [0, 4, -1, 1.5, '1']) expect(await refused({ role: 'player', bot: { key: KEY, n } }), String(n)).not.toContain('in as');
    expect(await refused({ role: 'player', room: 'ROOM', token })).toBe(`in as ${id}`);
  }, 30_000);
});

describe.concurrent('failures of the server', () => {
  it('a save that fails changes nothing, and the computer player tries again', async () => {
    const srv = await serve(tmp());
    const { of } = bots(srv, 3);
    const tv = await tvOf(srv);
    const { id } = await personIn(srv);
    const m = engineOf(srv);
    const save = m.onSave!;
    let failures = 0;
    m.onSave = (input, after) => {
      if ((input as { kind: string }).kind === 'playerCommand' && failures < 2) {
        const { command } = input as unknown as { command: { type: string } };
        if (command?.type === 'ready') {
          failures++;
          throw new Error('disk full');
        }
      }
      return save(input, after);
    };
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await tv.command({ type: 'startPlaytest' });
    await vi.waitFor(() => expect(of('done').filter((e) => e.decision.key === 'ready')).toHaveLength(3), settled);
    expect(failures).toBe(2);
    expect(m.publicState().waitingFor).toEqual([id]);
    vi.restoreAllMocks();
  }, 40_000);

  it.each(['fast', 'instant'] as const)('nothing can be saved while a computer player (%s) wants to use an item: it keeps to the safe answer, tells the host, slows down and recovers', async (speed) => {
    const setup = boardSetup({ rounds: 40 });
    const { dir, token, id } = await saveAt(setup, 1, 'm1', (m, _id, d) => d.command.type === 'useItem' && m.publicState().choice?.kind === 'walk');
    const srv = await serve(dir, setup);
    const m = engineOf(srv);
    const pub = () => m.publicState();
    const tv = await tvOf(srv);
    await Device.open(srv, { role: 'player', room: 'ROOM', token });
    const tried: { type: string }[] = [];
    let broken = true;
    const save = m.onSave!;
    m.onSave = (input, after) => {
      const press = input as unknown as { kind: string; playerId: string; command: { type: string } };
      if (broken && press.kind === 'playerCommand') {
        if (press.playerId === id) tried.push(press.command);
        throw new Error('disk full');
      }
      return save(input, after);
    };
    const { of } = bots(srv, 7, { speed });
    await vi.waitFor(() => expect(pub().players.every((p) => p.connected)).toBe(true), settled);
    expect(await tv.command({ type: 'resume' })).toEqual({ ok: true });
    const turn = pub().turn!.turnId;
    const stuck = () => (tv.snap.kind === 'host' ? tv.snap.host.stuck!.filter((x) => x.playerId === id) : null);
    await vi.waitFor(() => expect(stuck()).toEqual([{ playerId: id, step: 'answer' }]), { timeout: 12_000, interval: 25 });
    const presses = ['useItem', 'useItem', 'answer', 'answer', 'answer'];
    expect(tried.map((c) => c.type)).toEqual(presses);
    // From here on only now and then, and the warning stays.
    await new Promise((r) => setTimeout(r, 2_500));
    expect(tried.map((c) => c.type)).toEqual(presses);
    expect(stuck()).toHaveLength(1);
    expect(of('stuck').filter((e) => e.step)).toHaveLength(1);
    expect(pub().turn!.turnId).toBe(turn);
    // The disk has room again. It goes on by itself, once, and the warning goes away.
    broken = false;
    const n = of('stuck')[0].n;
    const made = () => of('done').filter((e) => e.n === n);
    await vi.waitFor(() => expect(made().length).toBeGreaterThan(0), settled);
    expect(made()[0].decision.command).toMatchObject({ type: 'answer', option: 'walk' });
    await vi.waitFor(() => expect(stuck()).toEqual([]), settled);
    expect(made().filter((e) => e.decision.key === made()[0].decision.key)).toHaveLength(1);
  }, 60_000);

  it('a save that can’t be played back stops the server and stays as it is', async () => {
    const dir = tmp();
    const first = await serve(dir);
    await personIn(first);
    await first.close();
    servers.splice(servers.indexOf(first), 1);
    const [file] = readdirSync(path.join(dir, 'journals'));
    const at = path.join(dir, 'journals', file);
    // A proper line about something that can't have happened, and a last one that was cut off.
    writeFileSync(at, `${readFileSync(at, 'utf8')}${JSON.stringify({ kind: 'playerCommand', now: 9e12, playerId: 'p1', commandId: 'x', command: { type: 'roll', turnId: 99, extra: false } })}\n{"kind":"ti`);
    const files = () => [readdirSync(dir, { recursive: true }), readFileSync(at, 'utf8'), readFileSync(path.join(dir, 'current.json'), 'utf8')];
    const before = files();
    await expect(serve(dir)).rejects.toThrow('can\'t be played back');
    expect(files()).toEqual(before);
  }, 30_000);

  it('goes on after a restart in the middle of a turn: the host confirms, and each decision counts once', async () => {
    const dir = tmp();
    const setup = boardSetup({ players: 4, bots: 3, rounds: 1 });
    const first = await serve(dir, setup);
    const { port } = first;
    const { events, of } = bots(first, 3);
    let tv = await tvOf(first);
    const { phone, token, id } = await personIn(first);
    playAlong(phone);
    await tv.command({ type: 'startPlaytest' });
    // Somewhere in round 1, while somebody has to decide.
    await vi.waitFor(() => expect(engineOf(first).publicState().phase).toBe('choice'), settled);
    const before = engineOf(first).checkpoint();
    await first.close();
    servers.splice(servers.indexOf(first), 1);

    const second = await serve(dir, setup, port);
    const now = () => engineOf(second).publicState();
    expect(now()).toMatchObject({ roomCode: before.roomCode, paused: true, pauseReason: 'recovered' });
    // The same question, coins, bags and chance as before.
    const after = engineOf(second).checkpoint();
    for (const part of ['ledger', 'inv', 'race', 'stars'] as const) expect(after.play![part], part).toEqual(before.play![part]);
    expect(after.streams).toEqual(before.streams);
    expect(now().choice).toMatchObject({ kind: engineOf(first).publicState().choice!.kind });
    tv = await tvOf(second);
    const back = await Device.open(second, { role: 'player', room: before.roomCode, token });
    expect(back.snap).toMatchObject({ kind: 'player', me: { playerId: id } });
    playAlong(back, 'person again');
    await vi.waitFor(() => expect(now().players.every((p) => p.connected)).toBe(true), settled);
    const held = events.length;
    await new Promise((r) => setTimeout(r, 1_000));
    // Nothing happens before the host says so.
    expect(events).toHaveLength(held);
    expect(await tv.command({ type: 'resume' })).toEqual({ ok: true });
    await vi.waitFor(() => expect(now().phase).toBe('finished'), { timeout: 80_000, interval: 200 });
    expect(of('stuck')).toEqual([]);
    // One accepted command for each roll and each answer in the whole save.
    const [file] = readdirSync(path.join(dir, 'journals'));
    const inputs = readFileSync(path.join(dir, 'journals', file), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
    const answers = inputs.flatMap((l) => (l.kind === 'playerCommand' && l.command.type === 'answer' ? [l.command.choiceId] : []));
    expect(answers.length).toBeGreaterThan(0);
    expect(new Set(answers).size).toBe(answers.length);
  }, 120_000);

  it.each([
    ['a shop', 17, 'shop', /^buy/],
    ['a star', 1, 'star', /^buy/],
  ])('goes on after a restart while a computer player is paying at %s: it pays once', async (_, seed, kind, option) => {
    const setup = boardSetup({ players: 4, bots: 3, rounds: 6 });
    const { dir, at, m, token, id, decision: price } = await saveAt(setup, seed, 's', (match, _id, d) => match.publicState().choice?.kind === kind && d.command.type === 'answer' && option.test(d.command.option));
    const { choiceId } = price.command as { choiceId: string };
    const { team } = m.privateState(id)!;
    const coins = (srv: Srv) => engineOf(srv).publicState().teams[team!].coins;
    const had = m.publicState().teams[team!].coins;
    const paid = () => readFileSync(at, 'utf8').trim().split('\n').map((l) => JSON.parse(l)).filter((l) => l.kind === 'playerCommand' && l.command.choiceId === choiceId);
    let port = 0;
    for (const time of ['before it answered', 'after it paid']) {
      const srv = await serve(dir, setup, port);
      port = srv.port;
      expect(engineOf(srv).publicState(), time).toMatchObject({ roomCode: 'ROOM', paused: true, pauseReason: 'recovered' });
      const players = bots(srv, 3, { speed: 'fast' });
      const tv = await tvOf(srv);
      await Device.open(srv, { role: 'player', room: 'ROOM', token });
      await vi.waitFor(() => expect(engineOf(srv).publicState().players.every((p) => p.connected)).toBe(true), settled);
      const before = coins(srv);
      if (time === 'before it answered') expect([before, paid().length]).toEqual([had, 0]);
      expect(await tv.command({ type: 'resume' })).toEqual({ ok: true });
      await vi.waitFor(() => expect(paid()).toHaveLength(1), settled);
      await new Promise((r) => setTimeout(r, 1_000));
      expect(players.of('refused')).toEqual([]);
      if (time === 'before it answered') expect(coins(srv)).toBeLessThan(had);
      players.list.forEach((b) => b.stop());
      await srv.close();
      servers.splice(servers.indexOf(srv), 1);
    }
    expect(paid()).toHaveLength(1);
  }, 60_000);

  it('a new room starts clean, though its turns have the same numbers', async () => {
    const srv = await serve(tmp());
    const { of } = bots(srv, 3);
    const tv = await tvOf(srv);
    const { id } = await personIn(srv);
    await tv.command({ type: 'startPlaytest' });
    await vi.waitFor(() => expect(of('done').filter((e) => e.decision.key === 'ready')).toHaveLength(3), settled);
    expect(engineOf(srv).publicState().waitingFor).toEqual([id]);
    expect(await tv.command({ type: 'newRoom' })).toEqual({ ok: true });
    await vi.waitFor(() => expect(engineOf(srv).publicState().phase).toBe('lobby'), settled);
    const again = await personIn(srv);
    expect(await tv.command({ type: 'startPlaytest' })).toEqual({ ok: true });
    // The same keys as before, and they are done again here.
    await vi.waitFor(() => expect(of('done').filter((e) => e.decision.key === 'ready')).toHaveLength(6), settled);
    expect(engineOf(srv).publicState().waitingFor).toEqual([again.id]);
    expect(of('refused')).toEqual([]);
  }, 60_000);
});
