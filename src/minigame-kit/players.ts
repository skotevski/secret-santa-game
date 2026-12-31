import type { Bot } from './contract';

/**
 * Runs one computer player. The shared tests use it, and so does `game:play` against people with real phones, so a strategy
 * plays the same in both. It belongs to neither the match nor the rules of a game.
 */

/** Nobody reacts faster than this. A computer player sees every screen this much later than it was shown. */
export const REACTION_MS = 200;

const copy = <T>(value: T): T => (value === undefined ? value : JSON.parse(JSON.stringify(value)));

/**
 * Call the result ten times a second with what is on this player's phone and on the TV now. It returns a move, or null.
 * `draw` must be this player's own, and never the one the game uses.
 */
export function computerPlayer<Phone, Tv>(bot: Bot<Phone, Tv>, me: string, draw: () => number): (t: number, phone: Phone, tv: Tv) => unknown {
  const play = bot({ me, draw });
  const screens: { t: number; phone: Phone; tv: Tv }[] = [];
  return (t, phone, tv) => {
    screens.push(copy({ t, phone, tv }));
    while (screens.length > 1 && screens[1].t <= t - REACTION_MS) screens.shift();
    if (screens[0].t > t - REACTION_MS) return null;
    return copy(play({ t, phone: copy(screens[0].phone), tv: copy(screens[0].tv) })) ?? null;
  };
}
