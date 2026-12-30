import { expect, it } from 'vitest';
import type { GameRules } from './contract';
import { whoNotices } from './testing';

/** Only for rules.test.ts. `npm run game:check` counts these tests, so a game has to use one of the two. */

export interface SecretCase<State> {
  /** The moment, in words. */
  when: string;
  state: State;
  t: number;
  /** Changes the secret and nothing else. */
  change: (state: State) => State;
  /** Exactly who may notice: 'tv', 'watch', 'result' or a player. Empty means nobody. */
  seenBy: string[];
  /** The game is over, so the result counts as well. */
  over?: boolean;
}

/**
 * The twin test: two games that differ only in one secret must look the same to everyone who may not know it, and
 * different to everyone who may. At least one moment has to be visible to somebody, or an empty view would pass.
 */
export function secret<State>(name: string, rules: GameRules<State, any, any, any>, players: string[], cases: SecretCase<State>[]): void {
  it(`secret: ${name} · has a moment when somebody sees it`, () => {
    expect(cases.some((c) => c.seenBy.length > 0), 'add a moment when the secret comes out, so that an empty view can’t pass').toBe(true);
  });
  it.each(cases)(`secret: ${name} · $when`, ({ state, t, change, seenBy, over = false }) => {
    const twin = change(structuredClone(state));
    expect(twin, 'the change has to change something').not.toEqual(state);
    expect(whoNotices(rules, state, twin, players, t, over)).toEqual([...seenBy].sort());
  });
}

/** For a game that hides nothing. Say why, so a reviewer can check it. */
export function noSecrets(why: string): void {
  it(`no secrets: ${why}`, () => {
    expect(why.trim().length, 'say why nothing is hidden').toBeGreaterThan(10);
  });
}
