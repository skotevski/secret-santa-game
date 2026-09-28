import { useEffect, useRef } from 'react';
import type { WheelSpin } from '../../shared/types';
import { sfx } from './sfx';

/**
 * Tick offsets (ms from spin start) for a wheel spin lasting `totalMs`, decelerating like a real
 * wheel: ticks start close together and spread out towards the end. Pure and unit-tested directly;
 * `useWheelAudio` just schedules a `setTimeout` per offset.
 */
export function wheelTickOffsets(count: number, totalMs: number, power = 1.8): number[] {
  if (count <= 0) return [];
  return Array.from({ length: count }, (_, i) => Math.round((i / count) ** power * totalMs));
}

const TICK_COUNT = 18;
/** Mirrors `WHEEL_TURN_MS` in `useSpinReveal`; these ticks are cosmetic timing for a sound cue, not
 *  gameplay, so a light constant duplicated here (rather than importing it) keeps the audio module
 *  decoupled from the wheel's animation module. */
const SPIN_MS = 4000;

/**
 * Plays a tick per name the wheel passes as it spins, and a "ding" the moment it lands — reusing
 * `useSpinReveal`'s existing `spin`/`landed` state rather than re-detecting a spin from scratch.
 */
export function useWheelAudio(spin: WheelSpin | null, landed: boolean): void {
  const seenSpin = useRef<number | null>(null);
  const seenLanded = useRef(false);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  useEffect(() => {
    if (spin && spin.spinId !== seenSpin.current) {
      seenSpin.current = spin.spinId;
      seenLanded.current = false;
      timers.current.forEach(clearTimeout);
      timers.current = wheelTickOffsets(TICK_COUNT, SPIN_MS).map((t) => setTimeout(() => sfx.wheelTick(), t));
    }
    if (!spin) seenSpin.current = null;
  }, [spin]);

  useEffect(() => {
    if (landed && !seenLanded.current) {
      seenLanded.current = true;
      sfx.wheelDing();
    }
    if (!landed) seenLanded.current = false;
  }, [landed]);

  useEffect(
    () => () => {
      timers.current.forEach(clearTimeout);
    },
    [],
  );
}
