import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { connect } from 'node:net';
import path from 'node:path';
import { build as bundle } from 'esbuild';
import { build } from 'vite';
import type { PlaytestSetup } from '../src/shared/playtest';

/** Builds and runs the separate server for `game:play` and `board:play`. */

/** Whether some program answers there, on either of the laptop's own addresses. */
export async function portInUse(port: number): Promise<boolean> {
  const answers = (host: string) =>
    new Promise<boolean>((resolve) => {
      const socket = connect({ host, port });
      const done = (is: boolean) => {
        socket.destroy();
        resolve(is);
      };
      socket.once('connect', () => done(true)).once('error', () => done(false)).setTimeout(1_000, () => done(false));
    });
  return (await Promise.all(['127.0.0.1', '::1'].map(answers))).some(Boolean);
}

/** Builds the screens and the server into `dir`/app, so nothing outside that folder changes. */
export async function buildApp(root: string, dir: string): Promise<void> {
  const app = path.join(dir, 'app');
  mkdirSync(app, { recursive: true });
  await build({ root, logLevel: 'warn', build: { outDir: path.join(app, 'public'), emptyOutDir: true } });
  await bundle({ absWorkingDir: root, entryPoints: ['src/server/playtest.ts'], bundle: true, platform: 'node', format: 'esm', packages: 'external', outfile: path.join(app, 'server.js'), logLevel: 'warning' });
}

export interface RunningApp {
  tv: string;
  join: string;
  /** Somebody had already joined, so an earlier match goes on. */
  resumed: boolean;
  /** Lets computer players into their own seats, and nobody else anywhere. */
  botKey: string;
}

/** Starts the built server and waits until it is up. This program ends with it, and it never outlives this program. */
export function runApp({ root, dir, setup, port, address = '', fresh, seed, onStop = () => {} }: { root: string; dir: string; setup: PlaytestSetup; port: number; address?: string; fresh: boolean; seed?: number; onStop?: () => void }): Promise<RunningApp> {
  const botKey = randomBytes(24).toString('base64url');
  const server = spawn(process.execPath, [path.join(dir, 'app', 'server.js')], {
    cwd: root,
    stdio: ['ignore', 'inherit', 'inherit', 'ipc'],
    env: { ...process.env, PLAYTEST: JSON.stringify(setup), PLAYTEST_BOT_KEY: botKey, PLAYTEST_DIR: dir, PLAYTEST_PORT: String(port), PLAYTEST_ADDRESS: address, FRESH: fresh ? '1' : '', GAME_SEED: seed === undefined ? '' : String(seed) },
  });
  let stopping = false;
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const)
    process.on(signal, () => {
      if (!stopping) onStop();
      stopping = true;
      server.kill();
    });
  server.on('exit', (code) => {
    if (!stopping && code === null) console.error('The game server stopped. Everything so far is saved: start it again with the same command.');
    process.exit(stopping ? 0 : (code ?? 1));
  });
  return new Promise((resolve) => server.once('message', (m) => resolve({ ...(m as Omit<RunningApp, 'botKey'>), botKey })));
}
