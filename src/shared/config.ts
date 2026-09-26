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
  allowedPlayerCounts: [4, 6, 8, 10] as number[],
  maxPlayers: 10,
  teamSize: 2,
  minigameWinReward: 5,
  guessMin: 1,
  guessMax: 10,
  missingGuessPenalty: 10,
  maxNameLength: 16,
};

export type Rules = typeof RULES;

export const TEAM_DEFS = [
  { id: 'red', name: 'Red', color: '#e5484d' },
  { id: 'blue', name: 'Blue', color: '#3e63dd' },
  { id: 'green', name: 'Green', color: '#30a46c' },
  { id: 'orange', name: 'Orange', color: '#f76b15' },
  { id: 'purple', name: 'Purple', color: '#8e4ec6' },
] as const;
