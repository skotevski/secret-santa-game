import { tapFrenzy, type TapFrenzyPrivate } from '../../src/engine/minigames/tapFrenzy';
import type { Entry } from '../../scripts/minigameBench';

/** Real-time games are asked again and again while the clock runs. */
export default {
  game: tapFrenzy,
  play: (priv, draw) => ({ taps: (priv as TapFrenzyPrivate).myTaps + draw(0, 2) }),
} satisfies Entry;
