/**
 * The approved trial catalogue, copied from `goods` and `shelves` in docs/round-38/board.html. The tests compare
 * the two. Ids are the study's, so recorded results stay comparable. How each item works is in
 * `src/engine/powers.ts`, and docs/greybox-stage-4/items.md lists what is finished.
 */
export type ItemId = number;

/** Active items are used on purpose. Passive ones work by themselves, and reactive ones answer something. */
export type ItemType = 'active' | 'passive' | 'reactive';

export interface ItemInfo {
  id: ItemId;
  name: string;
  type: ItemType;
  price: number;
  text: string;
}

const CATALOGUE: [string, ItemType, number, string][] = [
  ['Stride', 'active', 4, 'Add 2 to this roll.'],
  ['Second Chance', 'active', 5, 'Replace your roll with a fresh one.'],
  ['Shield', 'reactive', 5, 'Cancel an item attack on you.'],
  ['Brakes', 'active', 3, 'Take 1 off this roll. You always move at least 1.'],
  ['Double Dice', 'active', 8, 'Add a second die to this roll.'],
  ['Pace Setter', 'active', 8, 'Set the die to exactly 4.'],
  ['Relay Baton', 'active', 9, 'Your other pawn gets +4 on its next roll.'],
  ['Perfect Six', 'active', 13, 'Set the die to exactly 6.'],
  ['Dead Weight', 'active', 5, 'Take 2 off a rival’s next roll. They always move at least 1.'],
  ['Heist Contract', 'active', 15, 'Take up to 8 coins from a rival, or pay 15 more to try to steal a star.'],
  ['Detour', 'active', 8, 'You choose a rival’s road at their next fork.'],
  ['Tripwire', 'active', 9, 'A rival’s next roll is a random 1, 2 or 3.'],
  ['Bag Snatch', 'active', 12, 'Take one random item from a rival’s bag.'],
  ['Rain Boots', 'passive', 4, 'The next Red space you land on costs nothing.'],
  ['Loyalty Card', 'passive', 3, 'Your next purchase costs 4 coins less.'],
  ['Safety Net', 'reactive', 7, 'Get back half of a coin loss at the casino, rounded down.'],
  ['Payday', 'passive', 7, 'The next Blue space you land on pays 6 more coins.'],
  ['Remote Lever', 'active', 13, 'Pull a lever from anywhere. It locks for the round.'],
  ['Star Compass', 'active', 9, 'Your team sees where the next star will appear.'],
  ['Portal', 'active', 11, 'Jump to your other pawn. The space there has no effect.'],
  ['Loaded Dice', 'active', 15, 'Choose any roll from 1 to 6.'],
  ['Counterfeit Coin', 'reactive', 10, 'Try to buy a star for half price. If you are caught, you pay up to 5 coins and miss it.'],
  ['Reverse Gear', 'active', 8, 'Walk this roll backwards along your own path.'],
  ['Sabotaged Lever', 'active', 10, 'Trap a lever. The next team to pull it loses 5 coins.'],
  ['Insurance Policy', 'reactive', 14, 'Keep a star that a Heist, Duel or Star Challenge would take.'],
  ['Time Capsule', 'active', 5, 'Put 5 coins away. Get 15 back four rounds later.'],
  ['Switcheroo', 'active', 16, 'Swap places with any other pawn. The space there has no effect.'],
  ['Gust', 'active', 8, 'Push a rival 2 to 6 steps back along their own path.'],
  ['Star Signal', 'active', 17, 'Move the star somewhere far away. Its price and the next star stay the same.'],
  ['Star Challenge', 'active', 18, 'Challenge a rival for one star. Both teams must have one.'],
];

export const ITEMS: readonly ItemInfo[] = CATALOGUE.map(([name, type, price, text], id) => ({ id, name, type, price, text }));

/** Names for the ids the rules refer to. */
export const ITEM = {
  stride: 0,
  secondChance: 1,
  shield: 2,
  brakes: 3,
  doubleDice: 4,
  paceSetter: 5,
  relayBaton: 6,
  perfectSix: 7,
  deadWeight: 8,
  heist: 9,
  detour: 10,
  tripwire: 11,
  bagSnatch: 12,
  rainBoots: 13,
  loyaltyCard: 14,
  safetyNet: 15,
  payday: 16,
  remoteLever: 17,
  starCompass: 18,
  portal: 19,
  loadedDice: 20,
  counterfeit: 21,
  reverseGear: 22,
  sabotage: 23,
  insurance: 24,
  timeCapsule: 25,
  switcheroo: 26,
  gust: 27,
  starSignal: 28,
  starChallenge: 29,
} as const;

export type ShopId = 'westShop' | 'eastShop' | 'southShop';
export const SHOPS: readonly ShopId[] = ['westShop', 'eastShop', 'southShop'];
/** Where a team can buy: a shop, or the market that a regional Event opens for a while. */
export type Counter = ShopId | 'market';
/** The market sells what is on the West shop's shelf (Q394 A). */
export const shelfOf = (counter: Counter): ShopId => (counter === 'market' ? 'westShop' : counter);
export const SHOP_THEMES: Record<ShopId, string> = { westShop: 'Movement', eastShop: 'Interference', southShop: 'Economy and support' };

/** Sold everywhere, without limit. */
export const COMMON_ITEMS: readonly ItemId[] = [0, 1, 2];
/** Each shop's own shelf: three early items, then three for the middle of the match and three late ones. */
export const SHELVES: Record<ShopId, readonly ItemId[]> = {
  westShop: [3, 4, 22, 5, 6, 19, 7, 20, 26],
  eastShop: [8, 11, 27, 10, 12, 23, 9, 28, 29],
  southShop: [13, 14, 16, 15, 18, 25, 17, 21, 24],
};
export const TIER_SIZE = 3;

/** 0 early, 1 middle, 2 late. Null for the common items. */
export function tierOf(id: ItemId): 0 | 1 | 2 | null {
  const shelf = Object.values(SHELVES).find((s) => s.includes(id));
  return shelf ? (Math.floor(shelf.indexOf(id) / TIER_SIZE) as 0 | 1 | 2) : null;
}
/** Late items. Anyone getting one is announced, even when it was free. */
export const isPowerful = (id: ItemId): boolean => tierOf(id) === 2;

export const ITEM_RULES = {
  bagSize: 3,
  /** Rounds between new shelves. */
  refreshRounds: 4,
  /** Copies of an ordinary shop item, and of a late one. */
  copies: 2,
  lateCopies: 1,
  couponCoins: 4,
  /** Free draws favour late items this much more for a team at least `behindStars` behind the leader. */
  behindBoost: 1.5,
  behindStars: 2,
  /** How long a defender has. Doing nothing keeps the item. */
  defendMs: 5_000,
  paydayCoins: 6,
  heistCoins: 8,
  heistFee: 15,
  sabotageCoins: 5,
  capsuleDeposit: 5,
  capsulePays: 15,
  /** Rounds from burying a Time Capsule to opening it. */
  capsuleRounds: 4,
  counterfeitRisk: 0.25,
  counterfeitFine: 5,
  /** Star Signal moves the star at least this many steps away, both ways along the arrows. */
  signalSteps: 12,
};
