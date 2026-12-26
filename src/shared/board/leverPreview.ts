import type { LeverId, SpaceId } from './spaces';
import { afterPull, distancesTo, platformTracks, type BoardState } from './topology';

export interface LeverPreview {
  /** Each way through that the lever changes, as it is now and as it would be. */
  ways: { name: string; now: string; pulled: string }[];
  /** Steps to the star along the arrows for each pawn, in the order given. */
  pawns: { now: number; pulled: number }[];
}

/**
 * What pulling a lever would change, worked out from what everyone can already see. It only compares the two
 * boards as they are at this moment, and never says which is better. Pawns and stars on the platform ride along
 * with it, so their own space stays the same.
 */
export function leverPreview(board: BoardState, lever: LeverId, star: SpaceId, pawns: readonly SpaceId[]): LeverPreview {
  const after = afterPull(board, lever);
  const [now, pulled] = [waysThrough(board, lever), waysThrough(after, lever)];
  return {
    ways: now.map((way, i) => ({ name: way.name, now: way.to, pulled: pulled[i].to })),
    pawns: pawns.map((at) => ({ now: distancesTo(board, star)[at], pulled: distancesTo(after, star)[at] })),
  };
}

function waysThrough({ quarter, bridgeReversed }: BoardState, lever: LeverId): { name: string; to: string }[] {
  if (lever === 'bridge') return [{ name: 'West bridge', to: bridgeReversed ? 'Runs up' : 'Runs down' }];
  const tracks = platformTracks(quarter);
  // A track ends on the rim space that the next road out begins with: G is north of the platform and E south.
  const exit = (rim: SpaceId) => (tracks.some((t) => t[0] === rim && t[1] === 'G') ? 'Out north' : 'Out south');
  return [
    { name: 'In from west', to: exit(tracks[0].at(-1)!) },
    { name: 'In from east', to: exit(tracks[1].at(-1)!) },
  ];
}
