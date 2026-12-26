import { useEffect, useRef } from 'react';
import type { Socket } from 'socket.io-client';
import type { CameraRect } from '../../../shared/camera';
import { EV } from '../../../shared/types';

/** The server drops anything closer together than 60 ms. */
const SEND_EVERY_MS = 80;
/** While a finger rests on the board, the TV hears often enough not to take the view back. */
const HOLD_EVERY_MS = 400;

/**
 * Sends the view to the TV whenever the player moves it while `sharing`, and at no other time. The TV goes back
 * to following the game shortly after the last message, so sharing on its own changes nothing. The last view is
 * always sent, and turning sharing off or leaving the board lets go at once.
 */
export function useTvSteering(getSocket: () => Socket | null, sharing: boolean, view: CameraRect, holding: () => boolean): void {
  const latest = useRef(view);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sentAt = useRef(0);

  useEffect(() => {
    const moved = latest.current !== view;
    latest.current = view;
    if (!sharing || !moved) return;
    const send = () => {
      const socket = getSocket();
      if (socket?.connected) socket.emit(EV.camera, { active: true, view: latest.current });
      sentAt.current = performance.now();
      timer.current = holding() ? setTimeout(send, HOLD_EVERY_MS) : null;
    };
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(send, Math.max(0, sentAt.current + SEND_EVERY_MS - performance.now()));
  }, [sharing, view, holding, getSocket]);

  useEffect(() => {
    if (!sharing) return;
    return () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
      const socket = getSocket();
      if (socket?.connected) socket.emit(EV.camera, { active: false });
    };
  }, [sharing, getSocket]);
}
