import express from 'express';
import http from 'node:http';
import https from 'node:https';
import { mkdtempSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Server } from 'socket.io';
import type { MatchGame } from '../engine/minigames';
import type { Rules } from '../shared/config';
import { RoomManager, type PlaytestOptions } from './room';

export interface GameServerOptions {
  port: number;
  /** Address phones use to reach the laptop, e.g. 192.168.1.20. */
  lanAddress: string;
  hostKey: string;
  roomCode?: string;
  seed?: number;
  /** Directory with the built client, or omitted to skip static serving. */
  staticDir?: string;
  /** Use Vite dev middleware instead of a built client. */
  dev?: boolean;
  /** Expose POST /__test/reset for automated tests. */
  enableTestApi?: boolean;
  /** Playtest mode: relaxed lobby rules and host test helpers. */
  debug?: boolean;
  /**
   * Where the room's journal (and saved host key, if any) lives, so it survives a restart.
   * Defaults to a throwaway per-instance temp directory — callers that want real persistence
   * across restarts (i.e. `index.ts`) should always pass a stable path.
   */
  dataDir?: string;
  /** Ignore any saved journal for this data dir and start clean. */
  fresh?: boolean;
  /** Rule overrides for every room this server creates (tests), unless a test reset passes its own. */
  rules?: Partial<Rules>;
  /** Run the greybox match instead of the original game, with its own TV (`/tv`) and phone (`/play`) screens. */
  greybox?: boolean;
  /** Greybox only: open every match as this test scenario. */
  scenario?: string;
  /** Greybox only: open every match to try one minigame. Only `playtest.ts` sets this. */
  playtest?: PlaytestOptions;
  /** Greybox only: every minigame there is. A room uses the ready ones. Without any, all round games are made up. */
  minigames?: readonly MatchGame[];
  /** Greybox only: ids of ready minigames that new rooms leave out. */
  excludeMinigames?: readonly string[];
  /** Which code this is, for the first line of a save. */
  codeVersion?: string;
  /** Serve over https with this certificate. */
  tls?: { key: Buffer; cert: Buffer };
}

export async function startGameServer(opts: GameServerOptions) {
  const app = express();
  const server = opts.tls ? https.createServer(opts.tls, app) : http.createServer(app);
  // First of all, and before any save is opened: a second start on a port that is taken must not touch the room of the first.
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(opts.port, '0.0.0.0', () => {
      server.off('error', reject);
      resolve();
    });
  });
  const io = new Server({
    // Notice dead phone connections within ~10s instead of the default ~45s.
    pingInterval: 5000,
    pingTimeout: 5000,
  });
  const dataDir = opts.dataDir ?? mkdtempSync(path.join(os.tmpdir(), 'team-board-game-'));
  const rooms = new RoomManager(io, {
    hostKey: opts.hostKey,
    joinBaseUrl: `${opts.tls ? 'https' : 'http'}://${opts.lanAddress}:${opts.port}`,
    roomCode: opts.roomCode,
    seed: opts.seed,
    debug: opts.debug,
    dataDir,
    fresh: opts.fresh,
    rules: opts.rules,
    greybox: opts.greybox,
    scenario: opts.scenario,
    playtest: opts.playtest,
    minigames: opts.minigames,
    excludeMinigames: opts.excludeMinigames,
    codeVersion: opts.codeVersion,
  });
  await rooms.start();

  app.use(express.json());
  if (opts.enableTestApi) {
    app.post('/__test/reset', async (req, res) => {
      const { roomCode, seed, script, settings, rules } = req.body ?? {};
      const code = await rooms.newRoom({ roomCode, seed, script, settings, rules });
      res.json({ roomCode: code });
    });
  }

  // Each game has its own screens. An old bookmark or tab for the other one still ends up in the right place.
  app.get(/^\/(host|join|tv|play)(\/.*)?$/, (req, res, next) => {
    const [, page] = req.path.split('/');
    const moves: Record<string, string> = opts.greybox ? { host: 'tv', join: 'play' } : { tv: 'host', play: 'join' };
    const moved = moves[page];
    if (!moved) return next();
    res.redirect(req.url.replace(page, moved));
  });

  if (opts.dev) {
    const { createServer } = await import('vite');
    const vite = await createServer({ server: { middlewareMode: true, hmr: { server } }, appType: 'spa' });
    app.use(vite.middlewares);
  } else if (opts.staticDir) {
    const dir = opts.staticDir;
    app.use(express.static(dir));
    // `root` matters beyond security here: without it, express's `send` treats every segment of
    // the absolute path as part of the URL it's serving, so a checkout under a dotfile directory
    // (e.g. a `.claude/worktrees/...` sandbox) gets rejected as a "dotfile" and 404s.
    app.get(/^\/(host|join|tv|play)(\/.*)?$/, (_req, res) => res.sendFile('index.html', { root: dir }));
    app.get('/', (_req, res) => res.sendFile('index.html', { root: dir }));
  }

  // Nobody can connect before the room and its pages are there.
  io.attach(server);
  const port = (server.address() as { port: number }).port;
  return {
    port,
    rooms,
    io,
    close: () =>
      new Promise<void>((resolve) => {
        rooms.close();
        io.close();
        server.close(() => resolve());
      }),
  };
}

/** For the end of `startGameServer(...)`: says so in plain words if another program uses the port, and leaves that one alone. */
export const portTaken = (port: number) => (err: unknown): never => {
  if ((err as { code?: string }).code !== 'EADDRINUSE') throw err;
  console.error(`Port ${port} is already in use, so nothing was started. Stop the other program, or choose another port with  --port ${port + 1}`);
  process.exit(1);
};
