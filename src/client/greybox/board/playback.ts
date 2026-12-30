import { useEffect, useReducer, useRef } from 'react';
import { afterPull, initialBoard, START } from '../../../shared/board';
import { FORTUNE_RULES } from '../../../shared/fortune';
import type { BoardScene, MatchPublicPawn, MatchPublicState } from '../../../shared/match';
import { withEffect, withoutTrap } from '../../../shared/regions';
import { eventMs, eventSettled, SETTLE_MS, type TurnEvent } from '../../../shared/turnEvents';

/** What the board and the scores show. It trails behind the match while a move is being played back. */
export type Scene = BoardScene;

export function sceneOf(s: MatchPublicState): Scene {
  return {
    board: s.board ?? initialBoard(),
    pawns: s.teams.flatMap((t) => t.pawns).map((p) => p.space),
    star: s.star ? { site: s.star.site, price: s.star.price, next: s.star.next } : { site: START, price: 0, next: null },
    coins: s.teams.map((t) => t.coins),
    stars: s.teams.map((t) => t.stars),
    surge: s.surge,
    bounty: s.bounty,
  };
}

const add = (list: number[], team: number, n: number) => list.map((x, i) => (i === team ? x + n : x));

/** The scene once an event has finished. `pawn` is the one whose turn it is. */
export function applyEvent(scene: Scene, event: TurnEvent, pawn: number): Scene {
  const team = pawn >> 1;
  const paid = (coins: number): Scene => ({ ...scene, coins: add(scene.coins, team, coins) });
  switch (event.type) {
    case 'step':
    case 'back':
      return { ...scene, pawns: scene.pawns.map((at, id) => (id === pawn ? event.to : at)) };
    case 'warp':
      return { ...scene, pawns: scene.pawns.map((at, id) => event.moves.find((m) => m.pawn === id)?.to ?? at) };
    case 'lever':
      return event.pulled ? { ...scene, board: afterPull(scene.board, event.lever) } : scene;
    case 'preview':
      return { ...scene, star: { ...scene.star, next: event.site } };
    case 'signal':
      return { ...scene, star: { ...scene.star, site: event.site } };
    case 'land':
      return paid(event.coins);
    case 'buy':
      return paid(-event.price);
    case 'star':
      return event.result === 'bought' ? { ...paid(-event.price), stars: add(scene.stars, team, 1), star: { site: event.site, price: event.nextPrice, next: null }, surge: null } : scene;
    case 'coins':
    case 'betsSettled':
      return { ...scene, coins: event.changes.reduce((list, c) => add(list, c.team, c.coins), scene.coins) };
    case 'surge':
      return { ...scene, surge: { until: event.until }, star: { ...scene.star, price: event.price } };
    case 'region':
      return event.effect ? { ...scene, board: { ...scene.board, effects: withEffect(scene.board.effects, event.effect) } } : scene;
    case 'charge': {
      const coins = add(scene.coins, event.team, -event.coins);
      return { ...scene, coins: event.to === null ? coins : add(coins, event.to, event.coins), board: event.kind === 'trap' ? withoutTrap(scene.board) : scene.board };
    }
    case 'bounty':
      return { ...scene, bounty: { marked: event.marked, until: event.until } };
    case 'wager':
    case 'refund':
    case 'ticket':
      return { ...scene, coins: add(scene.coins, event.team, event.coins) };
    case 'starWager':
      return { ...scene, stars: add(scene.stars, event.team, event.stars) };
    case 'stars':
      return { ...scene, stars: event.changes.reduce((list, c) => add(list, c.team, c.stars), scene.stars) };
    default:
      return scene;
  }
}

/** The scene at this point of an event. What a regional Event changes appears once the screens have said which one it is. */
export const sceneDuring = (scene: Scene, event: TurnEvent | null, progress: number, pawn: number | null): Scene => (event?.type === 'region' && pawn !== null && eventSettled(event, progress) ? applyEvent(scene, event, pawn) : scene);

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
  const scene = (event.type === 'preview' ? events.slice(0, at + 1) : done).reduce((x, e) => applyEvent(x, e, pawn), turn.before);
  const progress = Math.min(1, Math.max(0, 1 - (until - clock) / eventMs(event)));
  return { scene, event, progress, busy: true, done, pending: events.slice(at), until };
}

/** The server's clock as this device has heard it. It can only be behind, by the time a message takes to arrive. */
export function useHeardClock(s: MatchPublicState): () => number {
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
  const clock = useHeardClock(s);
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
export const shownTotals = ({ scene }: Playback, team: number): { coins: number; stars: number } => ({ coins: scene.coins[team], stars: scene.stars[team] });

/** How many items this event takes out of a pawn's bag. Negative if it puts them in. */
function itemsLost(event: TurnEvent, pawn: number, mover: number): number {
  switch (event.type) {
    case 'refund':
      return Number((event.pawn ?? mover) === pawn);
    case 'land':
      return Number(event.item !== null && mover === pawn);
    case 'purge':
      return Number(event.pawns.includes(pawn));
    case 'bags':
      return -(event.changes.find((c) => c.pawn === pawn)?.items ?? 0);
    default:
      return 0;
  }
}

/** Items a pawn carries, as far as the board has shown them being used up, lost or swapped. */
export const shownItems = (s: MatchPublicState, { pending }: Playback, pawn: number): number =>
  s.teams[pawn >> 1].pawns[pawn & 1].items + pending.reduce((n, e) => n + itemsLost(e, pawn, s.turn!.pawn), 0) - Number(pawn === s.turn?.pawn && wonItem(pending));
/** A Lucky wheel that is still to stop on an item, which goes straight into a bag with room for it. */
const wonItem = (pending: TurnEvent[]): boolean => pending.some((e) => e.type === 'fortune' && e.luck === 'lucky' && e.spun === 'item' && !e.why) && pending.some((e) => e.type === 'gain');

/** What waits for a pawn, without anything a wheel, card or Event has still to show. */
export function shownPawn(s: MatchPublicState, { pending }: Playback, pawn: number): MatchPublicPawn {
  const p = s.teams[pawn >> 1].pawns[pawn & 1];
  const to = pending.reduce((n, e) => n + (e.type === 'steps' && e.pawn === pawn ? e.steps : e.type === 'boosted' && e.pawns.includes(pawn) ? e.steps : 0), 0);
  return {
    ...p,
    bonus: p.bonus - to,
    slowed: p.slowed && !pending.some((e) => e.type === 'slowed' && e.pawns.includes(pawn)),
    backwards: p.backwards && !pending.some((e) => e.type === 'backwards' && e.pawn === pawn),
  };
}
/** The same for a team's prices. When two changes cancel out, the one that waited shows until then. */
export function shownPrices(s: MatchPublicState, { pending }: Playback, team: number): number {
  const change = pending.find((e) => e.type === 'shopChange' && e.team === team);
  if (!change || change.type !== 'shopChange') return s.teams[team].shopChange;
  const wheel = pending.find((e) => e.type === 'fortune');
  return change.coins || wheel?.type !== 'fortune' ? 0 : wheel.luck === 'lucky' ? FORTUNE_RULES.shop : -FORTUNE_RULES.shop;
}
