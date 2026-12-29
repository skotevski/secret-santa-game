import type { Bet } from './betting';
import type { LeverId, SpaceId, SpaceKind } from './board';
import type { CasinoGame } from './casino';
import type { Contest, Side, StakeKind } from './encounters';
import type { ItemId, ShopId } from './items';
import type { PlayerId } from './types';

/**
 * What has happened in the current turn, in order. The rules settle a whole move at once and publish it as
 * these events; the TV and phones then play them back at a watchable speed. Everything here is public, so an
 * event may only name the queued star once it has been revealed, and an item only when the rules announce it.
 */
export type TurnEvent =
  /**
   * `total` is the steps to walk: the die, plus `bonus`, no more than three if `capped`. `item` changed an earlier roll.
   * `taken` steps are already off it, because a rival won them in a Duel.
   */
  | { type: 'roll'; face: number; bonus: number; capped: boolean; total: number; item: ItemId | null; taken?: number }
  | { type: 'route'; to: SpaceId }
  | { type: 'step'; to: SpaceId }
  /** One step backwards with Reverse Gear. */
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
  /** Passing a shop. `open` is false when there is nothing the team can buy. */
  | { type: 'shop'; shop: ShopId; open: boolean }
  | { type: 'buy'; item: ItemId; price: number }
  /** A free item. Named only if it is a powerful one. */
  | { type: 'gain'; item: ItemId | null }
  /** `pawn` or `team` is who it is aimed at, if anyone. Setting a trap isn't an event, because it is a secret (Q373). */
  | { type: 'use'; item: ItemId; pawn: number | null; team: number | null }
  /** A defender stopped what was coming. */
  | { type: 'block'; team: number; item: ItemId }
  | { type: 'trap'; lever: LeverId }
  /** Coins that moved for another reason than the ones above. `why` is the item or contest behind it. */
  | { type: 'coins'; why: Cause; changes: { team: number; coins: number }[] }
  /** Stars that changed hands because of an item or a Duel. */
  | { type: 'stars'; why: Cause; changes: { team: number; stars: number }[] }
  /** The outcome of a contest that has no game yet, so it was made up. `won` is whether the attacker won it. `players` lists who played a Star Challenge. */
  | { type: 'contest'; item: ItemId; team: number; rival: number; won: boolean; players: PlayerId[] }
  /** An item changed bags. Named only if it is a powerful one. */
  | { type: 'snatch'; from: number; to: number; item: ItemId | null }
  /** Pawns moved without walking. `path` is how a Gust pushed one back. Without an item, a Duel was won. */
  | { type: 'warp'; item: ItemId | null; moves: { pawn: number; to: SpaceId }[]; path: SpaceId[] }
  /** Star Signal moved the star that is for sale. */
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
  /** A Solo prize that waits for this pawn's next roll. */
  | { type: 'steps'; pawn: number; steps: number };

/** What moved coins or stars: an item, or a contest. */
export type Cause = ItemId | 'duel' | 'solo';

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
    case 'coins':
      return 1500;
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
      return 1400;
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
