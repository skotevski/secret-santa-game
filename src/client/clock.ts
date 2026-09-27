import { useCallback, useEffect, useRef, useState } from 'react';
import type { Socket } from 'socket.io-client';
import { EV } from '../shared/types';

export interface ClockSample {
  /** Best guess at `serverClock - clientClock` from this one round trip. */
  offset: number;
  /** Round-trip time for this sample; lower means less uncertainty about one-way delay. */
  rtt: number;
}

/**
 * One NTP-style round trip's worth of maths, pulled out as a pure function so it's unit-testable without a
 * socket: `t0` is this client's clock when it sent the ping, `serverNow` is the server's clock when it
 * received it, and `t3` is this client's clock when the ack came back. Assuming the trip out and back take
 * about the same time (never exactly true on real Wi-Fi, hence taking several samples and keeping the best),
 * the server's clock was `serverNow` at roughly `t0 + rtt/2` on the client's own clock, so the offset to add
 * to the client's clock to estimate the server's is `serverNow - (t0 + rtt/2)`.
 */
export function sampleOffset(t0: number, serverNow: number, t3: number): ClockSample {
  const rtt = Math.max(0, t3 - t0);
  const offset = serverNow - (t0 + rtt / 2);
  return { offset, rtt };
}

/** The lowest-RTT sample is the least uncertain about one-way delay, so its offset is the best estimate. */
export function bestOffset(samples: ClockSample[]): number {
  if (samples.length === 0) return 0;
  return samples.reduce((best, s) => (s.rtt < best.rtt ? s : best)).offset;
}

const SAMPLE_COUNT = 5;
const SAMPLE_TIMEOUT_MS = 2000;
const RESYNC_MS = 30_000;
const RETRY_MS = 2000;

/**
 * Estimates the offset between this client's clock and the server's over the existing socket, NTP-style
 * (several round trips, keep the lowest-RTT sample), and returns a stable `serverNow()` that adds it to
 * `Date.now()`. A snapshot's `PublicMinigame.realtime` alone isn't enough to show a synced countdown: the
 * snapshot's own delivery delay varies, so every client needs its own estimate of "what time is it really".
 * Re-samples periodically (every `RESYNC_MS`) to correct for clock drift over a long match.
 */
export function useServerClock(getSocket: () => Socket | null | undefined): () => number {
  const offsetRef = useRef(0);

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const resync = () => {
      const socket = getSocket();
      if (!socket?.connected) {
        timer = setTimeout(resync, RETRY_MS);
        return;
      }
      const samples: ClockSample[] = [];
      let taken = 0;
      const takeOne = () => {
        if (cancelled) return;
        if (taken++ >= SAMPLE_COUNT) {
          if (samples.length > 0) offsetRef.current = bestOffset(samples);
          timer = setTimeout(resync, RESYNC_MS);
          return;
        }
        const t0 = Date.now();
        socket
          .timeout(SAMPLE_TIMEOUT_MS)
          .emit(EV.clockSync, { t0 }, (err: unknown, res: { serverNow: number } | undefined) => {
            if (!err && res) samples.push(sampleOffset(t0, res.serverNow, Date.now()));
            takeOne();
          });
      };
      takeOne();
    };

    resync();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [getSocket]);

  return useCallback(() => Date.now() + offsetRef.current, []);
}

/** Forces a re-render every `intervalMs`, so a countdown or live view stays current between snapshots. */
export function useNowTick(intervalMs: number): void {
  const [, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTick((t) => (t + 1) % 1_000_000), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
}
