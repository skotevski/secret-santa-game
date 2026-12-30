import type { SpaceId } from './board/spaces';

/** The three regional Events: what each can do, where, and for how long. The amounts and times are approved trial values (Q219, Q393 A). */

export const REGION_RULES = {
  /** Effects that can run side by side in one region. One more pushes out the oldest. */
  slots: 2,
  /** What a rival pays at the toll gate each time, and once in the path trap. */
  toll: 3,
  trap: 4,
  /** What the market takes off every price, and the least that anything costs there. */
  marketOff: 3,
  marketLeast: 1,
  boost: 2,
  shared: 12,
};

export type Region = 'east' | 'west' | 'hub';
/** The Event space of each region. */
export const EVENT_SPACES: Record<Region, SpaceId> = { east: 'C', west: 'p19', hub: 'north' };
export const regionOf = (space: SpaceId): Region => (Object.keys(EVENT_SPACES) as Region[]).find((r) => EVENT_SPACES[r] === space)!;
export const REGION_NAMES: Record<Region, string> = { east: 'the fork before the centre', west: 'the west road', hub: 'the centre platform' };

/** The fork that the eastern Events change: its way west, and the way that the express route adds. */
export const GATE = { from: 'p58', to: 'G', express: 'E' } as const;
/** The market opens just before this space. */
export const MARKET_AT: SpaceId = 'b';
export const TRAP_AT: SpaceId = 'p21';
export const LUCKY_STRETCH: readonly SpaceId[] = ['b', 'p21'];

/** `rounds` counts trips around the table. Those without it happen at once and take no slot. Every Event of a region is as likely as any other. */
export const EVENTS = {
  express: { region: 'east', rounds: 2, name: 'Express route', text: 'A new road east opens at the fork before the centre.' },
  closed: { region: 'east', rounds: 2, name: 'Gate closed', text: 'The road straight on west is shut at the fork before the centre. The way over the platform stays open.' },
  toll: { region: 'east', rounds: 6, name: 'Toll gate', text: 'Rivals pay this team up to 3 coins each time they take the road straight on west.' },
  market: { region: 'west', rounds: 2, name: 'Market day', text: 'A stall opens before the west shop. One item each time you pass, 3 coins cheaper.' },
  lucky: { region: 'west', rounds: 4, name: 'Lucky stretch', text: 'Two Blue spaces before the west shop are Lucky for everyone.' },
  trap: { region: 'west', rounds: 4, name: 'Path trap', text: 'The first rival to step on it loses up to 4 coins.' },
  walkway: { region: 'hub', rounds: 0, name: 'Moving walkway', text: 'Every pawn on the platform moves one step on. The space there does nothing.' },
  boost: { region: 'hub', rounds: 0, name: 'Platform boost', text: 'Every pawn on the platform gets +2 on its next roll.' },
  shared: { region: 'hub', rounds: 0, name: 'Shared prize', text: 'The teams on the platform share 12 coins from the bank.' },
} as const satisfies Record<string, { region: Region; rounds: number; name: string; text: string }>;
export type RegionEvent = keyof typeof EVENTS;
export type LastingEvent = 'express' | 'closed' | 'toll' | 'market' | 'lucky' | 'trap';
export const eventsOf = (region: Region): RegionEvent[] => (Object.keys(EVENTS) as RegionEvent[]).filter((e) => EVENTS[e].region === region);

/** One that is running. It belongs to `team`, and lasts through turn `until`. */
export interface RegionEffect {
  kind: LastingEvent;
  team: number;
  until: number;
}

/** What runs once this one has begun, oldest first. The same kind starts afresh, and the oldest of its region has to go if there are too many. */
export function withEffect(effects: readonly RegionEffect[], added: RegionEffect): RegionEffect[] {
  const { region } = EVENTS[added.kind];
  const kept = effects.filter((e) => e.kind !== added.kind);
  const near = kept.filter((e) => EVENTS[e.kind].region === region);
  const out = near.length >= REGION_RULES.slots ? near[0] : null;
  return [...kept.filter((e) => e !== out), added];
}

type Effects = { effects: readonly RegionEffect[] };
export const effectOn = ({ effects }: Effects, kind: LastingEvent): RegionEffect | undefined => effects.find((e) => e.kind === kind);

/** What a pawn of this team would run into on this step. Only for steps along the arrows. A closed gate has no toll. */
export function chargeOn(board: Effects, from: SpaceId, to: SpaceId, team: number): { kind: 'toll' | 'trap'; to: number | null; coins: number } | null {
  const [toll, trap] = [effectOn(board, 'toll'), effectOn(board, 'trap')];
  if (to === TRAP_AT && trap && trap.team !== team) return { kind: 'trap', to: null, coins: REGION_RULES.trap };
  if (from === GATE.from && to === GATE.to && toll && toll.team !== team && !effectOn(board, 'closed')) return { kind: 'toll', to: toll.team, coins: REGION_RULES.toll };
  return null;
}

/** The first rival uses the trap up. */
export const withoutTrap = <B extends Effects>(board: B): B => ({ ...board, effects: board.effects.filter((e) => e.kind !== 'trap') });
