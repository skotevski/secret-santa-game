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
  /**
   * Red "coin-loss" spaces (Mario Party style): landing here costs a team coins, never below 0.
   * None within the first three spaces after START, so a low first roll can't cost a team before it has
   * done anything (review F3).
   */
  loseSpaces: [4, 7, 10] as number[],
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
  /**
   * Minigame payout by team placement: 1st, 2nd, 3rd, … (ties share a place and each get its payout).
   * Places past the end of the list get nothing, and so does a team where nobody took part. Applied by
   * the engine for every minigame (see `scoreMinigame`), never by a minigame itself.
   */
  minigamePayouts: [6, 4, 3, 2, 1] as number[],
  guessMin: 1,
  guessMax: 10,
  /** Tap Frenzy: countdown before taps count, then the live tapping window (both ms). */
  tapFrenzyCountdownMs: 3_000,
  tapFrenzyDurationMs: 10_000,
  /** A tap-rate report above this (taps/second, since the window opened) is clamped, not trusted. */
  tapFrenzyMaxTapsPerSecond: 15,
  maxNameLength: 16,
  /**
   * How long the shared screen takes to show a move, so the engine can hold the mover's next action
   * (star decision, End turn) and its timers until the TV has caught up (review P3/M4). These mirror the
   * client's animation in `useBoardAnimation.ts`: dice spin + reveal, one hop per space, and the coin
   * shower on a coin or coin-loss landing. A purchase's star flight runs alongside the remaining hops.
   * Set all of them to 0 to turn the hold off (unit and most e2e tests do).
   */
  diceAnimMs: 1_100,
  hopAnimMs: 320,
  landingAnimMs: 1_500,
  starMoveAnimMs: 1_400,
};

export type Rules = typeof RULES;

/**
 * Host-tunable pacing settings for a match, set in the lobby (see `validateSettings`). Unlike `RULES`,
 * these can change per room; `GameEngine` keeps its own copy, starting from `DEFAULT_SETTINGS`.
 */
export interface MatchSettings {
  /** Board rounds before the match ends. */
  rounds: number;
  /** Seconds after a move finishes before the turn ends itself. `null` = off. */
  autoEndTurnSec: number | null;
  /** Seconds a disconnected active player is given before their turn (or pending star decision) is skipped for them. `null` = off. */
  awaySkipSec: number | null;
  /**
   * Seconds a connected active player is given to roll before the server rolls for them, and also to
   * decide at the Star Shop before the server passes for them. `null` = off.
   */
  rollTimerSec: number | null;
}

/** Allowed values for each setting; used for both validation and building the lobby's option lists. */
export const SETTINGS_OPTIONS = {
  roundsMin: 1,
  roundsMax: 10,
  autoEndTurnSec: [null, 5, 10, 15] as (number | null)[],
  awaySkipSec: [null, 15, 30, 60] as (number | null)[],
  rollTimerSec: [null, 30, 60] as (number | null)[],
};

export const DEFAULT_SETTINGS: MatchSettings = {
  rounds: RULES.rounds,
  autoEndTurnSec: 10,
  awaySkipSec: 30,
  rollTimerSec: 30,
};

/**
 * Applies `partial` on top of `current` and returns the merged settings, or an error code if the
 * result would be out of range. Never mutates `current`.
 */
export function validateSettings(partial: Partial<MatchSettings>, current: MatchSettings): MatchSettings | string {
  if (!partial || typeof partial !== 'object') return 'malformed';
  const next: MatchSettings = { ...current, ...partial };
  if (!Number.isInteger(next.rounds) || next.rounds < SETTINGS_OPTIONS.roundsMin || next.rounds > SETTINGS_OPTIONS.roundsMax)
    return 'invalid_settings';
  if (!SETTINGS_OPTIONS.autoEndTurnSec.includes(next.autoEndTurnSec)) return 'invalid_settings';
  if (!SETTINGS_OPTIONS.awaySkipSec.includes(next.awaySkipSec)) return 'invalid_settings';
  if (!SETTINGS_OPTIONS.rollTimerSec.includes(next.rollTimerSec)) return 'invalid_settings';
  return next;
}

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
