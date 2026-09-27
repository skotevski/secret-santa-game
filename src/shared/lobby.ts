import { lobbyTeams, type Rules } from './config';
import type { TeamId } from './types';

type LobbyPlayer = { teamId: TeamId | null; connected: boolean };

/**
 * Why the host cannot start yet, or null if they can. Shared by the engine and the host screen.
 * Any number of players from `minPlayers` up; teams hold at most `teamSize` (enforced when assigning), so a team of
 * one is fine. Debug mode also allows a single player, a single team and disconnected players.
 */
export function startProblem(players: readonly LobbyPlayer[], rules: Rules, debug: boolean): string | null {
  if (players.length === 0) return 'no_players';
  if (!debug && players.length < rules.minPlayers) return 'not_enough_players';
  if (players.some((p) => !p.teamId)) return 'unassigned_players';
  if (debug) return null;
  if (new Set(players.map((p) => p.teamId)).size < 2) return 'need_two_teams';
  if (players.some((p) => !p.connected)) return 'players_disconnected';
  return null;
}

/**
 * The team the next wheel spin fills: the lobby team with the fewest players, first in order on a tie.
 * From empty teams this goes round-robin: team 1, team 2, … team N, then team 1's second seat, and so on.
 * Null when every team is full.
 */
export function nextSpinTeam(players: readonly LobbyPlayer[], rules: Rules): TeamId | null {
  let best: { id: TeamId; count: number } | null = null;
  for (const t of lobbyTeams(players.length, rules.teamSize)) {
    const count = players.filter((p) => p.teamId === t.id).length;
    if (count < rules.teamSize && (!best || count < best.count)) best = { id: t.id, count };
  }
  return best?.id ?? null;
}
