import express from 'express';
import http from 'node:http';
import path from 'node:path';
import { Server } from 'socket.io';
import { RoomManager } from './room';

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
}

export async function startGameServer(opts: GameServerOptions) {
  const app = express();
  const server = http.createServer(app);
  const io = new Server(server, {
    // Notice dead phone connections within ~10s instead of the default ~45s.
    pingInterval: 5000,
    pingTimeout: 5000,
  });
  const rooms = new RoomManager(io, {
    hostKey: opts.hostKey,
    joinBaseUrl: `http://${opts.lanAddress}:${opts.port}`,
    roomCode: opts.roomCode,
    seed: opts.seed,
    debug: opts.debug,
  });
  await rooms.newRoom();

  app.use(express.json());
  if (opts.enableTestApi) {
    app.post('/__test/reset', async (req, res) => {
      const { roomCode, seed, script, settings } = req.body ?? {};
      const code = await rooms.newRoom({ roomCode, seed, script, settings });
      res.json({ roomCode: code });
    });
  }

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
    app.get(/^\/(host|join)(\/.*)?$/, (_req, res) => res.sendFile('index.html', { root: dir }));
    app.get('/', (_req, res) => res.sendFile('index.html', { root: dir }));
  }

  await new Promise<void>((resolve) => server.listen(opts.port, '0.0.0.0', resolve));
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
