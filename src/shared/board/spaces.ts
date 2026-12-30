/**
 * The 84 physical spaces of the approved board (irregular 3A layout, Event spacing C, both Solo spaces, Boss at
 * p37). Ids are the ones used by the studies in docs/round-38 and docs/round-39.
 *
 * An id names a physical space, not a place on the map. Six spaces ride on the central platform and keep their
 * id, type and star site when it turns. Pawns and stars are stored by these ids, so they ride along without
 * anything having to move them. `topology.ts` says where each space currently connects.
 */
export type SpaceId = string;

export type SpaceKind = 'blue' | 'red' | 'lucky' | 'unlucky' | 'item' | 'event' | 'duel' | 'chance' | 'boss' | 'trickster' | 'solo';

/** Every space that isn't Blue. */
const SPECIAL: Record<Exclude<SpaceKind, 'blue'>, SpaceId[]> = {
  red: ['p22', 'p26', 'p31', 'p34', 'p39', 'p57', 'p67', 'p74', 'p75', 'p79'],
  lucky: ['p20', 'p23', 'p32', 'p54', 'p66'],
  unlucky: ['p27', 'p40', 'p71'],
  item: ['p35', 'p38', 'p53', 'p56'],
  event: ['C', 'p19', 'north'],
  duel: ['p55', 'p69'],
  chance: ['p25', 'p33'],
  boss: ['p37'],
  trickster: ['p76'],
  solo: ['p50', 'p63'],
};

const kinds = new Map<SpaceId, SpaceKind>();
for (const [kind, ids] of Object.entries(SPECIAL)) for (const id of ids) kinds.set(id, kind as SpaceKind);

/** What a space is on the approved board. A Lucky stretch changes two for a while: see `kindNow` in `topology.ts`. */
export const kindOf = (space: SpaceId): SpaceKind => kinds.get(space) ?? 'blue';

export const START: SpaceId = 'start';

/** Where a star can appear. The order matters: seeded draws index into it. */
export const STAR_SITES: readonly SpaceId[] = ['t0', 't1', 't2', 't3', 't4', 't5', 't6', 't7', 'p60', 'bendW'];
/** The first star is more than six steps from Start, which leaves out t2 and bendW. */
export const OPENING_STAR_SITES: readonly SpaceId[] = STAR_SITES.filter((s) => s !== 't2' && s !== 'bendW');

export type LeverId = 'platform' | 'bridge';
export const LEVERS: Record<LeverId, SpaceId> = { platform: 'p17', bridge: 'p61' };
export const leverAt = (space: SpaceId): LeverId | null =>
  (Object.keys(LEVERS) as LeverId[]).find((id) => LEVERS[id] === space) ?? null;

/** Shops and the casino sit between two spaces, so passing them costs no step. */
export interface Stop {
  id: 'westShop' | 'eastShop' | 'southShop' | 'casino' | 'market';
  from: SpaceId;
  to: SpaceId;
}
export const STOPS: readonly Stop[] = [
  { id: 'westShop', from: 'p21', to: 'p22' },
  { id: 'eastShop', from: 'p54', to: 'p55' },
  { id: 'southShop', from: 'p44', to: 'start' },
  { id: 'casino', from: 'p28', to: 'p29' },
];
