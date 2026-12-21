import type { Rules } from '../../shared/config';
import type { MinigamePlacement, PlayerId, TeamId } from '../../shared/types';
import type { MinigameOutcome } from './types';

/**
 * The shared minigame rules, applied by the engine to every minigame's per-player scores:
 *
 * - A team's score is the average over its players who took part (a non-null score). A teammate who
 *   didn't take part doesn't drag the team down.
 * - Teams are ranked by that score (`lowerIsBetter` flips the order). Tied teams share a place, and
 *   the next place is skipped (1, 1, 3).
 * - Each team is paid `rules.minigamePayouts[place - 1]` coins (0 past the end of the list).
 * - A team where nobody took part has no score and no place, ranks last, and is paid nothing.
 */
export function scoreMinigame(
  outcome: Pick<MinigameOutcome, 'scores' | 'lowerIsBetter'>,
  players: readonly { id: PlayerId; teamId: TeamId }[],
  teamIds: readonly TeamId[],
  rules: Pick<Rules, 'minigamePayouts'>,
): { placements: MinigamePlacement[]; rewards: Record<TeamId, number> } {
  const teamScore = (teamId: TeamId): number | null => {
    const taken = players
      .filter((p) => p.teamId === teamId)
      .map((p) => outcome.scores[p.id])
      .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
    return taken.length === 0 ? null : taken.reduce((a, b) => a + b, 0) / taken.length;
  };
  const sign = outcome.lowerIsBetter ? 1 : -1;
  const scored = teamIds.map((teamId, order) => ({ teamId, order, score: teamScore(teamId) }));
  const playing = scored.filter((t) => t.score !== null) as { teamId: TeamId; order: number; score: number }[];
  // Best first; equal scores keep the teams' own order so the result is deterministic.
  playing.sort((a, b) => sign * (a.score - b.score) || a.order - b.order);
  const placements: MinigamePlacement[] = playing.map((t) => {
    const place = 1 + playing.filter((o) => sign * (o.score - t.score) < 0).length;
    return { teamId: t.teamId, score: t.score, place, coins: rules.minigamePayouts[place - 1] ?? 0 };
  });
  for (const t of scored) if (t.score === null) placements.push({ teamId: t.teamId, score: null, place: null, coins: 0 });
  const rewards: Record<TeamId, number> = {};
  for (const p of placements) if (p.coins > 0) rewards[p.teamId] = p.coins;
  return { placements, rewards };
}

/** The scoring and payout lines the engine adds under every minigame's own instructions. */
export function sharedMinigameInstructions(rules: Pick<Rules, 'minigamePayouts'>): string[] {
  return [
    `Your team scores the average of its players who take part. A team where nobody takes part gets nothing.`,
    `Coins by place: ${rules.minigamePayouts.map((c, i) => `${ordinal(i + 1)} ${c}`).join(', ')}. Tied teams share a place.`,
  ];
}

function ordinal(n: number): string {
  const s = n % 100 >= 11 && n % 100 <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th');
  return `${n}${s}`;
}
