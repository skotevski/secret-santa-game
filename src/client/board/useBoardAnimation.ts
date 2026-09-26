import { useEffect, useReducer, useRef, useState } from 'react';
import type { Phase, PublicState } from '../../shared/types';
import { hopPath } from './path';

/** Time per space when a piece hops along the trail. */
export const HOP_MS = 320;
const DICE_SPIN_MS = 750;
const DICE_REVEAL_MS = 350;
const DICE_LINGER_MS = 1100;

export interface DiceShow {
  key: number;
  playerId: string;
  value: number;
  spinning: boolean;
}

export function useReducedMotion(): boolean {
  const query = '(prefers-reduced-motion: reduce)';
  const [reduced, setReduced] = useState(() => typeof matchMedia === 'function' && matchMedia(query).matches);
  useEffect(() => {
    if (typeof matchMedia !== 'function') return;
    const mq = matchMedia(query);
    const on = () => setReduced(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return reduced;
}

/**
 * Display-only animation on top of authoritative snapshots.
 * The server moves a piece and starts the next turn in one step, so the roll is detected here from the
 * previous active player's position change: show a spinning dice block, reveal the number, then hop space by space.
 * Anything that isn't a normal forward move (reconnect snapshot, new room, reduced motion) snaps instantly.
 */
export function useBoardAnimation(state: PublicState, reducedMotion: boolean) {
  const [, rerender] = useReducer((n: number) => n + 1, 0);
  const shown = useRef<Record<string, number>>({});
  const hopCount = useRef<Record<string, number>>({});
  const queues = useRef<Record<string, number[]>>({});
  const dice = useRef<DiceShow | null>(null);
  const diceKey = useRef(0);
  const holdUntil = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const timerKind = useRef<'step' | 'linger' | null>(null);
  const prev = useRef<{ room: string; phase: Phase; activeId: string | undefined } | null>(null);

  const setTimer = (kind: 'step' | 'linger', ms: number, fn: () => void) => {
    if (timer.current) clearTimeout(timer.current);
    timerKind.current = kind;
    timer.current = setTimeout(() => {
      timer.current = null;
      timerKind.current = null;
      fn();
    }, ms);
  };

  const step = () => {
    const now = performance.now();
    if (now < holdUntil.current) return setTimer('step', holdUntil.current - now, step);
    if (dice.current?.spinning) {
      dice.current = { ...dice.current, spinning: false };
      rerender();
      return setTimer('step', DICE_REVEAL_MS, step);
    }
    let moved = false;
    for (const [id, q] of Object.entries(queues.current)) {
      if (q.length === 0) continue;
      shown.current[id] = q.shift()!;
      hopCount.current[id] = (hopCount.current[id] ?? 0) + 1;
      moved = true;
    }
    if (moved) {
      rerender();
      return setTimer('step', HOP_MS, step);
    }
    const d = dice.current;
    if (d)
      setTimer('linger', DICE_LINGER_MS, () => {
        if (dice.current === d) {
          dice.current = null;
          rerender();
        }
      });
  };

  const positions = state.players.map((p) => `${p.id}:${p.position}`).join(',');
  useEffect(() => {
    const p = prev.current;
    const fresh = !p || p.room !== state.roomCode;
    const present = new Set<string>();
    let started = false;
    for (const pl of state.players) {
      present.add(pl.id);
      const q = queues.current[pl.id] ?? [];
      const last = q.length > 0 ? q[q.length - 1] : shown.current[pl.id];
      if (last === pl.position) continue;
      const path = fresh || last === undefined ? null : hopPath(last, pl.position, state.rules.boardSize, state.rules.dieSides);
      // A roll: the player who was about to roll has moved. A move resumed after a star decision is not a new roll.
      if (path && p && pl.id === p.activeId && p.phase === 'awaitRoll') {
        const sameTurn = state.turn?.activePlayerId === pl.id && state.turn.lastRoll;
        dice.current = { key: ++diceKey.current, playerId: pl.id, value: sameTurn ? state.turn!.lastRoll! : path.length, spinning: !reducedMotion };
        holdUntil.current = reducedMotion ? 0 : performance.now() + DICE_SPIN_MS;
        started = true;
      }
      if (!path || reducedMotion) {
        queues.current[pl.id] = [];
        shown.current[pl.id] = pl.position;
      } else {
        queues.current[pl.id] = [...q, ...path];
        started = true;
      }
    }
    for (const id of Object.keys(shown.current)) {
      if (present.has(id)) continue;
      delete shown.current[id];
      delete queues.current[id];
    }
    prev.current = { room: state.roomCode, phase: state.phase, activeId: state.turn?.activePlayerId };
    rerender();
    if (started && timerKind.current !== 'step') setTimer('step', 0, step);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `positions` summarises state.players
  }, [positions, state.roomCode, state.phase, state.turn?.turnId, reducedMotion]);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const shownPos = (id: string, fallback: number) => shown.current[id] ?? fallback;
  const hopping = Object.values(queues.current).some((q) => q.length > 0);
  return { shownPos, hopCount: hopCount.current, dice: dice.current, hopping };
}
