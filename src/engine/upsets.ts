import { kindOf, SPACES, type SpaceId } from '../shared/board';
import { stepsToAny } from './foundation/reach';

/** The Boss, the Trickster and Chance. Any of them can move pawns, coins, stars or items between teams that do nothing themselves. */
export const isUpset = (space: SpaceId): boolean => ['boss', 'trickster', 'chance'].includes(kindOf(space));

/** The fewest steps from here to one of them. */
export const toUpset = stepsToAny(SPACES.filter(isUpset));
