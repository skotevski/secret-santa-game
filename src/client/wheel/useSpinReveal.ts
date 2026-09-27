import { useEffect, useRef, useState } from 'react';
import type { WheelSpin } from '../../shared/types';
import { useReducedMotion } from '../board/useBoardAnimation';

/** How long the wheel turns before it lands. */
export const WHEEL_TURN_MS = 4000;
/** How long the landed result holds before the wheel moves on to the players still waiting. */
const WHEEL_HOLD_MS = 1600;

/**
 * Replays a new wheel spin. The server assigns the team the moment the host presses Spin, so while the wheel turns
 * the picked player is treated as still unassigned (`spin` is set, `landed` false). Then the result shows
 * (`landed` true) before `spin` clears. Spins already done when the page loads, and reduced motion, don't replay.
 */
export function useSpinReveal(lastSpin: WheelSpin | null): { spin: WheelSpin | null; landed: boolean } {
  const reduced = useReducedMotion();
  const seen = useRef(lastSpin?.spinId ?? 0);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const [spin, setSpin] = useState<WheelSpin | null>(null);
  const [landed, setLanded] = useState(false);

  const clearTimers = () => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  };

  useEffect(() => {
    if (!lastSpin) {
      // Teams were reset or a new room started (its spin ids restart at 1): the next spin replays.
      seen.current = 0;
      clearTimers();
      setSpin(null);
      return;
    }
    if (lastSpin.spinId <= seen.current) return;
    seen.current = lastSpin.spinId;
    clearTimers();
    if (reduced) {
      setSpin(null);
      return;
    }
    setSpin(lastSpin);
    setLanded(false);
    timers.current = [
      setTimeout(() => setLanded(true), WHEEL_TURN_MS),
      setTimeout(() => setSpin(null), WHEEL_TURN_MS + WHEEL_HOLD_MS),
    ];
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a spin is identified by its id
  }, [lastSpin?.spinId, lastSpin === null]);

  useEffect(() => clearTimers, []);

  return { spin, landed };
}
