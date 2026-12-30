import type { Bet } from './betting';
import type { LeverId, SpaceId, SpaceKind } from './board';
import type { BossCard, OpenCard, Penalty, Toss } from './boss';
import type { CasinoGame } from './casino';
import type { Deal, Exchange, ReelName } from './chance';
import type { Contest, Side, StakeKind } from './encounters';
import type { Fortune, Luck, WhyNot } from './fortune';
import type { Counter, ItemId } from './items';
import type { LastingEvent, Region, RegionEffect, RegionEvent } from './regions';
import type { Trick } from './trickster';
import type { PlayerId } from './types';

/**
 * What has happened in the current turn, in order. The rules settle a whole move at once and publish it as
 * these events; the TV and phones then play them back at a watchable speed. Everything here is public, so an
 * event may only name the queued star once it has been revealed, and an item only when the rules announce it.
 */
export type TurnEvent =
  /**
   * `total` is the steps to walk: the die, plus `bonus`, no more than three if `capped`. `item` changed an earlier roll.
   * `taken` steps are already off it, because a rival won them in a Duel, or `lent` to the team's own other pawn. `slowed`
   * says the cap comes from a Boss Auction or the Unlucky wheel, which leaves the die as it fell. `again` is the extra
   * roll that the Lucky wheel gave.
   */
  | { type: 'roll'; face: number; bonus: number; capped: boolean; total: number; item: ItemId | null; taken?: number; lent?: boolean; slowed?: boolean; again?: boolean }
  | { type: 'route'; to: SpaceId }
  | { type: 'step'; to: SpaceId }
  /** One step backwards with Reverse Gear, or because of the Trickster. */
  | { type: 'back'; to: SpaceId }
  /**
   * `coins` is what the team really gained or lost, after doubling and never going below zero. `item` is the
   * Payday or Rain Boots it used up.
   */
  | { type: 'land'; space: SpaceId; kind: SpaceKind; coins: number; item: ItemId | null }
  /** `team` is who pulled it, if that isn't the team whose turn it is. */
  | { type: 'lever'; lever: LeverId; pulled: boolean; team?: number }
  /** `short` means the team couldn't afford it. */
  | { type: 'star'; result: 'passed' | 'short'; price: number }
  /** `site` and `nextPrice` describe the star that is for sale now. `fake` was half price with a Counterfeit Coin. */
  | { type: 'star'; result: 'bought'; price: number; site: SpaceId; nextPrice: number; fake: boolean }
  /** A Counterfeit Coin was noticed. The fine is a `coins` event. */
  | { type: 'star'; result: 'caught'; price: number }
  /** The queued star came into view. */
  | { type: 'preview'; site: SpaceId }
  /** Passing a shop. `open` is false when there is nothing the team can buy, or when it has to miss this one (`missed`). */
  | { type: 'shop'; shop: Counter; open: boolean; missed?: boolean }
  | { type: 'buy'; item: ItemId; price: number }
  /** A free item. Named only if it is a powerful one. */
  | { type: 'gain'; item: ItemId | null }
  /** `pawn` or `team` is who it is aimed at, if anyone. Setting a trap isn't an event, because it is a secret (Q373). */
  | { type: 'use'; item: ItemId; pawn: number | null; team: number | null }
  /** A defender stopped what was coming. */
  | { type: 'block'; team: number; item: ItemId }
  | { type: 'trap'; lever: LeverId }
  /** Coins that moved for another reason than the ones above. `why` is what was behind it. */
  | { type: 'coins'; why: Cause; changes: { team: number; coins: number }[] }
  /** Stars that came, went or changed hands without being bought. */
  | { type: 'stars'; why: Cause; changes: { team: number; stars: number }[] }
  /** The outcome of a contest that has no game yet, so it was made up. `won` is whether the attacker won it. `players` lists who played a Star Challenge. */
  | { type: 'contest'; item: ItemId; team: number; rival: number; won: boolean; players: PlayerId[] }
  /** An item changed bags. Named only if it is a powerful one. */
  | { type: 'snatch'; from: number; to: number; item: ItemId | null }
  /** Pawns moved without walking. `path` is how a Gust pushed one back. Without an item, a Duel was won, or `by` says whose doing it was. */
  | { type: 'warp'; item: ItemId | null; moves: { pawn: number; to: SpaceId }[]; path: SpaceId[]; by?: Mover }
  /** The star that is for sale moved. */
  | { type: 'signal'; site: SpaceId }
  /** Going into the casino, coming out, or having to walk past because there is nothing to bet with. */
  | { type: 'casino'; what: 'enter' | 'leave' | 'shut'; team: number; credit: boolean }
  /** The game this visit is about, drawn once the team had committed itself. */
  | { type: 'casinoGame'; team: number; game: CasinoGame }
  /** This visit may bet a star instead of coins. */
  | { type: 'invite'; team: number }
  /** A coin wager and what it came to: `coins` is the profit, the loss, or 0 if the stake came back. Simulated. */
  | { type: 'wager'; team: number; game: CasinoGame; stake: number; coins: number; credit: boolean }
  /** One of three vaults was opened without anyone knowing what is in it. With the prize inside, the wager is lost. */
  | { type: 'opened'; team: number; vault: number; prize: boolean }
  /** A star wager is over. Vaults count from 0. */
  | { type: 'starWager'; team: number; vaults: number; picked: number; prize: number; stars: number }
  /** A Safety Net gave back part of the last wager. `pawn` carried it, if that isn't the one whose turn it is. */
  | { type: 'refund'; team: number; coins: number; pawn?: number }
  /** A free casino ticket was played for `stake` coins of the bank's. Simulated. */
  | { type: 'ticket'; team: number; stake: number; coins: number }
  /**
   * Duels and Solo challenges, step by step. Each shows the contest as it stood at that moment, so nothing in it runs
   * ahead of what the screens have shown. A Duel begins with the rivals to choose from.
   */
  | { type: 'duel'; contest: Contest; rivals: Side[] }
  /** The rival is settled: picked, `spun`, or the only one there was. */
  | { type: 'rival'; contest: Contest; rivals: Side[]; how: 'picked' | 'spun' | 'only' }
  | { type: 'stake'; contest: Contest }
  /** A raise was proposed, and then answered. */
  | { type: 'raise'; contest: Contest }
  | { type: 'reply'; contest: Contest }
  /** What a Solo challenge pays. `hard` says there is a hard version to choose. */
  | { type: 'solo'; contest: Contest; hard: boolean }
  /** Who plays, and for what, is final. Nothing has been drawn yet. */
  | { type: 'ready'; contest: Contest }
  /** Betting has closed, and this is every bet that was made. Nothing has been drawn yet. */
  | { type: 'bets'; contest: Contest; bets: Bet[] }
  /** Simulated. */
  | { type: 'outcome'; contest: Contest }
  /** Those bets are settled. `changes` is what each team gained or lost on all of its bets together. */
  | { type: 'betsSettled'; contest: Contest; bets: Bet[]; changes: { team: number; coins: number }[] }
  /** The winner left the prize. */
  | { type: 'left'; team: number; what: StakeKind }
  /** Up to three steps of the next roll of pawn `from` will go to pawn `to`. */
  | { type: 'drain'; from: number; to: number }
  /** They have: `steps` of them now wait for the next roll of pawn `to`. */
  | { type: 'drained'; from: number; to: number; steps: number }
  /** What waits for this pawn's next roll. Below zero, it takes steps off. */
  | { type: 'steps'; pawn: number; steps: number }
  /** The Boss dealt this many hidden cards. */
  | { type: 'boss'; cards: number }
  /** One was picked, and another opened blind. */
  | { type: 'bossShown'; cards: number; picked: number; shown: OpenCard }
  /** The decision is final and all cards are open. `first` is the one that was picked before that. */
  | { type: 'bossCard'; faces: BossCard[]; first: number; picked: number }
  /** Who got through. Simulated. */
  | { type: 'survival'; teams: { team: number; through: boolean }[] }
  /** The star costs `price` through turn `until`, unless someone buys it. */
  | { type: 'surge'; until: number; price: number }
  /** These teams are marked through turn `until`. */
  | { type: 'bounty'; marked: number[]; until: number }
  | { type: 'donation'; from: number; to: number; percent: number }
  /** Each of these pawns lost an item for good. Which one is only its team's business. */
  | { type: 'purge'; pawns: number[] }
  /** A Boss Auction begins. */
  | { type: 'auction' }
  /** Every bid at once, by team. */
  | { type: 'bids'; bids: number[] }
  | { type: 'tosses'; tosses: Toss[]; loser: number }
  /** What the lowest bidder gets. `fine` is what it pays instead, if the penalty has nothing to take. */
  | { type: 'penalty'; team: number; penalty: Penalty; fine: number | null }
  /** The next rolls of these pawns are capped. */
  | { type: 'slowed'; pawns: number[] }
  | { type: 'missShop'; team: number }
  /** Where the Trickster's wheel stopped, and what happens. They differ when the first was impossible, and without `got` nothing in that group was possible. */
  | { type: 'trickster'; spun: Trick; got: Trick | null }
  | { type: 'backwards'; pawn: number }
  /** Bags changed by a swap or a gift between teams. `items` is by how many. Only powerful items are named. */
  | { type: 'bags'; whole: boolean; changes: { pawn: number; items: number }[]; named: { pawn: number; item: ItemId }[]; pawns: [number, number][] }
  /** A pawn landed on Chance. */
  | { type: 'chance'; deal: Deal }
  /** A reel was stopped, or had only one entry. */
  | { type: 'reel'; reel: ReelName; deal: Deal }
  | { type: 'nominated'; deal: Deal }
  /** What the two teams really exchange, if that isn't what the reel said, or null if nothing is possible. */
  | { type: 'exchange'; deal: Deal; got: Exchange | null }
  /** It had nothing to work on. */
  | { type: 'fizzle'; card: BossCard }
  /** Where a Lucky or Unlucky wheel stopped. With `why` that can't happen, so coins change hands instead (Q391 A). */
  | { type: 'fortune'; luck: Luck; spun: Fortune; why: WhyNot | null }
  /** Everything at this team's next shop costs this much more or less. 0 means that two opposite changes cancelled out. */
  | { type: 'shopChange'; team: number; coins: number }
  /**
   * Which Event it was. If the wheel first stopped on one that can't matter any more, `spun` is that one. Without `got`
   * none of the region's could. `effect` is what runs from now on, and `dropped` what it pushed out.
   */
  | { type: 'region'; region: Region; spun: RegionEvent; got: RegionEvent | null; effect: RegionEffect | null; dropped: LastingEvent | null }
  /** Everyone on the platform has these steps waiting for the next roll. */
  | { type: 'boosted'; pawns: number[]; steps: number }
  /** A toll or the path trap, with what the team really paid. The trap is gone after it. `to` is the team that gets it, or the bank. */
  | { type: 'charge'; kind: 'toll' | 'trap'; team: number; to: number | null; coins: number };

/** Whose doing it is that pawns move without walking. */
export type Mover = 'boss' | 'trickster' | 'walkway';

/** What moved coins or stars: an item, a contest or a space. */
export type Cause = ItemId | 'duel' | 'solo' | 'boss' | 'bounty' | 'auction' | 'trickster' | 'chance' | Luck | 'event';

/** How long an event stays on screen. The rules use it too, so the end-of-turn countdown starts once the pawn has stopped. */
export function eventMs(event: TurnEvent): number {
  switch (event.type) {
    case 'roll':
      return event.item === null && !event.bonus && !event.capped && !event.taken ? 1100 : 1700;
    case 'step':
    case 'back':
      return 420;
    case 'route':
      return 350;
    case 'land':
      return event.item === null ? 900 : 1700;
    case 'lever':
      return event.pulled ? 1800 : 500;
    case 'preview':
      return 1400;
    case 'star':
      return { bought: 2200, caught: 2000, short: 1400, passed: 500 }[event.result];
    case 'shop':
      return 1000;
    case 'casino':
      return event.what === 'leave' ? 700 : 1500;
    case 'opened':
      return 1900;
    case 'casinoGame':
      return 1800;
    case 'invite':
    case 'refund':
      return 2000;
    case 'wager':
    case 'starWager':
    case 'ticket':
      return 2600;
    case 'trap':
      return 1500;
    case 'coins':
      // Longer when there are more teams to read.
      return 1500 + 250 * Math.max(0, event.changes.length - 2);
    case 'buy':
    case 'gain':
    case 'use':
    case 'block':
    case 'snatch':
    case 'warp':
    case 'signal':
      return 1900;
    case 'contest':
    case 'stars':
    case 'drain':
    case 'drained':
    case 'steps':
    case 'raise':
    case 'reply':
    case 'stake':
      return 2200;
    case 'duel':
    case 'solo':
    case 'ready':
    case 'outcome':
      return 2800;
    case 'rival':
      // A spin needs time to run past every rival.
      return event.how === 'spun' ? 3400 : 2400;
    case 'left':
    case 'fizzle':
      return 1400;
    case 'boss':
    case 'chance':
    case 'auction':
    case 'reel':
      return 1800;
    case 'boosted':
    case 'charge':
    case 'shopChange':
    case 'nominated':
    case 'slowed':
    case 'missShop':
    case 'backwards':
    case 'purge':
      return 2000;
    case 'bossShown':
    case 'surge':
    case 'bounty':
    case 'donation':
    case 'bags':
    case 'exchange':
    case 'penalty':
      return 2600;
    case 'bossCard':
    case 'survival':
      return 3400;
    case 'trickster':
      // The wheel has to turn before it stops, and once more if it lands on something impossible.
      return event.got === event.spun ? 4000 : 5200;
    case 'fortune':
      // What can't happen needs a moment longer, to say why.
      return event.why === null ? 4000 : 5600;
    case 'region':
      return event.got === event.spun ? 4400 : 5600;
    case 'bids':
      return 2000 + 200 * event.bids.length;
    case 'tosses':
      // A tie can take any number of tosses. After a few, they go by faster.
      return 1000 + 1200 * Math.min(4, event.tosses.length) + 300 * Math.max(0, Math.min(8, event.tosses.length - 4));
    case 'bets':
    case 'betsSettled':
      // Longer when there are more names to read.
      return 2200 + 300 * event.bets.length;
  }
}

/** Extra time after the last event, so a screen that hears about it a little late still shows all of it. */
export const SETTLE_MS = 250;

/** How long a screen needs to show all of these, and nothing if there are none. */
export const playbackMs = (events: readonly TurnEvent[]): number => (events.length ? events.reduce((ms, e) => ms + eventMs(e), SETTLE_MS) : 0);

/** How far through a regional Event the first one is settled, and the one that really happens, if that is another. */
export const EVENT_STOPS = { once: 0.45, again: 0.35, second: 0.7 };
/** Whether an Event has been settled as far as the screens have come. */
export const eventSettled = ({ spun, got }: Extract<TurnEvent, { type: 'region' }>, progress: number): boolean => progress >= (got === spun ? EVENT_STOPS.once : EVENT_STOPS.second);
