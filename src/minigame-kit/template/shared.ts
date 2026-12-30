/** Shapes and fixed numbers that the rules and both screens use. Phones get this file, so never put an answer here. */
export const DOORS = 3;
/** When the TV shows the prize, and when it hides it again and people may pick. Milliseconds since GO. */
export const SHOW_AT = 1_000;
export const PICK_AT = 2_000;

export interface TvView {
  /** The door with the prize, only while the TV shows it. */
  shown: number | null;
  open: boolean;
  /** Who has picked. Not what they picked. */
  picked: string[];
}

export interface PhoneView {
  open: boolean;
  mine: number | null;
}

export interface Details {
  prize: number;
  picks: Record<string, number | null>;
}
