import { numberGuess, type NumberGuessPrivate } from '../../src/engine/minigames/numberGuess';
import type { Entry } from '../../scripts/minigameBench';

export default {
  game: numberGuess,
  play: (priv, draw) => ({ guess: draw((priv as NumberGuessPrivate).min, (priv as NumberGuessPrivate).max) }),
} satisfies Entry;
