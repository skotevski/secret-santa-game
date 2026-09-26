import type { Rules } from './config';
import type { TeamId } from './types';

/**
 * Why the host cannot start yet, or null if they can. Shared by the engine and the host screen.
 * Debug mode allows any non-zero player count, teams smaller than `teamSize`, and disconnected players.
 */
export function startProblem(
  players: readonly { teamId: TeamId | null; connected: boolean }[],
  rules: Rules,
  debug: boolean,
): string | null {
  if (debug ? players.length === 0 : !rules.allowedPlayerCounts.includes(players.length))
    return debug ? 'no_players' : 'bad_player_count';
  if (players.some((p) => !p.teamId)) return 'unassigned_players';
  if (debug) return null;
  const counts = new Map<TeamId, number>();
  for (const p of players) counts.set(p.teamId!, (counts.get(p.teamId!) ?? 0) + 1);
  if ([...counts.values()].some((c) => c !== rules.teamSize)) return 'incomplete_team';
  if (players.some((p) => !p.connected)) return 'players_disconnected';
  return null;
}
