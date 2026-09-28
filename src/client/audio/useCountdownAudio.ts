import { useEffect, useRef } from 'react';
import { sfx } from './sfx';

export type CountdownBeep = { kind: 'tick'; second: number } | { kind: 'go' } | null;

/**
 * Pure mapping from "how long until start" to the next beep that should fire, given the last second
 * we already beeped for (or null before anything has beeped). Only beeps for 3, 2, 1 and 0 (GO), and
 * never repeats the same second twice — so calling this every tick of a 100ms clock is safe.
 */
export function nextCountdownBeep(msLeft: number, lastSecond: number | null): { beep: CountdownBeep; second: number | null } {
  if (msLeft <= 0) {
    if (lastSecond === 0) return { beep: null, second: lastSecond };
    return { beep: { kind: 'go' }, second: 0 };
  }
  const secs = Math.ceil(msLeft / 1000);
  if (secs > 3 || secs === lastSecond) return { beep: null, second: lastSecond };
  return { beep: { kind: 'tick', second: secs }, second: secs };
}

/**
 * Fires 3-2-1 countdown beeps and a GO cue as `now` crosses each integer second before `startsAt`, and
 * (optionally) a caller-supplied "over" cue once `now` reaches `endsAt`. Built on the same clock values
 * a minigame's own countdown label already computes (`serverNow()`, `realtime.startsAt/endsAt`), so
 * this adds no new detection — just sound for state Tap Frenzy already tracks every render.
 */
export function useCountdownAudio(now: number, startsAt: number | null, endsAt: number | null, opts?: { onOver?: () => void }): void {
  const lastSecond = useRef<number | null>(null);
  const wentOver = useRef(false);
  const key = useRef<string | null>(null);

  useEffect(() => {
    const k = `${startsAt}-${endsAt}`;
    if (key.current !== k) {
      key.current = k;
      lastSecond.current = null;
      wentOver.current = false;
    }
    if (startsAt !== null) {
      const { beep, second } = nextCountdownBeep(startsAt - now, lastSecond.current);
      lastSecond.current = second;
      if (beep?.kind === 'tick') sfx.countdownBeep(beep.second);
      if (beep?.kind === 'go') sfx.countdownGo();
    }
    if (endsAt !== null && now >= endsAt && !wentOver.current) {
      wentOver.current = true;
      opts?.onOver?.();
    }
  });
}
