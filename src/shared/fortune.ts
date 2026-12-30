/** The wheels of the Lucky and Unlucky spaces: the approved trial shares and amounts (Q390 A). */

export type Luck = 'lucky' | 'unlucky';

export const FORTUNE_RULES = {
  coins: 5,
  manyCoins: 10,
  jackpot: 20,
  /** What is added to the pawn's own next roll or taken off it, and the same for the team's other pawn. */
  own: { lucky: 2, unlucky: -2 },
  partner: { lucky: 3, unlucky: -2 },
  /** On everything at the team's next shop (Q392 A). */
  shop: 3,
  /** From or to each rival, at most. */
  each: 3,
  /** What stands in for something impossible: a gain, or a loss of up to this much (Q391 A). */
  instead: 5,
};

/** Shares in percent, the same on both wheels. The order is the study's. */
export const FORTUNES = {
  coins: { share: 38, lucky: { name: '5 coins', text: 'Gain 5 coins.' }, unlucky: { name: 'Lose 5 coins', text: 'Lose up to 5 coins.' } },
  many: { share: 12, lucky: { name: '10 coins', text: 'Gain 10 coins.' }, unlucky: { name: 'Lose 10 coins', text: 'Lose up to 10 coins.' } },
  own: { share: 10, lucky: { name: 'Next roll +2', text: '+2 on this pawn’s next roll.' }, unlucky: { name: 'Next roll −2', text: '−2 on this pawn’s next roll.' } },
  item: { share: 12, lucky: { name: 'Free item', text: 'Get a random item.' }, unlucky: { name: 'Lose an item', text: 'Lose a random item from this pawn’s bag.' } },
  partner: { share: 10, lucky: { name: 'Other pawn +3', text: '+3 on the next roll of your other pawn.' }, unlucky: { name: 'Other pawn −2', text: '−2 on the next roll of your other pawn.' } },
  shop: { share: 8, lucky: { name: 'Shop sale', text: 'Everything costs 3 coins less at your team’s next shop.' }, unlucky: { name: 'Pricey shop', text: 'Everything costs 3 coins more at your team’s next shop.' } },
  roll: { share: 3, lucky: { name: 'Roll again', text: 'Roll once more, right now.' }, unlucky: { name: 'Slow pawn', text: 'This pawn’s next roll is worth 3 at most.' } },
  rivals: { share: 2, lucky: { name: 'Pass the hat', text: 'Take up to 3 coins from every rival team.' }, unlucky: { name: 'Pay the table', text: 'Give every rival team up to 3 coins, the same to each.' } },
  jackpot: { share: 5, lucky: { name: 'Jackpot', text: 'Gain 20 coins!' }, unlucky: { name: 'Lose half', text: 'Lose half of your coins, rounded down.' } },
} as const satisfies Record<string, { share: number } & Record<Luck, { name: string; text: string }>>;
export type Fortune = keyof typeof FORTUNES;
export const FORTUNE_LIST = Object.keys(FORTUNES) as Fortune[];

/** Why what the wheel stopped on can't happen. Everybody hears this, so none may give away what is in a bag. */
export const WHY_NOT = {
  noRoll: 'This pawn doesn’t move again',
  noPartnerRoll: 'The other pawn doesn’t move again',
  noDifference: 'It would make no difference to that roll',
  noUse: 'No item is any use now',
  emptyBag: 'There is no item to lose',
  noItemUse: 'Items don’t matter any more',
  noShop: 'The team can’t get to another shop',
  sameShop: 'The team has that waiting already',
  rolledAgain: 'Only one extra roll in a turn',
  rivalsBroke: 'No rival has any coins',
  tooFew: 'There aren’t enough coins to go round',
} as const;
export type WhyNot = keyof typeof WHY_NOT;
