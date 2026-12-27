import type { LeverId, SpaceId, SpaceKind } from './board';
import type { ItemId, ShopId } from './items';

/**
 * What has happened in the current turn, in order. The rules settle a whole move at once and publish it as
 * these events; the TV and phones then play them back at a watchable speed. Everything here is public, so an
 * event may only name the queued star once it has been revealed, and an item only when the rules announce it.
 */
export type TurnEvent =
  /** `total` is the steps to walk: the die, plus `bonus`, no more than three if `capped`. `item` changed an earlier roll. */
  | { type: 'roll'; face: number; bonus: number; capped: boolean; total: number; item: ItemId | null }
  | { type: 'route'; to: SpaceId }
  | { type: 'step'; to: SpaceId }
  /** One step backwards with Reverse Gear. */
  | { type: 'back'; to: SpaceId }
  /**
   * `coins` is what the team really gained or lost, after doubling and never going below zero. `item` is the
   * Payday or Rain Boots it used up.
   */
  | { type: 'land'; space: SpaceId; kind: SpaceKind; coins: number; item: ItemId | null }
  | { type: 'lever'; lever: LeverId; pulled: boolean }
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
  /** Coins that moved for another reason than the ones above. `why` is the item behind it. */
  | { type: 'coins'; why: ItemId; changes: { team: number; coins: number }[] }
  /** Stars that changed hands because of an item. */
  | { type: 'stars'; why: ItemId; changes: { team: number; stars: number }[] }
  /** The outcome of a contest that has no game yet, so it was made up. `won` is whether the attacker won it. */
  | { type: 'contest'; item: ItemId; team: number; rival: number; won: boolean }
  /** An item changed bags. Named only if it is a powerful one. */
  | { type: 'snatch'; from: number; to: number; item: ItemId | null }
  /** Pawns moved without walking. `path` is how a Gust pushed one back. */
  | { type: 'warp'; item: ItemId; moves: { pawn: number; to: SpaceId }[]; path: SpaceId[] }
  /** Star Signal moved the star that is for sale. */
  | { type: 'signal'; site: SpaceId };

/** How long an event stays on screen. The rules use it too, so the end-of-turn countdown starts once the pawn has stopped. */
export function eventMs(event: TurnEvent): number {
  switch (event.type) {
    case 'roll':
      return event.item === null && !event.bonus && !event.capped ? 1100 : 1700;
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
      return 2200;
  }
}

/** Extra time after the last event, so a screen that hears about it a little late still shows all of it. */
export const SETTLE_MS = 250;

/** How long a screen needs to show all of these, and nothing if there are none. */
export const playbackMs = (events: readonly TurnEvent[]): number => (events.length ? events.reduce((ms, e) => ms + eventMs(e), SETTLE_MS) : 0);
