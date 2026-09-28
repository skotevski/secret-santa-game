import { useEffect, useRef } from 'react';
import { sfx } from './sfx';

/** A quiet coin up/down cue on the phone whenever this player's own team total changes. */
export function usePhoneCoinSound(coins: number | undefined): void {
  const prev = useRef<number | undefined>(coins);
  useEffect(() => {
    if (coins === undefined || prev.current === undefined) {
      prev.current = coins;
      return;
    }
    if (coins > prev.current) sfx.coinUp();
    else if (coins < prev.current) sfx.coinDown();
    prev.current = coins;
  }, [coins]);
}
