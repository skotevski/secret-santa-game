/**
 * The sound side of `useBoardAnimation`'s existing detection. That hook already knows exactly when a
 * dice roll starts and reveals, when a piece hops, when a coin shower (gain or loss) starts, and when
 * the star relocates — this file only turns those already-detected moments into sound, so nothing here
 * duplicates detection logic.
 */
import { sfx } from './sfx';

export type BoardAudioEvent =
  | { type: 'diceRoll' }
  | { type: 'diceReveal'; value: number }
  | { type: 'hop' }
  | { type: 'coin'; kind: 'gain' | 'loss'; amount: number }
  | { type: 'starMoved' };

export function playBoardEvent(e: BoardAudioEvent): void {
  switch (e.type) {
    case 'diceRoll':
      sfx.diceRoll();
      break;
    case 'diceReveal':
      sfx.diceReveal(e.value);
      break;
    case 'hop':
      sfx.hop();
      break;
    case 'coin':
      if (e.kind === 'gain') sfx.coinGain(e.amount);
      else sfx.coinLoss();
      break;
    case 'starMoved':
      sfx.starBought();
      break;
  }
}
