/**
 * Playtest defaults. Every numeric rule lives here so it can be tuned in one place.
 *
 * Economy tuning (see `scripts/simulate-economy.ts` for the simulation these were chosen from, and
 * this agent's report for the before/after numbers): starting coins (6) sit below the star cost (8)
 * so a team can never buy on its first pass, and has to bank at least one coin-space landing first.
 * Coin and loss spaces pay/cost the same amount (3) so one bad landing roughly cancels one good one
 * rather than the board trending in either direction on its own. Across 4/8/16-player simulated
 * matches this keeps the winning team's star count centred around 1-2 (occasionally 3) over the
 * default 3 rounds, instead of the old 10-starting/10-cost setup where the first team to arrive
 * bought instantly and every "CAN BUY" badge lit up from turn one.
 */
export const RULES = {
  boardSize: 12,
  coinSpaces: [3, 6, 9] as number[],
  coinSpaceReward: 3,
  /** Red "coin-loss" spaces (Mario Party style): landing here costs a team coins, never below 0. */
  loseSpaces: [1, 5, 10] as number[],
  loseSpaceAmount: 3,
  starSpace: 8,
  startingCoins: 6,
  starCost: 8,
  rounds: 3,
  dieSides: 6,
  /** Fewest players for a normal match: enough for two teams. No upper limit. */
  minPlayers: 3,
  /** Most players on one team. A team of one is fine (odd player counts). */
  teamSize: 2,
  /** Slightly richer than the coin-space reward so a minigame win is worth chasing on its own. */
  minigameWinReward: 6,
  guessMin: 1,
  guessMax: 10,
  missingGuessPenalty: 10,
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
