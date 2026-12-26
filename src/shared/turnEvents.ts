import type { LeverId, SpaceId, SpaceKind } from './board';

/**
 * What has happened in the current turn, in order. The rules settle a whole move at once and publish it as
 * these events; the TV and phones then play them back at a watchable speed. Everything here is public, so an
 * event may only name the queued star once it has been revealed.
 */
export type TurnEvent =
  | { type: 'roll'; face: number }
  | { type: 'route'; to: SpaceId }
  | { type: 'step'; to: SpaceId }
  /** `coins` is what the team really gained or lost, after doubling and never going below zero. */
  | { type: 'land'; space: SpaceId; kind: SpaceKind; coins: number }
  | { type: 'lever'; lever: LeverId; pulled: boolean }
  /** `short` means the team couldn't afford it. */
  | { type: 'star'; result: 'passed' | 'short'; price: number }
  /** `site` and `nextPrice` describe the star that is for sale now. */
  | { type: 'star'; result: 'bought'; price: number; site: SpaceId; nextPrice: number }
  /** The queued star came into view. */
  | { type: 'preview'; site: SpaceId };

/** How long an event stays on screen. The rules use it too, so the end-of-turn countdown starts once the pawn has stopped. */
export function eventMs(event: TurnEvent): number {
  switch (event.type) {
    case 'roll':
      return 1100;
    case 'step':
      return 420;
    case 'route':
      return 350;
    case 'land':
      return 900;
    case 'lever':
      return event.pulled ? 1800 : 500;
    case 'preview':
      return 1400;
    case 'star':
      return event.result === 'bought' ? 2200 : event.result === 'short' ? 1400 : 500;
  }
}

/** Extra time after the last event, so a screen that hears about it a little late still shows all of it. */
export const SETTLE_MS = 250;

/** How long a screen needs to show all of these, and nothing if there are none. */
export const playbackMs = (events: readonly TurnEvent[]): number => (events.length ? events.reduce((ms, e) => ms + eventMs(e), SETTLE_MS) : 0);
