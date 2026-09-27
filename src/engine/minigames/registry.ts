import { numberGuess } from './numberGuess';
import { tapFrenzy } from './tapFrenzy';
import type { MinigameDefinition } from './types';

export class MinigameRegistry {
  private games = new Map<string, MinigameDefinition>();
  private rotation: string[] = [];

  register(def: MinigameDefinition): this {
    if (this.games.has(def.id)) throw new Error(`duplicate minigame id ${def.id}`);
    this.games.set(def.id, def);
    this.rotation.push(def.id);
    return this;
  }

  get(id: string): MinigameDefinition {
    const def = this.games.get(id);
    if (!def) throw new Error(`unknown minigame ${id}`);
    return def;
  }

  /** Which minigame follows the given round (1-based). Cycles through registration order. */
  forRound(round: number): MinigameDefinition {
    if (this.rotation.length === 0) throw new Error('no minigames registered');
    return this.get(this.rotation[(round - 1) % this.rotation.length]);
  }
}

export function defaultRegistry(): MinigameRegistry {
  // Rounds cycle through these in order: Number Guess, Tap Frenzy, Number Guess, …
  return new MinigameRegistry().register(numberGuess).register(tapFrenzy);
}
