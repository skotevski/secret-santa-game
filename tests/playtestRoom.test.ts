import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { io as ioc, type Socket } from 'socket.io-client';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { botDraw, startBot } from '../scripts/gameBots';
import { MatchEngine } from '../src/engine/match';
import type { MatchGame } from '../src/engine/minigames';
import type { Bot, GameRules } from '../src/minigame-kit/contract';
import { computerPlayer } from '../src/minigame-kit/players';
import starterBot from '../src/minigame-kit/template/bots';
import type { PhoneView, TvView } from '../src/minigame-kit/template/shared';
import { startGameServer } from '../src/server/app';
import { GREYBOX_EV, type MatchSnapshot } from '../src/shared/match';
import { MINIGAME_RULES, type MoveAnswer } from '../src/shared/minigame';
import type { PlaytestSetup } from '../src/shared/playtest';
import { EV, type CommandResult, type JoinResult } from '../src/shared/types';
import { broken, quiz, quizRules } from './roundGames';

/** Trying a minigame over real connections: people's phones, computer players, silence, restarts and who hears what. */

type Srv = Awaited<ReturnType<typeof startGameServer>>;
const servers: Srv[] = [];
const stops: (() => void)[] = [];
const dirs: string[] = [];
// They mostly wait for a real clock, so they run side by side and are cleaned up together.
afterAll(async () => {
  vi.restoreAllMocks();
  stops.splice(0).forEach((stop) => stop());
  await Promise.all(servers.splice(0).map((s) => s.close()));
  dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true }));
});
const tmp = () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'playtest-room-'));
  dirs.push(dir);
  return dir;
};
const setup = (more: Partial<PlaytestSetup> = {}): PlaytestSetup => ({ mode: 'direct', game: 'quiz', players: 4, bots: 3, trio: false, format: 'individual', ...more });
const serve = async (dataDir: string, playtest: PlaytestSetup | null = setup(), games: MatchGame[] = [quiz()], port = 0) => {
  const srv = await startGameServer({ port, lanAddress: '127.0.0.1', hostKey: 'hk', roomCode: 'ROOM', seed: 1, dataDir, greybox: true, minigames: games, codeVersion: 'now', ...(playtest && { playtest: { setup: playtest, botKey: 'secret-bot-key' } }) });
  servers.push(srv);
  return srv;
};
const engineOf = (srv: Srv) => srv.rooms.engine as unknown as MatchEngine;

class Device {
  snap!: MatchSnapshot;
  heard: string[] = [];
  /** Signs of life, as from a page that somebody looks at. */
  awake = true;
  private constructor(readonly socket: Socket) {
    socket.onAny((event, ...args) => this.heard.push(JSON.stringify([event, ...args])));
    socket.on(EV.snapshot, (s: MatchSnapshot) => (this.snap = s));
    const timer = setInterval(() => this.awake && socket.emit(GREYBOX_EV.alive), MINIGAME_RULES.aliveMs);
    stops.push(() => (clearInterval(timer), socket.close()));
  }
  static async open(srv: Srv, auth: object): Promise<Device> {
    const device = new Device(ioc(`http://127.0.0.1:${srv.port}`, { auth, transports: ['websocket'], reconnection: false, forceNew: true }));
    await vi.waitFor(() => expect(device.snap).toBeTruthy());
    return device;
  }
  command(command: object, commandId = Math.random().toString(36)): Promise<CommandResult> {
    return this.socket.timeout(2_000).emitWithAck(EV.command, { commandId, command });
  }
  move(message: object): Promise<MoveAnswer> {
    return this.socket.timeout(2_000).emitWithAck(GREYBOX_EV.move, message);
  }
}
const tvOf = (srv: Srv) => Device.open(srv, { role: 'host', hostKey: 'hk' });
const guestOf = (srv: Srv) => Device.open(srv, { role: 'player', room: engineOf(srv).roomCode });
async function personIn(srv: Srv, name: string, seat: number) {
  const phone = await guestOf(srv);
  const joined: JoinResult = await phone.socket.emitWithAck(EV.join, { name, seat });
  if (!joined.ok) throw new Error(joined.error);
  return { phone, id: joined.playerId, token: joined.token };
}

/** Picks the number that the TV has shown, half a second after it has gone, as points. */
const reader: Bot<{ mine: number | null }, { shown: number | null }> = () => {
  let seen: number | null = null;
  return ({ t, phone, tv }) => {
    seen = tv.shown ?? seen;
    return phone.mine === null && seen !== null && t > 3_500 ? { points: seen } : null;
  };
};
const botsFor = (srv: Srv, count = 3, bot: Bot<any, any> = reader, onMove?: Parameters<typeof startBot>[0]['onMove']) =>
  Array.from({ length: count }, (_, i) => {
    const started = startBot({ url: `http://127.0.0.1:${srv.port}`, key: 'secret-bot-key', n: i + 1, seed: 's', bot, onMove });
    stops.push(started.stop);
    return started;
  });

/** Starts it with these people, everyone ready, up to GO. */
async function toLive(srv: Srv, seats = [1], bots = 3) {
  const tv = await tvOf(srv);
  const people = [];
  for (const seat of seats) people.push(await personIn(srv, `Person ${seat}`, seat));
  expect(await tv.command({ type: 'startPlaytest' })).toEqual({ ok: true });
  const pub = () => engineOf(srv).publicState();
  for (const { phone, id } of people) if (engineOf(srv).privateState(id)!.actions.includes('minigameReady')) expect(await phone.command({ type: 'minigameReady', round: 1, attempt: 1 })).toEqual({ ok: true });
  await vi.waitFor(() => expect(pub().minigame?.stage).toBe('live'), { timeout: 12_000 });
  return { tv, people, pub, bots };
}
const now = (srv: Srv) => Date.now() - engineOf(srv).publicState().minigame!.zeroAt!;

describe.concurrent('computer players over the network', () => {
  it('get ready, watch the TV, answer, and come along when it is played again', async () => {
    const srv = await serve(tmp());
    const made: { n: number; data: { points: number } }[] = [];
    botsFor(srv, 3, reader, (m) => made.push(m as never));
    const { people, pub } = await toLive(srv);
    const [{ phone, id }] = people;
    for (const round of [1, 2]) {
      expect(pub().minigame).toMatchObject({ round, attempt: 1, stretch: 1 });
      const secret = (engineOf(srv).checkpoint().play!.minigame!.state as { secret: number }).secret;
      const move = { round, attempt: 1, stretch: 1, n: 1, at: now(srv), data: { points: 1 } };
      expect(await phone.move(move)).toEqual({ ok: true, n: 1 });
      // The same press again, because its answer got lost.
      expect(await phone.move(move)).toEqual({ ok: true, n: 1 });
      await vi.waitFor(() => expect(pub().minigame?.stage).toBe('locked'), { timeout: 8_000 });
      await vi.waitFor(() => expect(pub().phase).toBe('scheduledGame'), { timeout: 8_000 });
      // All three saw the number on the TV, and it was accepted.
      const { scores } = pub().game!.outcome!;
      expect(Object.values(scores).sort()).toEqual([1, secret, secret, secret].sort());
      // One may repeat its answer before its own screen shows that it was taken. That never counts twice.
      const said = made.splice(0);
      for (const n of [1, 2, 3]) expect(new Set(said.filter((m) => m.n === n).map((m) => m.data.points)), `bot ${n}`).toEqual(new Set([secret]));
      expect(pub().game).toMatchObject({ round, teams: [0, 1], coins: 4 });
      if (round === 2) break;
      expect(await phone.command({ type: 'playAgain', round })).toEqual({ ok: true });
      expect(await phone.command({ type: 'minigameReady', round: 2, attempt: 1 })).toEqual({ ok: true });
      await vi.waitFor(() => expect(pub().minigame?.stage).toBe('live'), { timeout: 12_000 });
    }
    expect(pub().players.find((p) => p.id === id)!.connected).toBe(true);
  }, 60_000);

  it.each<[string, Partial<GameRules<any, any, any, any>>]>([
    ['the TV', { tvView: () => null }],
    ['their phones', { phoneView: () => null }],
    ['the TV or their phones', { tvView: () => null, phoneView: () => null }],
  ])('play a game that has nothing to show on %s, and stop while it is covered', async (_, change) => {
    const srv = await serve(tmp(), setup({ game: 'broken' }), [broken(change)]);
    const sees: unknown[] = [];
    botsFor(srv, 3, () => ({ phone, tv }) => (sees.push([phone, tv]), { points: 5 }));
    const { people: [{ phone, id }], pub, tv } = await toLive(srv);
    const scores = () => (engineOf(srv).checkpoint().play!.minigame!.state as { points: Record<string, number> }).points;
    await vi.waitFor(() => expect(Object.values(scores())).toEqual([5, 5, 5]), { timeout: 3_000 });
    // Every screen can tell an empty view from a covered one.
    expect(phone.snap).toMatchObject({ me: { minigame: { covered: false } } });
    expect(tv.snap).toMatchObject({ host: { minigame: { covered: false } } });
    const before = sees.length;
    await tv.command({ type: 'pause' });
    await vi.waitFor(() => expect(tv.snap).toMatchObject({ host: { minigame: { covered: true, view: null } } }));
    await vi.waitFor(() => expect(phone.snap).toMatchObject({ me: { minigame: { covered: true, view: null } } }));
    expect(engineOf(srv).tvCue).toEqual({ covered: true, view: null });
    const paused = sees.length;
    expect(paused).toBeGreaterThanOrEqual(before);
    await new Promise((r) => setTimeout(r, 500));
    expect(sees).toHaveLength(paused);
    expect(id in scores()).toBe(false);
  }, 30_000);

  it('come along into a new room with nothing left from the old one, and remember through a pause', async () => {
    const srv = await serve(tmp());
    /** Each has a memory, and says how often it has looked so far. */
    const minds: { looks: number; first: number }[] = [];
    const counting: Bot<any, any> = () => {
      const mind = { looks: 0, first: -1 };
      minds.push(mind);
      return ({ t, phone }) => {
        if (!mind.looks++) mind.first = t;
        return phone.mine === null && mind.looks > 5 ? { points: mind.looks } : null;
      };
    };
    const started = botsFor(srv, 3, counting);
    // The answers of the first room never arrive, so every bot still has a move under way when that room closes.
    let deaf = true;
    for (const { socket } of started) {
      const emit = socket.emit.bind(socket);
      socket.emit = ((event: string, ...args: unknown[]) => (deaf && event === GREYBOX_EV.move ? socket : emit(event, ...args))) as never;
    }
    const first = await toLive(srv);
    await vi.waitFor(() => expect(minds.map((m) => m.looks > 6)).toEqual([true, true, true]), { timeout: 3_000 });
    await first.tv.command({ type: 'pause' });
    const kept = minds.map((m) => m.looks);
    await first.tv.command({ type: 'resume' });
    await vi.waitFor(() => expect(first.pub().minigame?.stage).toBe('live'), { timeout: 8_000 });
    await vi.waitFor(() => expect(minds.every((m, i) => m.looks > kept[i] + 5)).toBe(true), { timeout: 3_000 });
    expect(minds).toHaveLength(3);
    const old = engineOf(srv);

    for (const room of [1, 2]) {
      expect(await first.tv.command({ type: 'newRoom' })).toEqual({ ok: true });
      deaf = false;
      expect(engineOf(srv)).not.toBe(old);
      const ann = await personIn(srv, 'Ann again', 1);
      // Nothing from before is pressed or handed in while the seats are still being taken.
      await new Promise((r) => setTimeout(r, 1_500));
      expect(await first.tv.command({ type: 'startPlaytest' })).toEqual({ ok: true });
      const pub = () => engineOf(srv).publicState();
      expect(await ann.phone.command({ type: 'minigameReady', round: 1, attempt: 1 })).toEqual({ ok: true });
      await vi.waitFor(() => expect(pub().minigame?.stage).toBe('live'), { timeout: 8_000 });
      const { zeroAt } = pub().minigame!;
      expect((engineOf(srv).checkpoint().play!.minigame!.state as { points: object }).points).toEqual({});
      const points = () => Object.values((engineOf(srv).checkpoint().play!.minigame!.state as { points: Record<string, number> }).points);
      await vi.waitFor(() => expect(points()).toHaveLength(3), { timeout: 4_000 });
      // A memory that had gone on would have counted on from the old room.
      expect(points()).toEqual([6, 6, 6]);
      expect(minds).toHaveLength(3 + 3 * room);
      expect(zeroAt).not.toBeNull();
    }
  }, 60_000);

  it('only get in with the key, and only into their own seats', async () => {
    const srv = await serve(tmp());
    const open = (auth: object) => {
      const socket = ioc(`http://127.0.0.1:${srv.port}`, { auth, transports: ['websocket'], reconnection: false, forceNew: true });
      stops.push(() => socket.close());
      return new Promise<string>((resolve) => {
        socket.on(EV.authError, () => resolve('refused'));
        socket.on(EV.sessionEnded, () => resolve('ended'));
        socket.on(EV.snapshot, (s: MatchSnapshot) => resolve(s.kind));
      });
    };
    const bot = (key: string, n: unknown) => open({ role: 'player', room: 'ROOM', bot: { key, n } });
    expect(await bot('guess', 1)).toBe('refused');
    expect(await bot('secret-bot-key', 1)).toBe('guest');
    const tv = await tvOf(srv);
    await personIn(srv, 'Ann', 1);
    await tv.command({ type: 'startPlaytest' });
    expect(await bot('guess', 1)).toBe('refused');
    expect(await bot('secret-bot-key', 1)).toBe('player');
    for (const n of [0, 4, -1, 1.5, '1', 'length', null]) expect(await bot('secret-bot-key', n), String(n)).toBe('guest');
    // An ordinary server knows no computer players at all.
    const ordinary = await startGameServer({ port: 0, lanAddress: '127.0.0.1', hostKey: 'hk', roomCode: 'OTHR', seed: 1, dataDir: tmp(), greybox: true, minigames: [quiz()] });
    servers.push(ordinary);
    const socket = ioc(`http://127.0.0.1:${ordinary.port}`, { auth: { role: 'player', bot: { key: 'secret-bot-key', n: 1 } }, transports: ['websocket'], reconnection: false, forceNew: true });
    stops.push(() => socket.close());
    await new Promise<void>((resolve) => socket.on(EV.sessionEnded, () => resolve()));
  }, 20_000);
});

describe.concurrent('a phone that goes quiet', () => {
  it('stops the game after a second although its connection stays open, and goes on when it is back', async () => {
    const srv = await serve(tmp(), setup({ bots: 2 }));
    botsFor(srv, 2, () => () => null);
    const { people, pub, tv } = await toLive(srv, [1, 3], 2);
    const [ann, ben] = people;
    ann.phone.awake = false;
    const since = Date.now();
    await vi.waitFor(() => expect(pub().minigame!.stage).toBe('countdown'), { timeout: 3_000, interval: 10 });
    const took = Date.now() - since;
    // Its last sign was up to 250 ms before, and the room looks every 100 ms.
    expect(took).toBeGreaterThan(700);
    expect(took).toBeLessThan(1_400);
    expect(ann.phone.socket.connected).toBe(true);
    expect(pub()).toMatchObject({ waitingFor: [ann.id], endsAt: null, minigame: { stretch: 2 } });
    // Nobody can look at the clue meanwhile.
    await vi.waitFor(() => expect(tv.snap).toMatchObject({ host: { minigame: { view: null } } }));
    expect(ben.phone.snap).toMatchObject({ me: { minigame: { view: null } } });
    await new Promise((r) => setTimeout(r, 600));
    expect(pub().endsAt).toBeNull();
    ann.phone.awake = true;
    await vi.waitFor(() => expect(pub().endsAt).not.toBeNull(), { timeout: 1_000 });
    await vi.waitFor(() => expect(pub().minigame!.stage).toBe('live'), { timeout: 5_000 });
    // A connection that closes stops it at once.
    const closed = Date.now();
    ben.phone.socket.close();
    await vi.waitFor(() => expect(pub().waitingFor).toEqual([ben.id]), { interval: 5 });
    expect(Date.now() - closed).toBeLessThan(500);
  }, 40_000);

  it('never matters while it only watches, and an old page speaks for nobody', async () => {
    const srv = await serve(tmp(), setup({ bots: 0, format: 'onePerTeam' }));
    const { people, pub } = await toLive(srv, [1, 2, 3, 4], 0);
    const plays = pub().minigame!.sides.flat();
    const watching = people.filter((p) => !plays.includes(p.id));
    expect(watching).toHaveLength(2);
    watching[0].phone.awake = false;
    watching[1].phone.socket.close();
    await new Promise((r) => setTimeout(r, 1_600));
    expect(pub().minigame).toMatchObject({ stage: 'live', stretch: 1 });
    // The same person opens the page again elsewhere. The first page still sends signs of life, which count for nothing now.
    const player = people.find((p) => plays.includes(p.id))!;
    const second = await Device.open(srv, { role: 'player', room: 'ROOM', token: player.token });
    second.awake = false;
    expect(second.snap.kind).toBe('player');
    await vi.waitFor(() => expect(pub().waitingFor).toEqual([player.id]), { timeout: 3_000 });
  }, 30_000);
});

describe.concurrent('a restart of the server', () => {
  it('goes on paused before the end, at the end and after paying, with one prize', async () => {
    const dataDir = tmp();
    const srv = await serve(dataDir);
    botsFor(srv);
    const { people, pub, tv } = await toLive(srv);
    const [{ phone, id, token }] = people;
    const copies: [string, string][] = [];
    const crash = (when: string) => {
      const copy = tmp();
      cpSync(dataDir, copy, { recursive: true });
      copies.push([when, copy]);
    };
    expect(await phone.move({ round: 1, attempt: 1, stretch: 1, n: 1, at: now(srv), data: { points: 2e9 } })).toEqual({ ok: true, n: 1 });
    const coins = (s: Srv) => engineOf(s).publicState().teams.map((t) => t.coins);
    const before = coins(srv);
    crash('live');
    await vi.waitFor(() => expect(pub().minigame?.stage).toBe('locked'), { timeout: 8_000 });
    crash('locked');
    expect(await tv.command({ type: 'skipReveal', round: 1, attempt: 1 }, 'skip')).toEqual({ ok: true });
    crash('paid');
    const paid = [before[0] + 4, before[1]];
    expect(coins(srv)).toEqual(paid);
    const secret = pub().game!.outcome!.details;
    await Promise.all(copies.map(async ([when, dir]) => {
      const back = await serve(dir);
      const state = () => engineOf(back).publicState();
      expect(state(), when).toMatchObject({ paused: true, pauseReason: 'recovered', playtest: { mode: 'direct' } });
      botsFor(back);
      const host = await tvOf(back);
      const mine = await Device.open(back, { role: 'player', room: 'ROOM', token });
      expect(mine.snap).toMatchObject({ kind: 'player', me: { playerId: id } });
      await vi.waitFor(() => expect(state().players.every((p) => p.connected)).toBe(true), { timeout: 5_000 });
      expect(await host.command({ type: 'resume' })).toEqual({ ok: true });
      if (when !== 'paid') await vi.waitFor(() => expect(state().minigame?.stage).toBe('locked'), { timeout: 15_000 });
      if (when !== 'paid') expect(coins(back)).toEqual(before);
      const skip = await host.command({ type: 'skipReveal', round: 1, attempt: 1 }, 'skip');
      expect(skip.ok, when).toBe(true);
      expect(coins(back), when).toEqual(paid);
      expect(state().game!.outcome!.scores[id]).toBe(2e9);
      // Nothing was drawn again.
      expect((state().game!.outcome!.details as { secret: number }).secret).toBe((secret as { secret: number }).secret);
      expect(await mine.command({ type: 'playAgain', round: 1 })).toEqual({ ok: true });
      expect(state().minigame).toMatchObject({ round: 2, stage: 'brief' });
    }));
  }, 60_000);

  it('opens a save only with the choices it was made with, and keeps the others', async () => {
    const dataDir = tmp();
    const files = () => readdirSync(path.join(dataDir, 'journals')).filter((f) => f.endsWith('.jsonl')).length;
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const joined = async (playtest: PlaytestSetup | null) => {
      const srv = await serve(dataDir, playtest);
      const { players } = engineOf(srv).publicState();
      if (!players.length) await (playtest ? personIn(srv, 'Ann', 1) : (await guestOf(srv)).socket.emitWithAck(EV.join, { name: 'Ann' }));
      servers.splice(servers.indexOf(srv), 1);
      await srv.close();
      return players.length;
    };
    expect(await joined(setup())).toBe(0);
    expect(await joined(setup())).toBe(1);
    expect(await joined(setup({ bots: 2 }))).toBe(0);
    expect(await joined(null)).toBe(0);
    expect(await joined(setup())).toBe(0);
    expect(files()).toBe(4);
  }, 20_000);

  it('leaves the first game alone when its port is taken', async () => {
    const dataDir = tmp();
    const srv = await serve(dataDir);
    await personIn(srv, 'Ann', 1);
    const read = () => readdirSync(path.join(dataDir, 'journals')).map((f) => readFileSync(path.join(dataDir, 'journals', f), 'utf8'));
    const before = read();
    await expect(serve(dataDir, setup(), [quiz()], srv.port)).rejects.toMatchObject({ code: 'EADDRINUSE' });
    expect(read()).toEqual(before);
    await expect(personIn(srv, 'Ben', 2)).rejects.toThrow('room_full');
  });
});

describe.concurrent('who hears what', () => {
  it('sends the answer to nobody but the TV and, while it shows it, computer players', async () => {
    const srv = await serve(tmp(), setup({ bots: 1, players: 3 }));
    const said = vi.spyOn(console, 'log');
    const guest = await guestOf(srv);
    const [bot] = botsFor(srv, 1);
    // Without its own answer, which is that number once it has given it.
    const botHeard: { at: string | undefined; text: string }[] = [];
    bot.socket.on(EV.snapshot, (s: MatchSnapshot) => botHeard.push({ at: s.public.minigame?.stage, text: JSON.stringify(s).replace(/"mine":\d+/, '') }));
    const { tv, people, pub } = await toLive(srv, [1, 2], 1);
    const secret = String((engineOf(srv).checkpoint().play!.minigame!.state as { secret: number }).secret);
    const [ann, ben] = people;
    const late = await Device.open(srv, { role: 'player', room: 'ROOM', token: ben.token });
    await ann.phone.move({ round: 1, attempt: 1, stretch: 1, n: 1, at: now(srv), data: { points: 41 } });
    await vi.waitFor(() => expect(tv.heard.join()).toContain(`"shown":${secret}`), { timeout: 6_000 });
    await late.move({ round: 1, attempt: 1, stretch: 1, n: 1, at: now(srv), data: { points: 0 } });
    await vi.waitFor(() => expect(pub().minigame?.stage).toBe('locked'), { timeout: 8_000 });
    await vi.waitFor(() => expect(tv.heard.join()).toContain('"scores"'));
    const upTo = (d: Device) => d.heard.filter((text) => !text.includes('"phase":"scheduledGame"')).join('\n');
    // Ben, on both pages, and the guest: neither the number nor what Ann picked. Ann hears back her own.
    for (const [who, d] of Object.entries({ guest, ben: ben.phone, late })) for (const word of [secret, ':41', '"scores"', '"secret"', '"host"', '"tv"']) expect(upTo(d).includes(word), `${who}: ${word}`).toBe(false);
    expect(upTo(ann.phone)).toContain(':41');
    expect(upTo(ann.phone)).not.toContain(secret);
    expect(upTo(guest)).not.toContain('"view"');
    // The computer player sees what the TV shows for as long as it shows it, and never the result or anything of the host's.
    const before = botHeard.filter((s) => s.at !== undefined);
    expect(before.some((s) => s.at === 'live' && s.text.includes(secret))).toBe(true);
    for (const { at, text } of before) {
      if (at !== 'live') expect(text.includes(secret)).toBe(false);
      for (const word of ['"scores"', '"host"', 'hostKey', '"secret"', ':41']) expect(text.includes(word), word).toBe(false);
    }
    for (const word of [secret, 'secret-bot-key', ann.token]) expect(said.mock.calls.flat().join('\n')).not.toContain(word);
  }, 40_000);

  it('is the same on every phone whatever the hidden answer is, until the TV shows it', () => {
    /** The same match twice, to the millisecond, with only the hidden number changed. */
    const run = (secret: number) => {
      const game = broken({ setup: (context) => ({ ...quizRules.setup(context), secret }) });
      const m = new MatchEngine({ roomCode: 'ROOM', seed: 5, playtest: setup({ game: 'broken' }), games: [game] });
      m.setHostConnected(true, 1);
      m.addPlayer('Ann', 1, 'a', 1);
      expect(m.hostCommand({ commandId: 'go', command: { type: 'startPlaytest' } }, 1)).toEqual({ ok: true });
      const ids = m.publicState().players.map((p) => p.id);
      for (const id of ids) m.setPlayerConnected(id, true, 1);
      for (const id of ids) m.playerCommand(id, { commandId: `r${id}`, command: { type: 'minigameReady', round: 1, attempt: 1 } }, 1);
      m.tick(m.publicState().endsAt!);
      const { zeroAt } = m.publicState().minigame!;
      const [mind, draws] = [computerPlayer(reader, ids[1], botDraw('s', 1, 1, 1)), [] as unknown[]];
      const phones: string[] = [];
      const tv: string[] = [];
      for (let t = 100; t <= 4_000; t += 100) {
        m.tick(zeroAt! + t + 1);
        phones.push(JSON.stringify([m.publicState(), ...ids.map((id) => m.privateState(id))]));
        tv.push(JSON.stringify(m.tvCue));
        draws.push(mind.call(null, t, m.privateState(ids[1])!.minigame!.view as never, m.tvCue.view as never));
      }
      return { phones, tv, draws };
    };
    const [a, b] = [run(111), run(222)];
    expect(a.phones).toEqual(b.phones);
    // The control: what the TV shows is another number, for exactly the second in which it does.
    const differ = a.tv.map((text, i) => (text === b.tv[i] ? null : (i + 1) * 100)).filter((t) => t !== null);
    expect(differ).toEqual([2_000, 2_100, 2_200, 2_300, 2_400, 2_500, 2_600, 2_700, 2_800, 2_900]);
    // And a computer player does the same up to then, and something else because of it.
    expect(a.draws.slice(0, 19)).toEqual(b.draws.slice(0, 19));
    expect(a.draws.find((x) => x !== null)).toEqual({ points: 111 });
    expect(b.draws.find((x) => x !== null)).toEqual({ points: 222 });
  });
});

describe.concurrent('the starter’s computer player', () => {
  /** What it picks when the TV shows this door from 1 s to 2 s. `blind` never sees it. */
  const pick = (seed: string, n: number, door: number, blind = false) => {
    const play = computerPlayer(starterBot, `p${n}`, botDraw(seed, n, 1, 1));
    for (let t = 0; t <= 8_000; t += 100) {
      const open = t >= 2_000;
      const phone: PhoneView = { open, mine: null };
      const tv: TvView = { shown: !blind && t >= 1_000 && t < 2_000 ? door : null, open, picked: [] };
      const data = play(t, phone, tv) as { door: number } | null;
      if (data) return { t, door: data.door };
    }
    return null;
  };

  it('plays the same again with the same seed, differs from seat to seat, and beats guessing', () => {
    expect(pick('a', 1, 2)).toEqual(pick('a', 1, 2));
    expect(new Set([1, 2, 3].map((n) => pick('a', n, 2)!.t)).size).toBe(3);
    let seen = 0;
    let blind = 0;
    for (let i = 0; i < 600; i++) {
      const door = 1 + (i % 3);
      seen += pick(`${i}`, 1, door)!.door === door ? 1 : 0;
      blind += pick(`${i}`, 1, door, true)!.door === door ? 1 : 0;
    }
    expect(blind / 600).toBeGreaterThan(0.25);
    expect(blind / 600).toBeLessThan(0.42);
    expect(seen / 600).toBeGreaterThan(0.75);
  });
});
