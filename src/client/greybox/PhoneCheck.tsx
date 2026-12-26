import { useEffect, useRef, useState } from 'react';
import type { Socket } from 'socket.io-client';
import { GREYBOX_EV, type MotionResult, type Quality } from '../../shared/match';

/** How long to wait for a first reading before deciding this phone sends none. */
const LISTEN_MS = 3000;
const SHAKE = 14;
const GOAL = 5;

export const QUALITY_TEXT: Record<Quality, string> = { good: 'Good', fair: 'Fair', poor: 'Poor' };

/** Answers the server's probes and returns this phone's latest connection quality. */
export function useProbe(getSocket: () => Socket | null): Quality | null {
  const [quality, setQuality] = useState<Quality | null>(null);
  useEffect(() => {
    const socket = getSocket();
    const onProbe = (msg: { quality: Quality | null }, ack: () => void) => {
      ack();
      setQuality(msg.quality);
    };
    socket?.on(GREYBOX_EV.probe, onProbe);
    return () => void socket?.off(GREYBOX_EV.probe, onProbe);
  }, [getSocket]);
  return quality;
}

type IosMotion = typeof DeviceMotionEvent & { requestPermission?: () => Promise<'granted' | 'denied' | 'default'> };

const RESULT_TEXT: Record<MotionResult, string> = {
  works: 'Motion works. Shake your phone!',
  denied: 'Motion was declined. No problem, tap instead.',
  blocked: 'This browser blocks motion on this kind of page. No problem, tap instead.',
  none: 'This phone sent no motion. No problem, tap instead.',
};

/**
 * Early test of motion input (Q344): asks for permission, listens for real readings and tells the server what
 * happened. Tapping fills the same bar, so nobody is ever stuck without motion (Q318).
 */
export function MotionCheck({ getSocket }: { getSocket: () => Socket | null }) {
  const [state, setState] = useState<'idle' | 'asking' | MotionResult>('idle');
  const [count, setCount] = useState(0);
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => () => stop.current?.(), []);

  const finish = (result: MotionResult) => {
    setState(result);
    getSocket()?.emit(GREYBOX_EV.motion, result);
  };

  // Must run straight from the tap: iPhones only show the permission prompt during one.
  const start = async () => {
    setState('asking');
    const withheld: MotionResult = window.isSecureContext ? 'none' : 'blocked';
    if (typeof DeviceMotionEvent === 'undefined') return finish(withheld);
    const { requestPermission } = DeviceMotionEvent as IosMotion;
    if (requestPermission) {
      const answer = await requestPermission.call(DeviceMotionEvent).catch(() => 'denied');
      // On an http page Safari answers "denied" at once, without asking the person.
      if (answer !== 'granted') return finish(window.isSecureContext ? 'denied' : 'blocked');
    }
    let heard = false;
    let lastShake = 0;
    const onMotion = (e: DeviceMotionEvent) => {
      const a = e.acceleration?.x != null ? e.acceleration : null;
      const g = e.accelerationIncludingGravity;
      if (!a && g?.x == null) return;
      if (!heard) {
        heard = true;
        finish('works');
      }
      const v = a ?? g!;
      // Without a gravity-free reading, take off the 9.8 the phone always feels.
      const force = Math.hypot(v.x ?? 0, v.y ?? 0, v.z ?? 0) - (a ? 0 : 9.8);
      if (force > SHAKE && e.timeStamp - lastShake > 250) {
        lastShake = e.timeStamp;
        setCount((n) => Math.min(GOAL, n + 1));
      }
    };
    window.addEventListener('devicemotion', onMotion);
    const timer = setTimeout(() => {
      if (heard) return;
      window.removeEventListener('devicemotion', onMotion);
      finish(withheld);
    }, LISTEN_MS);
    stop.current = () => {
      clearTimeout(timer);
      window.removeEventListener('devicemotion', onMotion);
    };
  };

  return (
    <section className="gb-card" data-testid="motion-check" data-result={state}>
      <h2>Test your phone</h2>
      {state === 'idle' ? (
        <>
          <p>Some games will use shaking or tilting. See if your phone can. If it asks for permission, choose Allow.</p>
          <button className="btn wide" onClick={start} data-testid="motion-start">
            Try motion
          </button>
        </>
      ) : state === 'asking' ? (
        <p>Checking… give your phone a little shake.</p>
      ) : (
        <>
          <p data-testid="motion-result">{RESULT_TEXT[state]}</p>
          <div className="gb-bar" role="progressbar" aria-valuenow={count} aria-valuemax={GOAL} data-testid="motion-bar">
            <span style={{ width: `${(count / GOAL) * 100}%` }} />
          </div>
          {count < GOAL ? (
            <button className="btn wide" onClick={() => setCount((n) => n + 1)} data-testid="motion-tap">
              Tap instead ({count}/{GOAL})
            </button>
          ) : (
            <p>
              <b>Done. Your phone is ready.</b>
            </p>
          )}
        </>
      )}
    </section>
  );
}
