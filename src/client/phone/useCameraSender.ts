import { useEffect, useRef } from 'react';
import type { Socket } from 'socket.io-client';
import { EV } from '../../shared/types';
import type { CameraRect } from '../../shared/camera';

/** ~12 updates/sec: within the "10-15/s" the server-side relay also enforces (see room.ts). */
const SEND_INTERVAL_MS = 80;

/**
 * Phone-side half of the "look around" camera. While `enabled`, throttles `view` updates to the
 * server as they change; always sends a `{active:false}` stop the instant `enabled` goes false
 * (turn ended, the player left the Board tab and this unmounted, or they toggled it off) so the TV
 * eases back promptly rather than waiting out a timeout. Fire-and-forget: no ack, never journaled.
 */
export function useCameraSender(getSocket: () => Socket | null | undefined, enabled: boolean, view: CameraRect): void {
  const lastSentAt = useRef(0);
  const wasEnabled = useRef(false);

  useEffect(() => {
    const socket = getSocket();
    if (!socket?.connected) return;
    if (!enabled) {
      if (wasEnabled.current) socket.emit(EV.camera, { active: false });
      wasEnabled.current = false;
      return;
    }
    const now = Date.now();
    if (!wasEnabled.current || now - lastSentAt.current >= SEND_INTERVAL_MS) {
      socket.emit(EV.camera, { active: true, view });
      lastSentAt.current = now;
    }
    wasEnabled.current = true;
  }, [enabled, view, getSocket]);

  // Leaving the Board tab unmounts the sender: tell the TV to stop following right away.
  useEffect(
    () => () => {
      if (wasEnabled.current) getSocket()?.emit(EV.camera, { active: false });
    },
    [getSocket],
  );
}
