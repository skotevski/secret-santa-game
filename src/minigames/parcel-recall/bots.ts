import type { Bot } from '../../minigame-kit/contract';
import { LENGTH, PARCELS, type Move, type PhoneView, type TvView } from './shared';

/** How often a player doesn't take in a parcel, by place. People remember the first and the last best. */
const MISSED = [0.04, 0.08, 0.16, 0.14, 0.06];
/** How often a player mixes up two neighbours. */
const MIXED_UP = 0.15;

/**
 * Watches the TV, remembers what was in each place and enters it. What it missed, it guesses. Everything it knows is
 * inside this function, so no other player and no earlier game can reach it.
 */
const bot: Bot<PhoneView, TvView> = ({ draw }) => {
  const misses = MISSED.map((chance) => draw() < chance);
  const mixesUp = draw() < MIXED_UP ? Math.floor(draw() * (LENGTH - 1)) : null;
  // A moment to look down, then a tap for each parcel and one to send: 2.5 to 7 seconds.
  const needs = 700 + draw() * 1_300 + (LENGTH + 1) * (300 + draw() * 530);
  const seen: (number | null)[] = Array(LENGTH).fill(null);
  let openedAt: number | null = null;
  let answer: number[] | null = null;
  return ({ t, phone, tv }): Move | null => {
    if (tv.now && !misses[tv.now.place]) seen[tv.now.place] = tv.now.parcel;
    if (!phone.open || phone.mine || answer) return null;
    openedAt ??= t;
    if (t < openedAt + needs) return null;
    if (mixesUp !== null) [seen[mixesUp], seen[mixesUp + 1]] = [seen[mixesUp + 1], seen[mixesUp]];
    answer = seen.map((parcel) => parcel ?? Math.floor(draw() * PARCELS.length));
    return { guess: answer };
  };
};

export default bot;
