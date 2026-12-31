import { execFile, execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

/** The command itself: what it refuses, and what it puts into the files that phones can load. */

const repo = process.cwd();
let root: string;
const at = (file: string) => path.join(root, 'src/minigames/door-test', file);
beforeAll(() => {
  mkdirSync(path.join(repo, '.generated'), { recursive: true });
  root = mkdtempSync(path.join(repo, '.generated/test-play-'));
  for (const file of ['src', 'scripts', 'index.html', 'package.json', 'tsconfig.json', 'vite.config.ts', 'public'].filter((f) => existsSync(path.join(repo, f)))) cpSync(path.join(repo, file), path.join(root, file), { recursive: true, filter: (from) => !from.includes('src/minigames/') });
  symlinkSync(path.join(repo, 'node_modules'), path.join(root, 'node_modules'));
  execFileSync(process.execPath, ['--import', 'tsx', 'scripts/game-new.ts', 'door-test', 'Door Test'], { cwd: root });
  // It has something for the messages to be about.
  writeFileSync(at('game.ts'), readFileSync(at('game.ts'), 'utf8').replace('seconds: 20', 'players: [4, 9],\n  seconds: 20').replace("'onePerTeam'", "'team'"));
});
afterAll(() => rmSync(root, { recursive: true, force: true }));

const run = (...args: string[]) =>
  new Promise<{ code: number; out: string }>((resolve) => {
    execFile(process.execPath, ['--import', 'tsx', 'scripts/game-play.ts', ...args], { cwd: root }, (err, stdout, stderr) => resolve({ code: err ? Number(err.code) : 0, out: stdout + stderr }));
  });

describe('game:play', () => {
  it.concurrent.each<[string, string[], string]>([
    ['no game', [], 'Name one game to try'],
    ['two games', ['a', 'b'], 'Name one game to try'],
    ['an unknown game', ['nope'], 'There is no game in src/minigames/nope. There is: door-test.'],
    ['an unknown option', ['door-test', '--robots', '3'], '--robots'],
    ['two players', ['door-test', '--players', '2'], '--players must be a whole number from 3 to 10, not "2"'],
    ['eleven players', ['door-test', '--players', '11'], '--players must be a whole number from 3 to 10, not "11"'],
    ['only computer players', ['door-test', '--players', '4', '--bots', '4'], 'because 4 players include at least one person'],
    ['half a computer player', ['door-test', '--bots', '1.5'], '--bots must be a whole number'],
    ['a system port', ['door-test', '--port', '80'], '--port must be a whole number from 1024 to 65535'],
    ['a team of three among eight', ['door-test', '--players', '8', '--trio'], 'A team of three needs 7 or 9 players, not 8.'],
    ['a format it does not have', ['door-test', '--format', 'alliance'], 'Possible: individual, team.'],
    ['a format that needs other teams', ['door-test', '--players', '5', '--format', 'solo'], 'can\'t be played as "solo"'],
    ['too many people for the game', ['door-test', '--players', '10'], 'has no format for 10 people'],
  ])('refuses %s, and says why', async (_, args, message) => {
    const { code, out } = await run(...args);
    expect(out).toContain(message);
    expect(out).not.toMatch(/\n\s+at /);
    expect(code).toBe(1);
    expect(existsSync(path.join(root, '.data-minigame'))).toBe(false);
  });

  it('starts nothing on a port that another program uses', async () => {
    const other = createServer().listen(0, '127.0.0.1');
    await new Promise((resolve) => other.once('listening', resolve));
    const { port } = other.address() as { port: number };
    const { code, out } = await run('door-test', '--port', String(port));
    other.close();
    expect(out).toContain(`Port ${port} is already in use`);
    expect(code).toBe(1);
    expect(existsSync(path.join(root, '.data-minigame'))).toBe(false);
  });

  it('stops before it would hand a laptop file to phones', async () => {
    const good = readFileSync(at('Phone.tsx'), 'utf8');
    writeFileSync(at('Phone.tsx'), `import rules from './server';\nconsole.log(rules);\n${good}`);
    const { code, out } = await run('door-test', '--port', '39877');
    writeFileSync(at('Phone.tsx'), good);
    expect(code).toBe(1);
    expect(out).toContain('src/minigames/door-test/Phone.tsx');
    expect(out).toContain('server');
  }, 30_000);
});
