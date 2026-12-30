import { afterPull, exitsFrom, initialBoard, leverAt, SPACES, stopsNow, type BoardState, type LeverId, type SpaceId } from '../../shared/board';
import type { Counter } from '../../shared/items';
import { chargeOn, withoutTrap } from '../../shared/regions';

/** One step that a walk could take next. */
export interface NextStep {
  to: SpaceId;
  /** The shop or market beside this step, which is visited before it. */
  shop: Counter | null;
  /** The most that a toll or the path trap takes from the team on this step. */
  charge: number;
  /** The open lever on that space. */
  lever: LeverId | null;
  /** The board afterwards, with that lever left alone and then pulled. */
  boards: BoardState[];
}

/** Every step a pawn of this team could take from a space. It only needs the public board, so nothing hidden can show through. */
export const stepsFrom = (board: BoardState, at: SpaceId, team: number): NextStep[] =>
  exitsFrom(board, at).map((to) => {
    const found = leverAt(to);
    const lever = found && !board.locked.includes(found) ? found : null;
    const stop = stopsNow(board).find((x) => x.id !== 'casino' && x.from === at && x.to === to);
    const charge = chargeOn(board, at, to, team);
    const after = charge?.kind === 'trap' ? withoutTrap(board) : board;
    return {
      to,
      shop: (stop?.id as Counter | undefined) ?? null,
      charge: charge?.coins ?? 0,
      lever,
      boards: lever ? [after, afterPull(after, lever)] : [after],
    };
  });

/** Every way the levers can stand, with the express route open. A shut gate or a missing road only makes a way longer. */
const ANY_BOARD = [0, 1, 2, 3].flatMap((quarter) => [false, true].map((bridgeReversed): BoardState => ({ ...initialBoard(), quarter, bridgeReversed, effects: [{ kind: 'express', team: 0, until: 0 }] })));

/**
 * The fewest steps from every space to this one, if levers could stand any way at each step and an Event could open its
 * road. Real walks can only take longer. From the space itself that is no step at all, or with `again` a whole lap.
 */
export function fewestSteps(to: SpaceId, again = false): Record<SpaceId, number> {
  const steps: Record<SpaceId, number> = { [to]: 0 };
  for (let n = 0, found = [to]; found.length; n++) {
    found = SPACES.filter((at) => steps[at] === undefined && ANY_BOARD.some((board) => exitsFrom(board, at).some((next) => steps[next] === n)));
    for (const at of found) steps[at] = n + 1;
  }
  if (again) steps[to] = 1 + Math.min(...ANY_BOARD.flatMap((board) => exitsFrom(board, to).map((next) => steps[next])));
  return steps;
}

/** The fewest steps from a space to any of these, always taking at least one. */
export function stepsToAny(spaces: SpaceId[]): (space: SpaceId) => number {
  const each = spaces.map((space) => fewestSteps(space, true));
  return (space) => Math.min(...each.map((steps) => steps[space]));
}
