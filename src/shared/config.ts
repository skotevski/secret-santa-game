/**
 * Playtest defaults. Every numeric rule lives here so it can be tuned in one place.
 */
export const RULES = {
  boardSize: 12,
  coinSpaces: [3, 6, 9] as number[],
  coinSpaceReward: 3,
  starSpace: 8,
  startingCoins: 10,
  starCost: 10,
  rounds: 3,
  dieSides: 6,
  /** Fewest players for a normal match: enough for two teams. No upper limit. */
  minPlayers: 3,
  /** Most players on one team. A team of one is fine (odd player counts). */
  teamSize: 2,
  minigameWinReward: 5,
  guessMin: 1,
  guessMax: 10,
  missingGuessPenalty: 10,
  /** Tap Frenzy: countdown before taps count, then the live tapping window (both ms). */
  tapFrenzyCountdownMs: 3_000,
  tapFrenzyDurationMs: 10_000,
  /** A tap-rate report above this (taps/second, since the window opened) is clamped, not trusted. */
  tapFrenzyMaxTapsPerSecond: 15,
  maxNameLength: 16,
};

export type Rules = typeof RULES;

export interface TeamDef {
  id: string;
  name: string;
  color: string;
}

export const TEAM_DEFS: readonly TeamDef[] = [
  { id: 'red', name: 'Red', color: '#e5484d' },
  { id: 'blue', name: 'Blue', color: '#3e63dd' },
  { id: 'green', name: 'Green', color: '#30a46c' },
  { id: 'orange', name: 'Orange', color: '#f76b15' },
  { id: 'purple', name: 'Purple', color: '#8e4ec6' },
  { id: 'pink', name: 'Pink', color: '#d6409f' },
  { id: 'teal', name: 'Teal', color: '#12a594' },
  { id: 'yellow', name: 'Yellow', color: '#e2a300' },
  { id: 'brown', name: 'Brown', color: '#a07553' },
  { id: 'navy', name: 'Navy', color: '#1d3a8a' },
  { id: 'lime', name: 'Lime', color: '#5d9b0a' },
  { id: 'gray', name: 'Gray', color: '#6f6e77' },
];

/** The team at `index` (0-based). Past the named teams, teams are numbered and get evenly spread hues. */
export function teamDef(index: number): TeamDef {
  if (index < TEAM_DEFS.length) return TEAM_DEFS[index];
  const n = index + 1;
  return { id: `team-${n}`, name: `Team ${n}`, color: `hsl(${Math.round((index * 137.508) % 360)} 65% 45%)` };
}

/** The team with this id (named or numbered), or null if there is no such team. */
export function teamDefById(id: string): TeamDef | null {
  const named = TEAM_DEFS.find((t) => t.id === id);
  if (named) return named;
  const n = /^team-(\d+)$/.exec(id)?.[1];
  return n && Number(n) > TEAM_DEFS.length ? teamDef(Number(n) - 1) : null;
}

/** How many teams `players` players make: as few as possible with at most `teamSize` per team. */
export function teamCountFor(players: number, teamSize: number): number {
  return Math.ceil(players / teamSize);
}

/** The teams available in the lobby for `players` players. */
export function lobbyTeams(players: number, teamSize: number): TeamDef[] {
  return Array.from({ length: teamCountFor(players, teamSize) }, (_, i) => teamDef(i));
}
