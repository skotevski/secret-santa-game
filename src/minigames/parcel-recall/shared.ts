/** Shapes and fixed numbers that the rules and both screens use. Phones get this file, so never put an answer here. */

/** The four designs. A parcel is its place in this list. The names go with the pictures in ui/Parcel.tsx. */
export const PARCELS = ['Box', 'Ball', 'Tent', 'Star'] as const;
/** How many parcels appear. */
export const LENGTH = 5;
/** Each parcel is on the TV for this long, from GO on. Milliseconds. */
export const SHOW_MS = 1_000;
/** The TV hides the last one, and the phones open. Milliseconds since GO. */
export const OPEN_AT = LENGTH * SHOW_MS;
/** Time to answer. A first tuning value. Together with OPEN_AT it has to be `seconds` in game.ts. */
export const ANSWER_MS = 15_000;
export const CLOSE_AT = OPEN_AT + ANSWER_MS;

export interface TvView {
  /** The one parcel that is on the TV now, and its place from 0. Null before and after. */
  now: { place: number; parcel: number } | null;
  open: boolean;
  /** Who has sent an answer. Not what. */
  done: string[];
}

export interface PhoneView {
  open: boolean;
  /** This player's own answer, once it counted. */
  mine: number[] | null;
}

/** What a phone sends, once. */
export interface Move {
  guess: number[];
}

export interface Details {
  order: number[];
  /** Null for no answer. */
  guesses: Record<string, number[] | null>;
}
