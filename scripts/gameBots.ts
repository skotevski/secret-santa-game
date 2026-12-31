import { createHash } from 'node:crypto';
import { io, type Socket } from 'socket.io-client';
import { bestOffset, sampleOffset, type ClockSample } from '../src/client/clock';
import { seededRng } from '../src/engine/rng';
import type { Bot } from '../src/minigame-kit/contract';
import { computerPlayer } from '../src/minigame-kit/players';
import { GREYBOX_EV, type MatchPlayerCommand, type MatchPrivateState, type MatchPublicState, type MatchSnapshot } from '../src/shared/match';
import { MINIGAME_RULES, type MoveAnswer } from '../src/shared/minigame';
import { MoveSender } from '../src/shared/moves';
import { EV, type CommandResult } from '../src/shared/types';
import { towardsStar } from './steer';

/**
 * Computer players for `game:play`. Each is a program outside the match that connects like a phone: it gets ready, says that
 * it is there and hands in moves in the same way, and hears the same answers. All it gets on top is what the TV shows of the
 * game at that moment, as anyone in the room can see. It never gets the result early, another phone or anything of the host's.
 */

/** Kit: ten decisions a second. */
const THINK_MS = 100;
/** How long it takes to press something that isn't part of the game, so people can follow. */
const PRESS_MS = 900;

export interface BotOptions {
  url: string;
  /** Lets it into the seats of computer players, and nowhere else. */
  key: string;
  /** Counted from 1. */
  n: number;
  /** The same seed gives every seat the same random numbers again, in every round and attempt. */
  seed: string;
  bot: Bot<any, any>;
  /** For tests. */
  onMove?: (move: { n: number; t: number; data: unknown; tv: unknown }) => void;
}

/** This seat's own random numbers for one attempt. They have nothing to do with the ones that the game draws. */
export function botDraw(seed: string, n: number, round: number, attempt: number): () => number {
  const rng = seededRng(createHash('sha256').update(`bot/${seed}/${n}/${round}/${attempt}`).digest().readUInt32BE(0));
  return () => rng.int(0, 0xffffffff) / 0x100000000;
}

/** What it presses on the board, which is as little as possible. */
export function boardPress(s: MatchPublicState, me: MatchPrivateState, now: number): MatchPlayerCommand | null {
  const can = (action: MatchPlayerCommand['type']) => me.actions.includes(action);
  if (can('roll')) return { type: 'roll', turnId: s.turn!.turnId, extra: s.turn!.again };
  if (can('stopReel')) return { type: 'stopReel', reelId: me.choice!.id, at: now };
  if (can('answer')) {
    const { id, kind, options } = me.choice!;
    const wish = kind === 'transfer' ? 'decline' : towardsStar(s);
    return { type: 'answer', choiceId: id, option: options.includes(wish) ? wish : options[0] };
  }
  // It never ends its turn early, so there is time to see on the TV what happened.
  return null;
}

/** One computer player's connection. It is a phone like any other, apart from the key that lets it into its own seat. */
export interface SeatConnection {
  socket: Socket;
  /** The last message, or null while it has no seat, or none in this room. */
  readonly snap: MatchSnapshot | null;
  /** Connected, and it has heard from the server since. Until then what it knows may be out of date. */
  readonly fresh: boolean;
  serverNow: () => number;
  moves: MoveSender;
  stop: () => void;
}

export function connectSeat({ url, key, n, onForget }: Pick<BotOptions, 'url' | 'key' | 'n'> & { onForget: () => void }): SeatConnection {
  const socket = io(url, { auth: { role: 'player', bot: { key, n } }, transports: ['websocket'], forceNew: true, reconnectionDelayMax: 1_000 });
  let snap: MatchSnapshot | null = null;
  let heard = false;
  let offset = 0;
  const moves = new MoveSender((move, answer) => void (socket.connected && socket.emit(GREYBOX_EV.move, move, (given: MoveAnswer) => answer(given))));

  const syncClock = async () => {
    const samples: ClockSample[] = [];
    for (let i = 0; i < 5; i++) {
      const t0 = Date.now();
      const heard: { serverNow: number } | null = await socket.timeout(2_000).emitWithAck(EV.clockSync, { t0 }).catch(() => null);
      if (heard) samples.push(sampleOffset(t0, heard.serverNow, Date.now()));
    }
    if (samples.length) offset = bestOffset(samples);
  };
  socket.on('connect', () => void syncClock());
  socket.on('disconnect', (reason) => {
    heard = false;
    // The host opened a new room. It waits there for a seat again.
    if (reason === 'io server disconnect') setTimeout(() => socket.connect(), 500);
  });
  socket.on(GREYBOX_EV.probe, (_: unknown, ack: () => void) => ack());
  /** Whatever it did or still has to do belongs to a seat. A new room begins with round 1 again, and may even have the same code. */
  const forget = () => {
    snap = null;
    moves.update(null, null);
    onForget();
  };
  socket.on(EV.sessionEnded, forget);
  socket.on(EV.snapshot, (next: MatchSnapshot) => {
    // It has no seat, or one in another room. It may have been offline when the old room closed.
    if (next.kind !== 'player' || (snap && snap.public.roomCode !== next.public.roomCode)) forget();
    snap = next;
    heard = true;
    if (next.kind === 'player') moves.update(next.public.minigame, next.me.minigame);
    // The match has given it a seat, which a new connection takes.
    else if (next.public.playtest!.computers.length >= n) socket.disconnect().connect();
  });
  const alive = setInterval(() => {
    if (snap?.kind === 'player' && snap.public.minigame && socket.connected) socket.volatile.emit(GREYBOX_EV.alive);
  }, MINIGAME_RULES.aliveMs);
  return {
    socket,
    get snap() {
      return snap;
    },
    get fresh() {
      return heard && socket.connected;
    },
    serverNow: () => Date.now() + offset,
    moves,
    stop: () => {
      clearInterval(alive);
      socket.close();
    },
  };
}

/** Plays whichever minigame is live with that game's own strategy. `botFor` gives null for a game without one. */
export function minigameSeat({ serverNow, moves }: SeatConnection, { n, seed, botFor, onMove }: Pick<BotOptions, 'n' | 'seed' | 'onMove'> & { botFor: (game: string) => Bot<any, any> | null }) {
  let player: { of: string; play: ReturnType<typeof computerPlayer> } | null = null;
  let complained = false;
  const complain = (err: unknown) => {
    if (!complained) console.error(`Bot ${n} can't think: its strategy in bots.ts failed.`, err);
    complained = true;
  };
  return {
    forget: () => void (player = null),
    think: ({ public: s, me, tv }: Extract<MatchSnapshot, { kind: 'player' }>) => {
      const mg = s.minigame!;
      const of = `${mg.round}/${mg.attempt}`;
      const { round, attempt } = mg;
      moves.tick(performance.now());
      const phone = me.minigame;
      // Covered isn't the same as empty: a game may have nothing to show on one of them.
      if (mg.stage !== 'live' || !phone?.playing || phone.covered || !tv || tv.covered) return;
      const t = serverNow() - mg.zeroAt!;
      if (t < 0) return;
      // A new attempt or round begins with an empty memory. A pause keeps it.
      if (player?.of !== of) {
        const bot = botFor(mg.game.id);
        if (!bot) return complain(new Error(`there is no strategy for "${mg.game.id}"`));
        player = { of, play: computerPlayer(bot, me.playerId, botDraw(seed, n, round, attempt)) };
      }
      let data: unknown;
      try {
        data = player.play(t, phone.view, tv.view);
      } catch (err) {
        return complain(err);
      }
      if (data === null) return;
      onMove?.({ n, t, data, tv: tv.view });
      moves.send(data, t, performance.now());
    },
  };
}

export function startBot({ url, key, n, seed, bot, onMove }: BotOptions): { stop: () => void; socket: Socket } {
  let pressing: { what: string } | null = null;
  const seat = connectSeat({
    url,
    key,
    n,
    onForget: () => {
      game.forget();
      pressing = null;
    },
  });
  const game = minigameSeat(seat, { n, seed, botFor: () => bot, onMove });
  const { socket, serverNow } = seat;

  /** Presses once, after a moment, and again if it didn't get through and still makes sense. */
  const press = (what: string, command: () => MatchPlayerCommand | null, ms = PRESS_MS) => {
    if (pressing?.what === what) return;
    const mine = (pressing = { what });
    setTimeout(async () => {
      const wish = pressing === mine && socket.connected ? command() : null;
      const commandId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
      const result: CommandResult | null = wish && (await socket.timeout(8_000).emitWithAck(EV.command, { commandId, command: wish }).catch(() => null));
      if (!result?.ok && pressing === mine) pressing = null;
    }, ms);
  };

  const think = () => {
    const { snap } = seat;
    if (snap?.kind !== 'player' || !socket.connected) return;
    const { public: s, me } = snap;
    const mg = s.minigame;
    if (!mg) {
      const wish = s.playtest!.mode === 'match' && !s.paused && boardPress(s, me, serverNow());
      if (wish)
        press(`board/${JSON.stringify({ ...wish, at: 0 })}/${s.turn!.events.length}`, () => {
          const now = seat.snap;
          return now?.kind === 'player' ? boardPress(now.public, now.me, serverNow()) : null;
        });
      return;
    }
    const { round, attempt } = mg;
    if (me.actions.includes('minigameReady')) return press(`ready/${round}/${attempt}`, () => ({ type: 'minigameReady', round, attempt }), PRESS_MS + 150 * n);
    game.think(snap);
  };
  const timer = setInterval(think, THINK_MS);
  return {
    socket,
    stop: () => {
      clearInterval(timer);
      seat.stop();
    },
  };
}
