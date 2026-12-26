import { starter, type StarterPrivate } from '../../src/engine/minigames/starter';
import type { Entry } from '../../scripts/minigameBench';

/** A pretend player for the standalone tester. It sees only what a real phone would. */
export default {
  game: starter,
  play: (priv, draw) => ({ door: draw(1, (priv as StarterPrivate).doors) }),
} satisfies Entry;
