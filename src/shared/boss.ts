import type { PlayerId } from './types';

/** The Boss and its auction: the approved trial values, and what each device may know. */

export const BOSS_RULES = {
  /** A hand holds three to five cards. */
  leastCards: 3,
  mostCards: 5,
  /** What a team without a star pays instead. */
  robberyCoins: 10,
  /** Q383 A: what each team that fails Survival pays, once. */
  survivalCoins: 8,
  /** Price Surge: the star costs this many times as much, for this many trips around the table (Q253). */
  surgeTimes: 2,
  surgeRounds: 4,
  /** Q384 A: what the bank pays for each contest that a marked team loses, for this many trips around the table. */
  bountyCoins: 10,
  bountyRounds: 2,
  /** The share a forced donation takes, in percent. */
  leastDonation: 20,
  mostDonation: 50,
};

/** TEMPORARY until Stage 6 (Q383 A): how often a team gets through Survival, in percent. Nobody plays anything yet. */
export const SURVIVAL_CHANCE = 50;

/** Every punishment is as likely as any other. The gift comes on 5% of landings. */
export const BOSS_CARDS = {
  redistribute: { name: 'Redistribution', text: 'Every team’s coins are pooled and shared out evenly. Debts stay where they are.' },
  robbery: { name: 'Star Robbery', text: 'The team that landed here loses a star, or up to 10 coins without one.' },
  tax: { name: 'Heavy Tax', text: 'Every team loses half of its coins, rounded down.' },
  survival: { name: 'Survival', text: 'Every team has to get through. Each one that doesn’t pays up to 8 coins.' },
  shuffle: { name: 'Shuffle', text: 'All pawns are mixed up over the spaces they stand on. Those spaces do nothing.' },
  surge: { name: 'Price Surge', text: 'The star costs twice as much for four trips around the table, or until someone buys it.' },
  bounty: { name: 'Bounty', text: 'For two trips around the table, the bank pays 10 coins to whoever beats a marked team in a Duel or Star Challenge.' },
  donation: { name: 'Forced Donation', text: 'The richest team gives part of its coins to the poorest.' },
  purge: { name: 'Inventory Purge', text: 'Every pawn that carries something loses one random item.' },
  auction: { name: 'Boss Auction', text: 'Every team bids in secret. The lowest bid keeps its coins and gets a penalty. All the others pay.' },
  gift: { name: 'Lucky Escape', text: 'A free star! The one on the board stays where it is.' },
} as const;
export type BossCard = keyof typeof BOSS_CARDS;
export const PUNISHMENTS = (Object.keys(BOSS_CARDS) as BossCard[]).filter((card) => card !== 'gift');

/** Decisions in front of the Boss, as everyone may see them. Cards count from 0. */
export type BossDecision =
  /** Pick one of these hidden cards. */
  | { kind: 'bossCard'; cards: number }
  /** Keep it, or take one that is still hidden? `shown` was opened blind, and can't be taken. */
  | { kind: 'bossSwitch'; cards: number; picked: number; shown: OpenCard };
export interface OpenCard {
  at: number;
  card: BossCard;
}

export const AUCTION_RULES = {
  /** How long bids can be changed, counted from when the screens have caught up. */
  windowMs: 15_000,
  /** The warning before it closes. */
  warnMs: 3_000,
  /** The coin penalty, and what stands in for an item, roll or shop that isn't there to lose. */
  fine: 15,
  /** What stands in for a star. */
  starFine: 10,
  /** The most that a capped roll is worth. */
  cap: 3,
};

/** What the lowest bidder may get, with its share in percent. */
export const PENALTIES = {
  coins: { share: 25, name: 'Lose 15 coins', text: 'Up to 15 coins, and never into debt.' },
  half: { share: 20, name: 'Lose half your coins', text: 'Rounded down.' },
  item: { share: 15, name: 'Lose an item', text: 'One random item from either bag.' },
  star: { share: 15, name: 'Lose a star', text: 'Without one, up to 10 coins.' },
  rolls: { share: 10, name: 'Slow pawns', text: 'The next roll of both pawns is worth 3 at most.' },
  shop: { share: 10, name: 'Miss a shop', text: 'The next shop on the way is shut for this team.' },
  nothing: { share: 5, name: 'Nothing at all', text: 'They kept their coins and got away with it!' },
} as const;
export type Penalty = keyof typeof PENALTIES;

/** One toss between everyone who is still tied for the lowest bid. Heads gets away. If all of them show the same, they toss again. */
export interface Toss {
  tied: number[];
  tails: number[];
}

/** The auction as everyone may follow it. It never says who has bid, or that anybody has. */
export interface MatchPublicAuction {
  /** Names this one auction, so a late press can't reach another. */
  id: string;
  /** Milliseconds left, while time stands still because a whole team is disconnected (Q388 A). Otherwise null. */
  left: number | null;
}

/** The auction for one team. */
export interface MatchPrivateAuction {
  id: string;
  /** The team's one bid. Null while nobody has made one, which counts as 0. */
  bid: number | null;
  /** The teammate who set it. */
  by: PlayerId | null;
  /** The most the team can bid. */
  most: number;
}
