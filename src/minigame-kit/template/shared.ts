/** Shapes and fixed numbers that the rules and both screens use. Phones get this file, so never put an answer here. */
export const DOORS = 3;

export interface TvView {
  /** Who has picked. Not what they picked. */
  picked: string[];
}

export interface PhoneView {
  mine: number | null;
}

export interface Details {
  prize: number;
  picks: Record<string, number | null>;
}
