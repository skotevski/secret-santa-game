import { useEffect, useRef, useState } from 'react';

/**
 * Whole seconds left until `deadline` (an absolute engine time, as published in `TurnInfo`), or
 * `null` when there's no deadline running. `serverNow` is the engine's clock as of the latest
 * snapshot; comparing it to the browser's own clock at that moment gives the skew to correct for,
 * so phones and the shared screen count down in step with the server despite clock drift.
 *
 * This is display only. The server owns the real deadline and decides when it actually fires;
 * this hook just estimates the remaining time locally so it can tick every quarter-second without
 * waiting on a new snapshot.
 */
export function useCountdown(deadline: number | null, serverNow: number): number | null {
  const offsetRef = useRef(0);
  const lastServerNow = useRef(-1);
  if (serverNow !== lastServerNow.current) {
    lastServerNow.current = serverNow;
    offsetRef.current = Date.now() - serverNow;
  }
  const [, tick] = useState(0);
  useEffect(() => {
    if (deadline === null) return undefined;
    const id = setInterval(() => tick((n) => n + 1), 250);
    return () => clearInterval(id);
  }, [deadline]);
  if (deadline === null) return null;
  const remainingMs = deadline - (Date.now() - offsetRef.current);
  return Math.max(0, Math.ceil(remainingMs / 1000));
}
