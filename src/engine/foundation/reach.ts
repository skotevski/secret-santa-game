import { afterPull, exitsFrom, leverAt, SPACES, STOPS, type BoardState, type LeverId, type SpaceId } from '../../shared/board';
import { SHOPS, type ShopId } from '../../shared/items';

/** One step that a walk could take next. */
export interface NextStep {
  to: SpaceId;
  /** The shop beside this step, which is visited before it. */
  shop: ShopId | null;
  /** The open lever on that space. */
  lever: LeverId | null;
  /** The board afterwards, with that lever left alone and then pulled. */
  boards: BoardState[];
}

/** Every step a pawn could take from a space. It only needs the public board, so nothing hidden can show through. */
export const stepsFrom = (board: BoardState, at: SpaceId): NextStep[] =>
  exitsFrom(board, at).map((to) => {
    const found = leverAt(to);
    const lever = found && !board.locked.includes(found) ? found : null;
    return {
      to,
      shop: SHOPS.find((id) => STOPS.some((stop) => stop.id === id && stop.from === at && stop.to === to)) ?? null,
      lever,
      boards: lever ? [board, afterPull(board, lever)] : [board],
    };
  });

/**
 * The fewest steps from every space to this one, if levers could stand any way at each step. Real walks can only take
 * longer. From the space itself that is no step at all, or with `again` a whole lap.
 */
export function fewestSteps(to: SpaceId, again = false): Record<SpaceId, number> {
  const boards = [0, 1, 2, 3].flatMap((quarter) => [false, true].map((bridgeReversed): BoardState => ({ quarter, bridgeReversed, locked: [] })));
  const steps: Record<SpaceId, number> = { [to]: 0 };
  for (let n = 0, found = [to]; found.length; n++) {
    found = SPACES.filter((at) => steps[at] === undefined && boards.some((board) => exitsFrom(board, at).some((next) => steps[next] === n)));
    for (const at of found) steps[at] = n + 1;
  }
  if (again) steps[to] = 1 + Math.min(...boards.flatMap((board) => exitsFrom(board, to).map((next) => steps[next])));
  return steps;
}

/** The fewest steps from a space to any of these, always taking at least one. */
export function stepsToAny(spaces: SpaceId[]): (space: SpaceId) => number {
  const each = spaces.map((space) => fewestSteps(space, true));
  return (space) => Math.min(...each.map((steps) => steps[space]));
}
