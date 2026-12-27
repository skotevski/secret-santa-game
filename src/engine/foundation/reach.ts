import { afterPull, exitsFrom, leverAt, STOPS, type BoardState, type LeverId, type SpaceId } from '../../shared/board';
import { SHOPS, type ShopId } from '../../shared/items';

/** Everything a walk could still meet, by any road it could take. */
export interface Reach {
  /** Spaces it could step on without stopping there. */
  passes: Set<SpaceId>;
  /** Spaces it could end on. */
  ends: Set<SpaceId>;
  /** Levers it could pull. */
  levers: Set<LeverId>;
  shops: Set<ShopId>;
}

/**
 * Follows every road for this many steps, with each open lever on the way both pulled and left alone. It only
 * needs the public board, so nothing hidden can show through what is worked out from it.
 */
export function reach(board: BoardState, from: SpaceId, steps: number): Reach {
  const found: Reach = { passes: new Set(), ends: new Set(), levers: new Set(), shops: new Set() };
  const seen = new Set<string>();
  const walk = (now: BoardState, at: SpaceId, left: number): void => {
    const key = `${at}/${left}/${now.quarter}/${now.bridgeReversed}/${now.locked.length}`;
    if (!left || seen.has(key)) return;
    seen.add(key);
    for (const to of exitsFrom(now, at)) {
      const shop = SHOPS.find((id) => STOPS.some((stop) => stop.id === id && stop.from === at && stop.to === to));
      if (shop) found.shops.add(shop);
      (left > 1 ? found.passes : found.ends).add(to);
      walk(now, to, left - 1);
      const lever = leverAt(to);
      if (!lever || now.locked.includes(lever)) continue;
      found.levers.add(lever);
      walk(afterPull(now, lever), to, left - 1);
    }
  };
  walk(board, from, steps);
  return found;
}
