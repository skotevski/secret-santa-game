import { useEffect, useRef, useState } from 'react';
import type { Socket } from 'socket.io-client';
import { EV, type CameraFeedMessage, type PlayerId } from '../../shared/types';
import { FULL_CAMERA, type CameraRect } from '../../shared/camera';
import { cameraNear, lerpCamera } from './cameraMath';
import { useReducedMotion } from './useBoardAnimation';

/** How fast the TV eases toward the latest camera target: fraction of the remaining distance closed per second. */
const EASE_PER_SEC = 6;

export interface CameraFeed {
  /** The eased board-space rectangle to show right now. `FULL_CAMERA` when nobody is looking around. */
  camera: CameraRect;
  /** Whoever is currently looking around, or null. */
  looking: { playerId: PlayerId; name: string } | null;
}

/**
 * TV-side half of the "look around" camera: listens for the relayed `EV.camera` messages (see
 * `src/server/room.ts`) and eases the shown rectangle toward whatever the active player's phone
 * last reported, snapping back to the full board when they stop, disconnect, or the turn moves on.
 *
 * Camera state is presentational only — it never touches the engine, and a stale message from a
 * player who is no longer the active player is ignored (the server already filters this, but the
 * turn can advance on the very next snapshot before a "stop" arrives).
 */
export function useEasedCamera(getSocket: () => Socket | null | undefined, activePlayerId: PlayerId | null | undefined): CameraFeed {
  const reduced = useReducedMotion();
  const target = useRef<CameraRect>(FULL_CAMERA);
  const looking = useRef<{ playerId: PlayerId; name: string } | null>(null);
  const [camera, setCamera] = useState<CameraRect>(FULL_CAMERA);
  const [lookingState, setLookingState] = useState<typeof looking.current>(null);
  const raf = useRef<number | null>(null);
  const lastFrame = useRef<number>(0);

  // The turn moving on (or the active player changing for any reason) always ends the look-around,
  // even if the phone's own "stop" message is late or lost (e.g. it disconnected mid-drag).
  useEffect(() => {
    if (looking.current && looking.current.playerId !== activePlayerId) {
      looking.current = null;
      target.current = FULL_CAMERA;
      setLookingState(null);
      if (reduced) setCamera(FULL_CAMERA);
    }
  }, [activePlayerId, reduced]);

  useEffect(() => {
    const socket = getSocket();
    if (!socket) return;
    const onCamera = (msg: CameraFeedMessage) => {
      if (msg.playerId !== activePlayerId) return; // stale or from a non-active player; ignore
      if (!msg.active || !msg.view) {
        looking.current = null;
        target.current = FULL_CAMERA;
        setLookingState(null);
      } else {
        looking.current = { playerId: msg.playerId, name: msg.name };
        target.current = msg.view;
        setLookingState(looking.current);
      }
      if (reduced) setCamera(target.current);
    };
    socket.on(EV.camera, onCamera);
    return () => {
      socket.off(EV.camera, onCamera);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- getSocket is stable (see useGameConnection)
  }, [activePlayerId, reduced]);

  useEffect(() => {
    if (reduced) return; // snap instead of ease (prefers-reduced-motion)
    const tick = (now: number) => {
      const dt = lastFrame.current ? (now - lastFrame.current) / 1000 : 0;
      lastFrame.current = now;
      setCamera((cur) => {
        if (cameraNear(cur, target.current)) return cameraNear(cur, target.current, 0.01) ? target.current : cur;
        const t = 1 - Math.exp(-EASE_PER_SEC * dt); // frame-rate independent ease-out
        return lerpCamera(cur, target.current, t);
      });
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => {
      if (raf.current !== null) cancelAnimationFrame(raf.current);
      lastFrame.current = 0;
    };
  }, [reduced]);

  return { camera, looking: lookingState };
}
