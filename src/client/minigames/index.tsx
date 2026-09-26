import type { ComponentType } from 'react';
import type { PublicState } from '../../shared/types';
import { NumberGuessPhone, NumberGuessResults } from './NumberGuess';

export interface PhoneInputProps {
  /** The minigame's privateView for this player. */
  priv: unknown;
  submit: (input: unknown) => void;
  disabled: boolean;
  canSubmit: boolean;
}

export interface ClientMinigame {
  Phone: ComponentType<PhoneInputProps>;
  Results: ComponentType<{ details: unknown; state: PublicState }>;
  /** Optional shared-screen view during submissions (receives the minigame's publicView). */
  Screen?: ComponentType<{ view: unknown; state: PublicState }>;
}

/** Client half of the minigame registry, keyed by the same stable id as the engine registry. */
export const CLIENT_MINIGAMES: Record<string, ClientMinigame> = {
  'number-guess': { Phone: NumberGuessPhone, Results: NumberGuessResults },
};
