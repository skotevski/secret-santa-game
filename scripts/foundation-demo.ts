/**
 * Stage 1 demonstration: npm run demo:foundation
 *
 * Runs the real server as a separate process with four connected players, plays one team turn, force-kills
 * the server while a star purchase is waiting for an answer, restarts it and finishes the turn. Every
 * claim it prints is checked first, so the command fails if any of them stops being true.
 */
import assert from 'node:assert/strict';
import { fork, type ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { io, type Socket } from 'socket.io-client';
import { startGameServer } from '../src/server/app';
import type { MatchDecision, MatchPrivateState, MatchPublicState } from '../src/shared/match';
import { EV, type CommandResult, type JoinResult } from '../src/shared/types';
import { setUpMatch } from './setup-match';
import { towardsStar } from './steer';

const HOST_KEY = 'demo-host';
const ROOM = 'DEMO';

async function serve(dataDir: string) {
  const srv = await startGameServer({ port: 0, lanAddress: '127.0.0.1', hostKey: HOST_KEY, roomCode: ROOM, seed: 1, dataDir, greybox: true });
  process.send!(srv.port);
}

interface Client {
  send(command: object, commandId?: string): Promise<CommandResult>;
  join(name: string): Promise<JoinResult>;
  view(): Promise<{ public: MatchPublicState; me: MatchPrivateState }>;
}

let sockets: Socket[] = [];
let child: ChildProcess;
let port = 0;

async function boot(dataDir: string) {
  child = fork(fileURLToPath(import.meta.url), ['serve', dataDir], { stdio: ['ignore', 'ignore', 'inherit', 'ipc'] });
  port = await new Promise<number>((resolve, reject) => {
    child.once('message', (p) => resolve(p as number));
    child.once('exit', (code) => reject(new Error(`server exited early (${code})`)));
  });
}

async function kill() {
  const gone = new Promise((resolve) => child.once('exit', resolve));
  child.kill('SIGKILL');
  await gone;
  sockets.forEach((s) => s.close());
  sockets = [];
}

async function connect(auth: object): Promise<Client> {
  const socket = io(`http://127.0.0.1:${port}`, { auth, transports: ['websocket'], reconnection: false, forceNew: true });
  sockets.push(socket);
  await new Promise<void>((resolve, reject) => {
    socket.once(EV.snapshot, () => resolve());
    socket.once('connect_error', reject);
  });
  return {
    send: (command, commandId = Math.random().toString(36)) => socket.timeout(3000).emitWithAck(EV.command, { commandId, command }),
    join: (name) => socket.timeout(3000).emitWithAck(EV.join, { name }),
    view: () =>
      new Promise((resolve) => {
        socket.once(EV.snapshot, resolve);
        socket.emit(EV.sync);
      }),
  };
}

async function demo(dataDir: string) {
  const say = (line = '') => console.log(line);
  const host = { role: 'host', hostKey: HOST_KEY };
  const seat = (token?: string) => ({ role: 'player', room: ROOM, token });

  await boot(dataDir);
  let tv = await connect(host);
  const tokens = new Map<string, string>();
  let phones = new Map<string, Client>();
  for (const name of ['Ana', 'Ben', 'Cy', 'Dee']) {
    const phone = await connect(seat());
    const joined = await phone.join(name);
    assert(joined.ok);
    phones.set(joined.playerId, phone);
    tokens.set(joined.playerId, joined.token);
  }
  await setUpMatch(tv, phones, { length: 'test' });

  // Play to the first turn that reaches the star. Nobody can act until the TV has shown each move.
  say('Playing at the speed of the TV until a pawn reaches the star. This takes about half a minute.');
  const shown = async () => {
    while ((await tv.view()).public.turn?.readyAt) await new Promise((resolve) => setTimeout(resolve, 50));
  };
  for (;;) {
    await shown();
    const { phase, round, turn, choice } = (await tv.view()).public;
    if (choice?.kind === 'star') break;
    // Nobody has to bet or bid. The match goes on by itself when time is up.
    if (phase === 'betting' || phase === 'auction') await new Promise((resolve) => setTimeout(resolve, 100));
    else if (phase === 'scheduledGame') await tv.send({ type: 'finishRound', round });
    else {
      const phone = phones.get(choice?.playerId ?? turn!.activePlayerId)!;
      const { me } = await phone.view();
      // A reel of Chance takes a press at the right moment instead of an answer.
      if (me.choice?.kind === 'reel') await phone.send({ type: 'stopReel', reelId: me.choice.id, at: (await tv.view()).public.serverNow });
      else if (me.choice) await phone.send({ type: 'answer', choiceId: me.choice.id, option: towardsStar((await tv.view()).public) });
      else await phone.send({ type: me.actions[0], turnId: turn!.turnId, extra: turn!.again });
    }
  }

  let s = (await tv.view()).public;
  const { team, pawn, activePlayerId, roll, turnId } = s.turn!;
  const nameOf = (id: string) => s.players.find((p) => p.id === id)!.name;
  const label = s.teams[team].name;
  const { coins, stars } = s.teams[team];
  const { price } = s.choice as Extract<MatchDecision, { kind: 'star' }>;
  const mate = s.teams[team].controllers.find((id) => id !== activePlayerId)!;
  const show = () => `${label} has ${s.teams[team].coins} coins and ${s.teams[team].stars} star(s)`;

  say(`Round ${s.round}, turn ${turnId}. ${label} moves pawn ${pawn % 2 ? 'B' : 'A'}, controlled by ${nameOf(activePlayerId)}.`);
  say(`${nameOf(activePlayerId)} rolled ${roll} and reached the star. Buy it for ${price}, or pass? ${show()}.`);
  const { choice } = (await phones.get(activePlayerId)!.view()).me;
  const buy = { type: 'answer', choiceId: choice!.id, option: 'buy' };
  assert.deepEqual(await phones.get(mate)!.send(buy), { ok: false, error: 'not_your_choice' });
  say(`${nameOf(mate)} tries to answer on their own phone. Refused.`);

  await kill();
  say('\nThe server is force-killed while the question is open, then restarted.\n');
  await boot(dataDir);
  tv = await connect(host);
  phones = new Map();
  for (const [id, token] of tokens) phones.set(id, await connect(seat(token)));

  s = (await tv.view()).public;
  assert.equal(s.pauseReason, 'recovered');
  assert.deepEqual([s.teams[team].coins, s.teams[team].stars], [coins, stars]);
  const phone = phones.get(activePlayerId)!;
  assert.deepEqual((await phone.view()).me.choice, choice);
  say(`Everyone reconnects. The match is paused, with the same question waiting for ${nameOf(activePlayerId)}. ${show()}.`);
  assert.deepEqual(await phone.send(buy, 'buy'), { ok: false, error: 'paused' });
  assert((await tv.send({ type: 'resume' })).ok);
  say('The host confirms and play resumes.');

  assert.deepEqual(await phone.send(buy, 'buy'), { ok: true });
  s = (await tv.view()).public;
  const after = show();
  say(`${nameOf(activePlayerId)} buys. ${after}.`);
  assert.equal(s.teams[team].stars, stars + 1);
  assert.deepEqual(await phone.send(buy, 'buy'), { ok: true, duplicate: true });
  assert.deepEqual(await phone.send(buy), { ok: false, error: 'stale' });
  s = (await tv.view()).public;
  assert.equal(show(), after);
  say(`The purchase is sent twice more. Nothing changes: ${after}.`);

  // The walk may go on to a fork, a lever, the next star or any other decision. Take the road, and pass on the rest.
  await shown();
  for (let { phase, choice } = (await tv.view()).public; phase !== 'handoff'; { phase, choice } = (await tv.view()).public) {
    const by = choice && phones.get(choice.playerId)!;
    const mine = by && (await by.view()).me.choice;
    if (!mine) await new Promise((resolve) => setTimeout(resolve, 100));
    else if (mine.kind === 'reel') await by.send({ type: 'stopReel', reelId: mine.id, at: (await tv.view()).public.serverNow });
    else await by.send({ type: 'answer', choiceId: mine.id, option: mine.options.at(-1) });
    await shown();
  }
  assert.deepEqual(await phone.send({ type: 'endTurn', turnId }, 'end'), { ok: true });
  assert.deepEqual(await phone.send({ type: 'endTurn', turnId }, 'end'), { ok: true, duplicate: true });
  s = (await tv.view()).public;
  assert(s.phase === 'scheduledGame' || s.turn!.turnId === turnId + 1);
  say(`${nameOf(activePlayerId)} ends the turn, also sent twice. Play moves on exactly once.`);
  say('\nAll checks passed.');
}

if (process.argv[2] === 'serve') {
  await serve(process.argv[3]);
} else {
  const dataDir = mkdtempSync(path.join(os.tmpdir(), 'foundation-demo-'));
  try {
    await demo(dataDir);
  } finally {
    child!?.kill('SIGKILL');
    sockets.forEach((s) => s.close());
    rmSync(dataDir, { recursive: true, force: true });
  }
}
