import type { ComponentType } from 'react';
import type { PublicState } from '../../shared/types';
import { NumberGuessPhone, NumberGuessResults } from './NumberGuess';
import { TapFrenzyPhone, TapFrenzyResults, TapFrenzyScreen } from './TapFrenzy';

/** Real-time minigames only: absolute server-clock ms, straight from `PublicMinigame.realtime`. */
export type RealtimeWindow = { startsAt: number; endsAt: number } | null;

export interface PhoneInputProps {
  /** The minigame's privateView for this player. */
  priv: unknown;
  /** One-shot submit (turn-based games): toggles the phone's busy/error state while the round trip is in flight. */
  submit: (input: unknown) => void;
  /**
   * Real-time games only: fire-and-forget input for a high-frequency report (e.g. a running tap total). Does
   * *not* toggle the phone's busy state, so it never blocks or flickers the input control between reports.
   */
  reportInput: (input: unknown) => void;
  disabled: boolean;
  canSubmit: boolean;
  realtime: RealtimeWindow;
  /** Best estimate of the server's clock right now; see `useServerClock`. */
  serverNow: () => number;
}

export interface ClientMinigame {
  Phone: ComponentType<PhoneInputProps>;
  Results: ComponentType<{ details: unknown; state: PublicState }>;
  /** Optional shared-screen view during submissions (receives the minigame's publicView). */
  Screen?: ComponentType<{ view: unknown; state: PublicState; realtime: RealtimeWindow; serverNow: () => number }>;
}

/** Client half of the minigame registry, keyed by the same stable id as the engine registry. */
export const CLIENT_MINIGAMES: Record<string, ClientMinigame> = {
  'number-guess': { Phone: NumberGuessPhone, Results: NumberGuessResults },
  'tap-frenzy': { Phone: TapFrenzyPhone, Results: TapFrenzyResults, Screen: TapFrenzyScreen },
};
