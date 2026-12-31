import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { io as ioc, type Socket } from 'socket.io-client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setUpMatch } from '../scripts/setup-match';
import type { MatchEngine } from '../src/engine/match';
import type { MatchGame } from '../src/engine/minigames';
import { startGameServer } from '../src/server/app';
import { rememberGames } from '../src/server/catalogue';
import { currentPointerPath, journalsDir, pruneJournals, readJournal, startNewJournal } from '../src/server/journal';
import { GREYBOX_EV, MATCH_RULES, type MatchSnapshot } from '../src/shared/match';
import { MINIGAME_RULES, type MoveAnswer } from '../src/shared/minigame';
import { EV, type CommandResult, type JoinResult } from '../src/shared/types';
import { gates, quiz, Round } from './roundGames';
import { Table } from './table';

/** Rooms on real files: crashes around a minigame, and which saves a server opens. */

type Srv = Awaited<ReturnType<typeof startGameServer>>;
const servers: Srv[] = [];
const sockets: Socket[] = [];
const dirs: string[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  sockets.splice(0).forEach((s) => s.close());
  await Promise.all(servers.splice(0).map((s) => s.close()));
  dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true }));
});
const tmp = () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'round-room-'));
  dirs.push(dir);
  return dir;
};
const crashCopy = (dataDir: string) => {
  const copy = tmp();
  cpSync(dataDir, copy, { recursive: true });
  return copy;
};
const serve = async (dataDir: string, minigames: MatchGame[], more: Partial<Parameters<typeof startGameServer>[0]> = {}) => {
  const srv = await startGameServer({ port: 0, lanAddress: '127.0.0.1', hostKey: 'hk', roomCode: 'NEWR', seed: 1, dataDir, greybox: true, minigames, codeVersion: 'code-now', ...more });
  servers.push(srv);
  return srv;
};
const engineOf = (srv: Srv) => srv.rooms.engine as unknown as MatchEngine;
const currentFile = (dataDir: string) => path.join(journalsDir(dataDir), JSON.parse(readFileSync(currentPointerPath(dataDir), 'utf8')).file);
const token = (id: string) => `token-${id}`;

class Client {
  snap: MatchSnapshot | null = null;
  private constructor(readonly socket: Socket) {
    socket.on(EV.snapshot, (s: MatchSnapshot) => (this.snap = s));
  }
  static async open(srv: Srv, auth: object): Promise<Client> {
    const socket = ioc(`http://127.0.0.1:${srv.port}`, { auth, transports: ['websocket'], reconnection: false, forceNew: true });
    sockets.push(socket);
    const client = new Client(socket);
    await vi.waitFor(() => expect(client.snap).toBeTruthy());
    return client;
  }
  send(command: object, commandId = Math.random().toString(36)): Promise<CommandResult> {
    return this.socket.timeout(2000).emitWithAck(EV.command, { commandId, command });
  }
}
const hostOf = (srv: Srv) => Client.open(srv, { role: 'host', hostKey: 'hk' });
/** Like a real one, it says four times a second that it is there. */
const phoneOf = async (srv: Srv, id: string) => {
  const phone = await Client.open(srv, { role: 'player', room: engineOf(srv).roomCode, token: token(id) });
  const timer = setInterval(() => phone.socket.emit(GREYBOX_EV.alive), MINIGAME_RULES.aliveMs);
  phone.socket.on('disconnect', () => clearInterval(timer));
  return phone;
};

/** Writes the save of a match that has just come to its next real minigame. */
function savedAt(dataDir: string, games: MatchGame[], { code = 'code-then', version = MATCH_RULES.version }: { code?: string; version?: string } = {}): Round {
  const r = Round.next(Table.open(4, { games, rounds: 10 }));
  const journal = startNewJournal(dataDir, { roomCode: 'TEST', seed: 1, scripted: false, debug: false, matchVersion: version, minigames: rememberGames(games, { code }), createdAt: Date.now() - 1_000 });
  r.t.pub.players.forEach((p, i) => journal.append({ kind: 'join', now: i, name: p.name, token: token(p.id) }));
  journal.append({ kind: 'checkpoint', state: r.t.m.checkpoint() });
  return r;
}

async function reopened(dataDir: string, games: MatchGame[]) {
  const srv = await serve(dataDir, games);
  const host = await hostOf(srv);
  const m = engineOf(srv);
  const ids = m.publicState().players.map((p) => p.id);
  const phones = new Map(await Promise.all(ids.map(async (id) => [id, await phoneOf(srv, id)] as const)));
  return { srv, host, phones, m, pub: () => m.publicState() };
}
const play = (srv: Srv, id: string, message: object) => new Promise<MoveAnswer>((resolve) => srv.rooms.play(id, message, resolve));

describe('a crash around a minigame, on real files', () => {
  it('goes on from what was saved at every step, and pays once', async () => {
    const games = [quiz(['individual'])];
    const dataDir = tmp();
    savedAt(dataDir, games);
    const one = await reopened(dataDir, games);
    const copies: Record<string, string> = {};
    const crash = (when: string) => (copies[when] = crashCopy(dataDir));
    expect(one.pub()).toMatchObject({ phase: 'contest', paused: true, pauseReason: 'recovered' });
    expect(await one.host.send({ type: 'resume' })).toEqual({ ok: true });
    const { round, sides } = one.pub().minigame!;
    const [first, ...rest] = sides.flat();
    const id = { round, attempt: 1 };
    const ready = (who: string) => one.phones.get(who)!.send({ type: 'minigameReady', ...id });
    expect(await ready(first)).toEqual({ ok: true });
    crash('brief');
    for (const p of rest) expect(await ready(p)).toEqual({ ok: true });
    crash('countdown');
    await vi.waitFor(() => expect(one.pub().minigame!.stage).toBe('live'), { timeout: 5_000 });
    const at = () => Date.now() - one.pub().minigame!.zeroAt!;
    const move = { ...id, stretch: 1, n: 1, at: at(), data: { points: 5 } };
    expect(await play(one.srv, first, move)).toEqual({ ok: true, n: 1 });
    crash('live');
    // A retry and a stranger, through the room.
    expect(await play(one.srv, first, move)).toEqual({ ok: true, n: 1 });
    // The host's press waits for its millisecond, and is confirmed after that.
    expect(await one.host.send({ type: 'pause' })).toEqual({ ok: true });
    expect(one.pub()).toMatchObject({ paused: true, minigame: { stage: 'countdown', stretch: 2 } });
    expect(await one.host.send({ type: 'resume' })).toEqual({ ok: true });
    await vi.waitFor(() => expect(one.pub().minigame!.stage).toBe('live'), { timeout: 5_000 });
    // A phone that goes silent stops it at once, and so does one that hangs up.
    one.srv.rooms.setPresent(rest[0], false);
    await vi.waitFor(() => expect(one.pub()).toMatchObject({ waitingFor: [rest[0]], minigame: { stage: 'countdown', stretch: 3 } }));
    one.srv.rooms.setPresent(rest[0], true);
    await vi.waitFor(() => expect(one.pub().minigame!.stage).toBe('live'), { timeout: 5_000 });
    one.phones.get(rest[1])!.socket.close();
    await vi.waitFor(() => expect(one.pub()).toMatchObject({ waitingFor: [rest[1]], minigame: { stage: 'countdown', stretch: 4 } }));
    expect(await one.host.send({ type: 'minigameWithout', ...id, playerIds: [rest[1]] })).toEqual({ ok: true });
    await vi.waitFor(() => expect(one.pub().minigame!.stage).toBe('live'), { timeout: 5_000 });
    for (const p of [rest[0], rest[2]]) expect(await play(one.srv, p, { ...id, stretch: 4, n: 1, at: at(), data: { points: 1 } })).toEqual({ ok: true, n: 1 });
    expect(one.pub().minigame!.stage).toBe('locked');
    crash('locked');
    const coins = () => one.pub().teams.reduce((sum, t) => sum + t.coins, 0);
    const before = coins();
    const skip = { type: 'skipReveal', ...id };
    expect(await one.host.send(skip, 'skip')).toEqual({ ok: true });
    expect(coins()).toBe(before + 4);
    crash('paid');

    const stages: Record<string, object> = {
      brief: { stage: 'brief', ready: [first] },
      countdown: { stage: 'countdown', clock: -1 },
      live: { stage: 'countdown', stretch: 2, attempt: 1 },
      locked: { stage: 'locked' },
    };
    await Promise.all(Object.entries(copies).map(async ([when, dir]) => {
      const back = await reopened(dir, games);
      expect(back.pub(), when).toMatchObject({ paused: true, pauseReason: 'recovered', round });
      if (when !== 'paid') expect(back.pub().minigame, when).toMatchObject(stages[when]);
      if (when === 'live') expect((back.m.checkpoint().play!.minigame!.state as { points: object }).points).toEqual({ [first]: 5 });
      expect(await back.host.send({ type: 'resume' })).toEqual({ ok: true });
      const sum = () => back.pub().teams.reduce((all, t) => all + t.coins, 0);
      if (when === 'locked') {
        expect(sum()).toBe(before);
        expect(await back.host.send(skip, 'skip')).toEqual({ ok: true });
      }
      if (when === 'locked' || when === 'paid') {
        expect(sum()).toBe(before + 4);
        expect(await back.host.send(skip, 'skip')).toEqual({ ok: true, duplicate: true });
        expect(await back.host.send(skip)).toEqual({ ok: false, error: 'already_settled' });
        expect(sum()).toBe(before + 4);
      }
    }));
  }, 60_000);

  it('sends the TV its view, phones only their own, and guests nothing', async () => {
    const games = [quiz(['individual'])];
    const dataDir = tmp();
    savedAt(dataDir, games);
    const { srv, host, phones, pub } = await reopened(dataDir, games);
    const guest = await Client.open(srv, { role: 'player', room: 'TEST' });
    const heard: Record<string, string[]> = { guest: [], phone: [] };
    const [p, q] = pub().minigame!.sides.flat();
    guest.socket.on(EV.snapshot, (s) => heard.guest.push(JSON.stringify(s)));
    phones.get(q)!.socket.on(EV.snapshot, (s) => heard.phone.push(JSON.stringify(s)));
    expect(await host.send({ type: 'resume' })).toEqual({ ok: true });
    const id = { round: pub().minigame!.round, attempt: 1 };
    for (const [, phone] of phones) expect(await phone.send({ type: 'minigameReady', ...id })).toEqual({ ok: true });
    await vi.waitFor(() => expect(pub().minigame!.stage).toBe('live'), { timeout: 5_000 });
    for (const phone of phones.keys()) await play(srv, phone, { ...id, stretch: 1, n: 1, at: Date.now() - pub().minigame!.zeroAt!, data: { points: phone === p ? 41 : 0 } });
    await vi.waitFor(() => expect((host.snap as { host: { minigame: { result: unknown } } }).host.minigame.result).toMatchObject({ scores: { [p]: 41 } }));
    const secret = String((engineOf(srv).checkpoint().play!.minigame!.state as { secret: number }).secret);
    for (const text of [...heard.guest, ...heard.phone]) for (const word of [':41', secret, '"scores"', '"state"', '"picks"']) expect(text).not.toContain(word);
    expect(heard.guest.join()).not.toContain('"view"');
  }, 20_000);
});

describe('what a save remembers', () => {
  const base = () => quiz(['individual', 'onePerTeam']);
  it('writes the games, their fingerprints, what was left out and the code into the first line', async () => {
    const dataDir = tmp();
    const draft = { ...gates({ status: 'draft' }) };
    draft.card.id = 'a-draft';
    const tilt = gates({ controls: ['tilt'] as never });
    tilt.card.id = 'a-tilt';
    await serve(dataDir, [quiz(), gates(), draft, tilt], { excludeMinigames: ['gates'] });
    const { header } = readJournal(currentFile(dataDir));
    expect(header).toMatchObject({ matchVersion: 'greybox-19', minigames: { code: 'code-now', excluded: ['gates'] } });
    const { id, kit, rules, formats, controls, seconds, restart, skill } = quiz().card;
    expect(header.minigames!.games).toEqual([{ id, kit, rules, formats, controls, seconds, restart, skill, fingerprint: 'print-quiz' }]);
  });

  /** What a server with `now` does with a match that was saved with `then`, and what a new room there may use. */
  async function both(then: MatchGame[], now: MatchGame[]) {
    const dataDir = tmp();
    savedAt(dataDir, then);
    const file = currentFile(dataDir);
    const saved = readFileSync(file);
    const said = vi.spyOn(console, 'log').mockImplementation(() => {});
    const srv = await serve(dataDir, now);
    const code = engineOf(srv).roomCode;
    const opened = code === 'TEST';
    const uses = readJournal(currentFile(dataDir)).header.minigames!.games.map((g) => g.id);
    if (!opened) {
      const kept = path.join(journalsDir(dataDir), 'kept', path.basename(file));
      expect(readFileSync(kept).equals(saved)).toBe(true);
    } else await srv.rooms.newRoom();
    const fresh = readJournal(currentFile(dataDir)).header.minigames!.games.map((g) => g.id);
    return { opened, uses, fresh, said: said.mock.calls.flat().join('\n'), engine: engineOf(srv) };
  }

  it.each<[string, () => MatchGame[], boolean, string[]]>([
    ['a game is added', () => [gates(), base()], true, ['gates', 'quiz']],
    ['only the look changes', () => [{ ...base() }], true, ['quiz']],
    ['the title and how to play change', () => [quiz(['individual', 'onePerTeam'], { title: 'Other', howTo: ['Now this.'] })], true, ['quiz']],
    ['it goes back to draft', () => [quiz(['individual', 'onePerTeam'], { status: 'draft' })], true, []],
    ['its rules or a kit file change', () => [{ ...base(), fingerprint: 'other' }], false, ['quiz']],
    ['its folder is gone', () => [], false, []],
  ])('%s', async (_, now, opens, fresh) => {
    const result = await both([base()], now());
    expect(result).toMatchObject({ opened: opens, fresh });
    if (opens) expect(result.uses).toEqual(['quiz']);
    else {
      expect(result.said).toContain('"quiz"');
      expect(result.said).toContain('code-then');
      expect(result.engine.publicState()).toMatchObject({ phase: 'lobby', players: [] });
    }
  }, 20_000);

  it('a match in a lobby never uses a game that was added later, and finishes with one that went back to draft', async () => {
    const dataDir = tmp();
    const srv = await serve(dataDir, [base()]);
    const tokens: string[] = [];
    for (let i = 0; i < 4; i++) {
      const phone = await Client.open(srv, { role: 'player', room: 'NEWR' });
      const joined: JoinResult = await phone.socket.timeout(2000).emitWithAck(EV.join, { name: `P${i}` });
      if (joined.ok) tokens.push(joined.token);
    }
    expect(tokens).toHaveLength(4);
    const later = await serve(crashCopy(dataDir), [gates(), quiz(['individual', 'onePerTeam'], { status: 'draft' })]);
    const m = engineOf(later);
    expect(m.publicState().players).toHaveLength(4);
    m.setHostConnected(true, Date.now());
    const ids = m.publicState().players.map((p) => p.id);
    for (const id of ids) m.setPlayerConnected(id, true, Date.now());
    let n = 0;
    const seat = (id?: string) => ({
      send: async (command: object) => {
        const envelope = { commandId: `c${++n}`, command: command as never };
        return id ? m.playerCommand(id, envelope, Date.now()) : m.hostCommand(envelope, Date.now());
      },
      view: async () => ({ public: m.publicState(), me: m.privateState(id ?? ids[0])! }),
    });
    await setUpMatch(seat(), new Map(ids.map((id) => [id, seat(id)])), { length: 'test' });
    const { picks } = m.checkpoint().play!;
    expect(picks.length).toBeGreaterThan(0);
    expect(new Set(picks.map((pick) => pick?.game))).toEqual(new Set(['quiz']));
  }, 20_000);

  it.each(['greybox-18', undefined])('keeps a save of %s, says which version it was, and opens a new room', async (version) => {
    const dataDir = tmp();
    savedAt(dataDir, [base()], { version: version as string });
    const file = currentFile(dataDir);
    if (!version) {
      const [first, ...rest] = readFileSync(file, 'utf8').split('\n');
      const { matchVersion: _, minigames: __, ...header } = JSON.parse(first);
      writeFileSync(file, [JSON.stringify(header), ...rest].join('\n'));
    }
    const said = vi.spyOn(console, 'log').mockImplementation(() => {});
    const srv = await serve(dataDir, []);
    expect(engineOf(srv).roomCode).toBe('NEWR');
    expect(said.mock.calls.flat().join()).toContain(version ?? 'the original game');
    expect(existsSync(path.join(journalsDir(dataDir), 'kept', path.basename(file)))).toBe(true);
  });

  it('keeps a save it can’t open through any number of newer rooms, also on an older version, and opens it again there', async () => {
    const dataDir = tmp();
    savedAt(dataDir, [base()]);
    const name = path.basename(currentFile(dataDir));
    const saved = readFileSync(currentFile(dataDir));
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const changed = [{ ...base(), fingerprint: 'other' }];
    const srv = await serve(dataDir, changed);
    for (let i = 0; i < 8; i++) await srv.rooms.newRoom({ roomCode: `R${i}` });
    const kept = path.join(journalsDir(dataDir), 'kept', name);
    const listed = () => readdirSync(journalsDir(dataDir)).filter((f) => f.endsWith('.jsonl'));
    expect(readFileSync(kept).equals(saved)).toBe(true);
    expect(listed()).toHaveLength(5);
    // An older version deletes all but the newest five that it finds, and knows nothing of the folder.
    pruneJournals(dataDir, 1);
    expect(listed()).toHaveLength(1);
    expect(readFileSync(kept).equals(saved)).toBe(true);
    // Back on the code it was saved with, one line in current.json opens it, and it goes on in the same file.
    const copy = crashCopy(dataDir);
    writeFileSync(currentPointerPath(copy), JSON.stringify({ file: `kept/${name}` }));
    const back = await serve(copy, [base()]);
    expect(engineOf(back).publicState()).toMatchObject({ roomCode: 'TEST', phase: 'contest', pauseReason: 'recovered' });
    expect(statSync(path.join(journalsDir(copy), 'kept', name)).size).toBeGreaterThan(saved.length);
  }, 20_000);

  it('protects every save it finds, not only the current one, and doesn’t count them', async () => {
    const dataDir = tmp();
    mkdirSync(journalsDir(dataDir), { recursive: true });
    const line = (matchVersion: string) => `${JSON.stringify({ kind: 'header', format: 1, roomCode: 'OLDR', scripted: false, debug: false, seed: 1, matchVersion, minigames: rememberGames([]), createdAt: 1 })}\n`;
    for (let i = 1; i <= 7; i++) writeFileSync(path.join(journalsDir(dataDir), `OLD${i}-${i}.jsonl`), line('greybox-18'));
    for (let i = 1; i <= 7; i++) writeFileSync(path.join(journalsDir(dataDir), `NEW${i}-${i}.jsonl`), line(MATCH_RULES.version));
    await serve(dataDir, [], { fresh: true });
    expect(readdirSync(path.join(journalsDir(dataDir), 'kept'))).toHaveLength(7);
    expect(readdirSync(journalsDir(dataDir)).filter((f) => f.startsWith('NEW'))).toEqual(['NEW4-4.jsonl', 'NEW5-5.jsonl', 'NEW6-6.jsonl', 'NEW7-7.jsonl', expect.stringMatching(/^NEWR-/)]);
  });
});
