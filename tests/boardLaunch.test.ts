import { execFile, spawn } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MATCH_RULES } from '../src/shared/match';
import type { PlaytestSetup } from '../src/shared/playtest';
import { boardSetup } from './boardTable';

/** The command itself: what it refuses before it builds or opens anything, and that it leaves saved matches alone. */

const repo = process.cwd();
let root: string;
beforeAll(() => {
  mkdirSync(path.join(repo, '.generated'), { recursive: true });
  root = mkdtempSync(path.join(repo, '.generated/test-board-'));
  for (const file of ['src', 'scripts', 'index.html', 'package.json', 'tsconfig.json', 'vite.config.ts', 'public'].filter((f) => existsSync(path.join(repo, f)))) cpSync(path.join(repo, file), path.join(root, file), { recursive: true });
  symlinkSync(path.join(repo, 'node_modules'), path.join(root, 'node_modules'));
});
afterAll(() => rmSync(root, { recursive: true, force: true }));

/** What it says and how it ends. One that starts after all is stopped again, so that a failed test leaves nothing running. */
const run = (...args: string[]) =>
  new Promise<{ code: number; out: string }>((resolve) => {
    execFile(process.execPath, ['--import', 'tsx', 'scripts/board-play.ts', ...args], { cwd: root, timeout: 20_000, killSignal: 'SIGINT' }, (err, stdout, stderr) => resolve({ code: err ? Number(err.code) : 0, out: stdout + stderr }));
  });

/** Starts it for real and waits for the link to the TV. Returns the key in it, and how to stop. */
async function launch(script: string, args: string[], hostKey: string) {
  const app = spawn(process.execPath, ['--import', 'tsx', script, ...args], { cwd: root, env: { ...process.env, HOST_KEY: hostKey } });
  let out = '';
  const over = new Promise<void>((resolve) => app.once('exit', () => resolve()));
  const stop = () => (app.kill('SIGINT'), over);
  const key = await new Promise<string>((resolve, reject) => {
    for (const stream of [app.stdout, app.stderr]) stream.on('data', (text) => {
      const found = /\/tv\?key=(\S+)/.exec((out += text));
      if (found) resolve(found[1]);
    });
    void over.then(() => reject(new Error(out)));
  });
  return { key, stop };
}
const filesOf = (dir: string) => readdirSync(dir, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => [f.name, readFileSync(path.join(f.parentPath, f.name), 'utf8')]);

/** A save as the server leaves it, with everything in the folder afterwards. */
function saved(port: number, { playtest = boardSetup(), matchVersion = MATCH_RULES.version, seed = 5 }: { playtest?: PlaytestSetup; matchVersion?: string; seed?: number } = {}) {
  const dir = path.join(root, '.data-board', String(port));
  mkdirSync(path.join(dir, 'journals'), { recursive: true });
  writeFileSync(path.join(dir, 'current.json'), JSON.stringify({ file: 'ROOM-1.jsonl' }));
  writeFileSync(path.join(dir, 'journals/ROOM-1.jsonl'), `${JSON.stringify({ kind: 'header', format: 1, roomCode: 'ROOM', seed, matchVersion, playtest, minigames: { code: 'x', games: [], excluded: [] } })}\n`);
  return () => filesOf(dir);
}

describe('board:play', { timeout: 30_000 }, () => {
  it.concurrent.each<[string, string[], string]>([
    ['two players', ['--players', '2'], '--players must be a whole number from 3 to 10, not "2"'],
    ['eleven players', ['--players', '11'], '--players must be a whole number from 3 to 10, not "11"'],
    ['only computer players', ['--players', '4', '--bots', '4'], '--bots must be a whole number from 0 to 3, because 4 players include at least one person'],
    ['no rounds', ['--rounds', '0'], '--rounds must be a whole number from 1 to 100'],
    ['too many rounds', ['--rounds', '101'], '--rounds must be a whole number from 1 to 100'],
    ['a trio that doesn’t fit', ['--players', '8', '--trio'], 'A team of three needs 7 or 9 players, not 8.'],
    ['an unknown speed', ['--speed', 'turbo'], '--speed must be realistic, fast, instant, not "turbo"'],
    ['an unknown game', ['--game', 'nope'], 'There is no game in src/minigames/nope.'],
    ['an unknown option', ['--robots', '3'], '--robots'],
    ['a port that isn’t one', ['--port', '80'], '--port must be a whole number from 1024 to 65535'],
    ['a seed that isn’t one', ['--seed', 'x'], '--seed must be a whole number'],
  ])('refuses %s', async (_, args, message) => {
    const { code, out } = await run(...args);
    expect(out).toContain(message);
    expect(code).toBe(1);
    expect(out).not.toContain('Building');
  });

  it('explains itself', async () => {
    const { code, out } = await run('--help');
    expect(code).toBe(0);
    for (const word of ['--players', '--bots', '--trio', '--rounds', '--speed', '--game', '--fresh', '--seed', '--port']) expect(out).toContain(word);
  });

  it('leaves a program alone that uses the port already', async () => {
    const other = createServer().listen(0, '127.0.0.1');
    await new Promise((r) => other.once('listening', r));
    const { port } = other.address() as { port: number };
    const { code, out } = await run('--port', String(port));
    other.close();
    expect(out).toContain(`Port ${port} is already in use, so nothing was started`);
    expect(code).toBe(1);
  });

  it.concurrent.each<[string, number, Parameters<typeof saved>[1], string[], string]>([
    ['other settings', 5101, { playtest: boardSetup({ rounds: 40 }) }, [], '--players 8 --bots 7 --rounds 40'],
    ['a trio and a game', 5102, { playtest: boardSetup({ players: 7, bots: 6, trio: true, game: 'parcel-recall' }) }, [], '--players 7 --bots 6 --trio --rounds 10 --game parcel-recall'],
    ['another seed', 5103, { seed: 5 }, ['--seed', '6'], 'has the seed 5, not 6'],
    ['another version', 5104, { matchVersion: 'greybox-1' }, [], 'from another version of the game'],
  ])('doesn’t touch a match that was saved with %s', async (_, port, save, args, message) => {
    const files = saved(port, save);
    const before = files();
    const { code, out } = await run('--port', String(port), ...args);
    expect(out).toContain(message);
    expect(out).toContain('--fresh');
    expect(code).toBe(1);
    expect(files()).toEqual(before);
  });

  const header = (more: object = {}) => JSON.stringify({ kind: 'header', format: 1, roomCode: 'ROOM', seed: 5, matchVersion: MATCH_RULES.version, playtest: boardSetup(), minigames: { code: 'x', games: [], excluded: [] }, ...more });
  it.concurrent.each<[string, number, string, string | null, string]>([
    ['the pointer is cut off', 5111, '{"file":', header(), 'doesn’t say which match'],
    ['the pointer is empty', 5112, '', header(), 'doesn’t say which match'],
    ['the pointer names nothing', 5113, '{}', header(), 'doesn’t say which match'],
    ['the pointer is no object', 5114, 'null', header(), 'doesn’t say which match'],
    ['its match is missing', 5115, '{"file":"ROOM-1.jsonl"}', null, 'is missing'],
    ['the match is empty', 5116, '{"file":"ROOM-1.jsonl"}', '', 'has no header'],
    ['the first line is cut off', 5117, '{"file":"ROOM-1.jsonl"}', '{"kind":"hea', 'has no header'],
    ['the first line is something else', 5118, '{"file":"ROOM-1.jsonl"}', '{"kind":"tick","now":1}\n', 'has no header'],
    ['the first line is not one of a board test', 5119, '{"file":"ROOM-1.jsonl"}', header({ playtest: undefined }), 'not one of a board test'],
    ['a line in the middle is damaged', 5120, '{"file":"ROOM-1.jsonl"}', `${header()}\n{"kind":"ti\n{"kind":"tick","now":2}\n`, 'at line 2'],
  ])('stops and changes nothing if %s', async (_, port, pointer, journal, message) => {
    const dir = path.join(root, '.data-board', String(port));
    mkdirSync(path.join(dir, 'journals'), { recursive: true });
    writeFileSync(path.join(dir, 'current.json'), pointer);
    writeFileSync(path.join(dir, 'journals/OTHR-1.jsonl'), header({ roomCode: 'OTHR' }));
    if (journal !== null) writeFileSync(path.join(dir, 'journals/ROOM-1.jsonl'), journal);
    const before = filesOf(dir);
    const { code, out } = await run('--port', String(port));
    expect(out).toContain(message.replace('’', "'"));
    for (const word of ['its files were left as they are', '--fresh', `--port ${port + 1}`, `.data-board/${port}/journals`]) expect(out).toContain(word);
    expect(out).not.toContain('Building');
    expect(code).toBe(1);
    expect(filesOf(dir)).toEqual(before);
  });

  it('has a key of its own on every port, also if one is set for the ordinary server, and keeps it', async () => {
    const board = (port: number, ...more: string[]) => launch('scripts/board-play.ts', ['--players', '3', '--bots', '2', '--port', String(port), ...more], 'the-ordinary-key');
    // The second has a pointer that can't be read, and is told to start over.
    mkdirSync(path.join(root, '.data-board/5132'), { recursive: true });
    writeFileSync(path.join(root, '.data-board/5132/current.json'), '{"file":');
    const [one, two, game] = await Promise.all([board(5131), board(5132, '--fresh'), launch('scripts/game-play.ts', ['parcel-recall', '--port', '5133'], 'the-ordinary-key')]);
    await Promise.all([one, two, game].map((x) => x.stop()));
    expect(new Set([one.key, two.key, 'the-ordinary-key']).size).toBe(3);
    // `game:play` takes the key that was set, as it always has.
    expect(game.key).toBe('the-ordinary-key');
    const again = await board(5131);
    await again.stop();
    expect(again.key).toBe(one.key);
  }, 90_000);
});
