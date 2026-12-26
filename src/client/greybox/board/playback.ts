import { useEffect, useReducer, useRef } from 'react';
import { afterPull, initialBoard, START, type BoardState, type SpaceId } from '../../../shared/board';
import type { MatchPublicState } from '../../../shared/match';
import { eventMs, type TurnEvent } from '../../../shared/turnEvents';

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

interface Player {
  turnId: number | null;
  scene: Scene;
  /** Events of this turn that have finished. */
  played: number;
  /** When the current event began. */
  began: number;
}

export interface Playback {
  scene: Scene;
  /** The event on screen now, and how far through it is from 0 to 1. */
  event: TurnEvent | null;
  progress: number;
  /** Something is still moving, so nobody should be asked anything yet. */
  busy: boolean;
  /** Events of this turn that have finished. */
  done: TurnEvent[];
  /** Events still to come, including the one on screen. */
  pending: TurnEvent[];
}

/**
 * Plays the turn's events one after another. Display only: the match has already settled them. A fresh page, a
 * new turn and reduced motion go straight to how things are now.
 *
 * `frames` redraws on every frame. Without it, the caller only hears when each event begins.
 */
export function usePlayback(s: MatchPublicState, { reduced, frames }: { reduced: boolean; frames: boolean }): Playback {
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const player = useRef<Player | null>(null);
  const events = s.turn?.events ?? [];
  const turnId = s.turn?.turnId ?? null;
  const now = performance.now();

  let p = player.current;
  // A turn first heard of partway through isn't replayed, because its beginning is unknown.
  if (!p || p.turnId !== turnId || reduced || p.played > events.length)
    p = player.current = { turnId, scene: sceneOf(s), played: events.length, began: Infinity };
  if (p.began === Infinity) p.began = now;
  // Time that passed in the background is made up at once.
  while (p.played < events.length && now - p.began >= eventMs(events[p.played])) {
    p.began += eventMs(events[p.played]);
    p.scene = applyEvent(p.scene, events[p.played], s.turn!.pawn);
    p.played++;
  }
  const busy = p.played < events.length;
  if (!busy) {
    p.scene = sceneOf(s);
    p.began = Infinity;
  }
  const { played, began } = p;

  useEffect(() => {
    if (!busy) return;
    if (frames) {
      const id = requestAnimationFrame(redraw);
      return () => cancelAnimationFrame(id);
    }
    const id = setTimeout(redraw, Math.max(0, began + eventMs(events[played]) - performance.now()));
    return () => clearTimeout(id);
  });

  const event = busy ? events[played] : null;
  return {
    scene: p.scene,
    event,
    progress: event ? Math.min(1, (now - began) / eventMs(event)) : 0,
    busy,
    done: events.slice(0, played),
    pending: events.slice(played),
  };
}
