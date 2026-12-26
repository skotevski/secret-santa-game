import { useEffect, useReducer, useRef } from 'react';
import { afterPull, initialBoard, START, type BoardState, type SpaceId } from '../../../shared/board';
import type { MatchPublicState } from '../../../shared/match';
import { eventMs, SETTLE_MS, type TurnEvent } from '../../../shared/turnEvents';

/** What the board shows. It trails behind the match while a move is being played back. */
export interface Scene {
  board: BoardState;
  /** By pawn id. */
  pawns: SpaceId[];
  star: { site: SpaceId; price: number; next: SpaceId | null };
}

export function sceneOf(s: MatchPublicState): Scene {
  return {
    board: s.board ?? initialBoard(),
    pawns: s.teams.flatMap((t) => t.pawns).map((p) => p.space),
    star: s.star ?? { site: START, price: 0, next: null },
  };
}

/** The scene once an event has finished. */
export function applyEvent(scene: Scene, event: TurnEvent, pawn: number): Scene {
  switch (event.type) {
    case 'step':
      return { ...scene, pawns: scene.pawns.map((at, id) => (id === pawn ? event.to : at)) };
    case 'lever':
      return event.pulled ? { ...scene, board: afterPull(scene.board, event.lever) } : scene;
    case 'preview':
      return { ...scene, star: { ...scene.star, next: event.site } };
    case 'star':
      return event.result === 'bought' ? { ...scene, star: { site: event.site, price: event.nextPrice, next: null } } : scene;
    default:
      return scene;
  }
}

/** The scene when the turn began, worked back from how things are now. */
export function sceneBefore(s: MatchPublicState): Scene {
  const { events, from, pawn } = s.turn!;
  const now = sceneOf(s);
  const pulls = events.flatMap((e) => (e.type === 'lever' && e.pulled ? [e.lever] : []));
  const sale = events.findIndex((e) => e.type === 'star' && e.result === 'bought');
  const sold = events[sale];
  const preview = events.findIndex((e) => e.type === 'preview');
  let { star } = now;
  if (sold?.type === 'star' && sold.result === 'bought') {
    // A star is always bought where the pawn stands, and its successor is always showing by then.
    const site = events.slice(0, sale).reduce((at, e) => (e.type === 'step' ? e.to : at), from);
    star = { site, price: sold.price, next: preview >= 0 && preview < sale ? null : sold.site };
  } else if (preview >= 0) star = { ...star, next: null };
  return {
    board: {
      quarter: (now.board.quarter + 4 - (pulls.filter((l) => l === 'platform').length % 4)) % 4,
      bridgeReversed: now.board.bridgeReversed !== (pulls.filter((l) => l === 'bridge').length % 2 === 1),
      locked: now.board.locked.filter((l) => !pulls.includes(l)),
    },
    pawns: now.pawns.map((at, id) => (id === pawn ? from : at)),
    star,
  };
}

export interface Playback {
  scene: Scene;
  /** The event on screen now, and how far through it is from 0 to 1. */
  event: TurnEvent | null;
  progress: number;
  /** The move is still being shown, so nobody can be asked anything yet. */
  busy: boolean;
  /** Events of this turn that have finished. */
  done: TurnEvent[];
  /** Events still to come, including the one on screen. */
  pending: TurnEvent[];
  /** When `event` gives way to the next one, on the server's clock. */
  until: number;
}

/**
 * What to show at `clock`, on the server's clock. The timeline belongs to the match and ends at `readyAt`, so
 * every screen is at the same point of it, including one that was just opened.
 */
export function playbackAt(s: MatchPublicState, clock: number): Playback {
  const { turn } = s;
  if (!turn || turn.readyAt === null) return { scene: sceneOf(s), event: null, progress: 0, busy: false, done: turn?.events ?? [], pending: [], until: Infinity };
  const { events, seen, pawn } = turn;
  let at = events.length - 1;
  let until = turn.readyAt - SETTLE_MS;
  for (; at > seen && clock < until - eventMs(events[at]); at--) until -= eventMs(events[at]);
  const event = events[at];
  const done = events.slice(0, at);
  // The next star stays up for as long as everyone is told to look at it.
  const scene = (event.type === 'preview' ? events.slice(0, at + 1) : done).reduce((x, e) => applyEvent(x, e, pawn), sceneBefore(s));
  const progress = Math.min(1, Math.max(0, 1 - (until - clock) / eventMs(event)));
  return { scene, event, progress, busy: true, done, pending: events.slice(at), until };
}

/** The server's clock as this device knows it. It can only be behind, by the time a message takes to arrive. */
function useServerClock(s: MatchPublicState): () => number {
  const offset = useRef<number | null>(null);
  const heard = useRef<MatchPublicState | null>(null);
  if (heard.current !== s) {
    heard.current = s;
    const late = performance.now() - s.serverNow;
    // The quickest message is the best guide. A much later one means a clock was changed or the device slept.
    if (offset.current === null || late < offset.current || late > offset.current + 500) offset.current = late;
  }
  return () => performance.now() - offset.current!;
}

/**
 * Plays the turn's events one after another. Display only: the match has already settled them. Reduced motion
 * shows the same events for the same time, each as a still picture.
 *
 * `frames` redraws on every frame. Without it, the caller only hears when each event begins.
 */
export function usePlayback(s: MatchPublicState, { reduced = false, frames }: { reduced?: boolean; frames: boolean }): Playback {
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const clock = useServerClock(s);
  const now = s.pausedAt ?? clock();
  const play = playbackAt(s, now);
  const { busy, until, pending } = play;
  const running = busy && s.pausedAt === null;
  const smooth = frames && !reduced;

  useEffect(() => {
    if (!running) return;
    if (smooth) {
      const id = requestAnimationFrame(redraw);
      return () => cancelAnimationFrame(id);
    }
    // The last event stays up until the match says it is ready.
    if (pending.length < 2) return;
    const id = setTimeout(redraw, Math.max(0, until - now) + 1);
    return () => clearTimeout(id);
  });

  return reduced && busy ? { ...play, progress: 1 } : play;
}

/** A team's coins and stars as far as the board has shown why they changed. */
export function shownTotals(s: MatchPublicState, { pending }: Playback, team: number): { coins: number; stars: number } {
  let { coins, stars } = s.teams[team];
  if (s.turn?.team !== team) return { coins, stars };
  for (const e of pending) {
    if (e.type === 'land') coins -= e.coins;
    if (e.type === 'star' && e.result === 'bought') {
      coins += e.price;
      stars--;
    }
  }
  return { coins, stars };
}
