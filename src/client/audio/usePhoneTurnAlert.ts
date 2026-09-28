import { useEffect, useRef } from 'react';
import type { PublicState } from '../../shared/types';
import { sfx } from './sfx';

/** "Your turn!" cue: a chime plus a short vibration, the instant this phone gains the ability to roll. */
export function usePhoneTurnAlert(state: PublicState, playerId: string): void {
  const wasMyRoll = useRef(false);
  useEffect(() => {
    const isMyRoll = state.phase === 'awaitRoll' && state.turn?.activePlayerId === playerId;
    if (isMyRoll && !wasMyRoll.current) {
      sfx.yourTurn();
      try {
        navigator.vibrate?.(150);
      } catch {
        /* not available on this device/browser */
      }
    }
    wasMyRoll.current = isMyRoll;
  }, [state.phase, state.turn?.activePlayerId, playerId]);
}
