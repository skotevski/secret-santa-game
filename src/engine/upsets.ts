import { kindNow, kindOf, SPACES, type BoardState, type SpaceId } from '../shared/board';
import { EVENT_SPACES, LUCKY_STRETCH, type Region } from '../shared/regions';
import { stepsToAny } from './foundation/reach';

/** The Boss, the Trickster and Chance. Any of them can move pawns, coins, stars or items between teams that do nothing themselves. */
export const isUpset = (space: SpaceId): boolean => ['boss', 'trickster', 'chance'].includes(kindOf(space));

/** The fewest steps from here to one of them. */
export const toUpset = stepsToAny(SPACES.filter(isUpset));

// The wheels and the regional Events (Stage 5E). Which space is Lucky depends on the board.
export const REGIONS = Object.keys(EVENT_SPACES) as Region[];
export const isLucky = (board: BoardState, space: SpaceId): boolean => kindNow(board, space) === 'lucky';
export const isUnlucky = (space: SpaceId): boolean => kindOf(space) === 'unlucky';
export const eventAt = (space: SpaceId): Region | null => REGIONS.find((region) => EVENT_SPACES[region] === space) ?? null;
export const toLucky = stepsToAny(SPACES.filter((space) => kindOf(space) === 'lucky'));
/** To where a Lucky stretch could be. */
export const toStretch = stepsToAny([...LUCKY_STRETCH]);
export const toUnlucky = stepsToAny(SPACES.filter(isUnlucky));
const eventSteps = Object.fromEntries(REGIONS.map((region) => [region, stepsToAny([EVENT_SPACES[region]])])) as Record<Region, (space: SpaceId) => number>;
export const toEvent = (space: SpaceId, region: Region): number => eventSteps[region](space);
