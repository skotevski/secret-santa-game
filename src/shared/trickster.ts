/** The Trickster's wheel: the approved trial weights. */

export const TRICK_RULES = {
  coins: 4,
  steps: 3,
  /** What a Mystery Purchase costs. */
  mystery: 5,
  /** The most that is given away. */
  give: 4,
};

export type TrickGroup = 'beneficial' | 'disruptive' | 'situational';

/** Shares in percent. The order is the study's. */
export const TRICKS = {
  trade: { share: 7, group: 'situational', name: 'Trade Places', text: 'Swap places with a random rival pawn.' },
  bags: { share: 8, group: 'situational', name: 'Mixed Bags', text: 'Swap one random item with a rival pawn. An empty bag may get one for nothing.' },
  reverse: { share: 15, group: 'disruptive', name: 'Reverse', text: 'This pawn’s next roll goes backwards.' },
  mystery: { share: 15, group: 'disruptive', name: 'Mystery Purchase', text: 'Pay 5 coins for a random common item.' },
  give: { share: 15, group: 'disruptive', name: 'Give It Up', text: 'Give up to 4 coins to a random team.' },
  lever: { share: 6, group: 'situational', name: 'Loose Lever', text: 'A random open lever is pulled.' },
  signal: { share: 4, group: 'situational', name: 'Runaway Star', text: 'The star moves somewhere far away, for the same price.' },
  crossed: { share: 8, group: 'situational', name: 'Crossed Wires', text: 'Your two pawns swap places.' },
  borrow: { share: 7, group: 'situational', name: 'Borrowed Time', text: 'Up to 3 steps of this pawn’s next roll go to your other pawn.' },
  coins: { share: 8, group: 'beneficial', name: 'Pocket Money', text: 'Gain 4 coins.' },
  boost: { share: 7, group: 'beneficial', name: 'Head Start', text: '+3 on this pawn’s next roll.' },
} as const satisfies Record<string, { share: number; group: TrickGroup; name: string; text: string }>;
export type Trick = keyof typeof TRICKS;
export const TRICK_LIST = Object.keys(TRICKS) as Trick[];
