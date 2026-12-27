import { afterPull, exitsFrom, leverAt, STOPS, type BoardState, type LeverId, type SpaceId } from '../../shared/board';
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
