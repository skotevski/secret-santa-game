import { RULES, type Rules } from '../src/shared/config';

/**
 * The move-animation hold off (see `RULES.diceAnimMs` and friends), for tests that roll and end a turn
 * in the same instant and aren't about the hold itself.
 */
export const NO_ANIM: Partial<Rules> = { diceAnimMs: 0, hopAnimMs: 0, landingAnimMs: 0, starMoveAnimMs: 0 };
export const INSTANT_RULES: Rules = { ...RULES, ...NO_ANIM };
