import { useRef } from 'react';
import type { PublicState } from '../shared/types';

/** True while the TV is still animating a move the server has already resolved (review P3/M4). */
export function isHeld(s: PublicState | null | undefined): boolean {
  return !!s && (s.phase === 'starDecision' || s.phase === 'turnEnd') && s.turn?.holdUntil != null;
}

/**
 * Keeps showing the value from before `held` turned on, so a screen can't give away a result
 * (new space, coins, log line) before the TV's dice and hop animation reaches it.
 */
export function useHeldWhile<T>(value: T, held: boolean): T {
  const shown = useRef(value);
  if (!held) shown.current = value;
  return shown.current;
}
