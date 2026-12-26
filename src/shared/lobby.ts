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

/** Tidies a joining player's name, or says why it can't be used. */
export function checkName(
  name: unknown,
  players: readonly { name: string }[],
  maxLength: number,
): { ok: true; name: string } | { ok: false; error: string } {
  const clean = typeof name === 'string' ? name.trim().replace(/\s+/g, ' ') : '';
  if (!clean) return { ok: false, error: 'name_required' };
  if (clean.length > maxLength) return { ok: false, error: 'name_too_long' };
  if (players.some((p) => p.name.toLowerCase() === clean.toLowerCase())) return { ok: false, error: 'name_taken' };
  return { ok: true, name: clean };
}
