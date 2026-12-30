import type { SKILLS } from '../shared/betting';

/**
 * What a game and the match agree on. Types only, so any file of a game may use them. The guide is
 * docs/game-kit.md. Nothing in a match uses this yet: Stage 6A connects it in PR 2A and 2B.
 */

/** Lives in game.ts. Phones may get all of it, so it never holds a secret. */
export interface GameCard {
  /** The folder name. */
  id: string;
  /** Which version of this contract the game was written for. */
  kit: 1;
  /** For people: raise it when the same moves could give another result. A match compares fingerprints instead. */
  rules: number;
  /** Only 'ready' games may enter a real match. */
  status: 'draft' | 'ready';
  title: string;
  /** Reflex, Memory, Observation, Communication or Luck. */
  skill: (typeof SKILLS)[number]['name'];
  formats: Format[];
  /** Smallest and largest number of people who take part. Leave it out for every size a format allows. */
  players?: [min: number, max: number];
  /** Kit 1 has touch only (Q399 A). */
  controls: 'touch'[];
  /** The longest one attempt may take. */
  seconds: number;
  /** 'fresh' draws new content after a restart, for games where the old attempt gave answers away (Q336 D). */
  restart: 'same' | 'fresh';
  /** One short sentence each. */
  howTo: string[];
}

/**
 * individual: everyone for themselves. team: team against team. alliance: two mixed sides.
 * asymmetric: one against the rest. onePerTeam: one player from each team.
 */
export type Format = 'individual' | 'team' | 'alliance' | 'asymmetric' | 'onePerTeam';

export interface Setup {
  /** Player ids. Two teammates can be on two sides. */
  sides: string[][];
  /** Seeded, from 0 up to but not including 1. Never use Math.random. */
  draw: () => number;
  practice: boolean;
}

export interface Outcome<Details = unknown> {
  /** Places in `sides`. More than one is a tie. 'none' has to be said outright: an empty list is a mistake. */
  winners: number[] | 'none';
  /** One entry for each player. Null means they didn't take part, which isn't the same as 0. */
  scores: Record<string, number | null>;
  /** Public once the result is up. */
  details: Details;
  /** By player. */
  stats?: Record<string, Record<string, number>>;
}

/**
 * Lives in server.ts and runs on the laptop only. The state is plain data, and nothing here may change the state it
 * is given. Every time is in milliseconds since GO and stands still in a pause.
 */
export interface GameRules<State, Tv, Phone, Details> {
  setup(from: Setup): State;
  /** `at` is when the player did it, already checked. Returns a new state, or a short code for why not. */
  input(state: State, player: string, data: unknown, at: number): State | { refused: string };
  /** The next moment something happens by itself, or null. `advance` is called then. */
  nextAt(state: State): number | null;
  advance(state: State, t: number): State;
  /** The host went on without this player, or they came back. Never undo what they did, and never wait for them. */
  away(state: State, player: string, gone: boolean, t: number): State;
  finished(state: State): boolean;
  tvView(state: State, t: number): Tv;
  /** For the people playing. */
  phoneView(state: State, player: string, t: number): Phone;
  /** For everyone else's phone. */
  watchView?(state: State, t: number): unknown;
  /** Called once the game is finished, or when its time is up. */
  outcome(state: State): Outcome<Details>;
}

/** What Phone.tsx is given. PR 2B connects it to real phones and may add to it. */
export interface PhoneProps<View, Details = unknown> {
  view: View;
  me: string;
  /** For one final answer or ten finger positions a second alike. */
  send(data: unknown): void;
  /** Milliseconds since GO, by the shared clock. */
  time(): number;
  name(player: string): string;
  /** Null until the result is up. */
  result: Outcome<Details> | null;
}

/** What Tv.tsx is given. PR 2B connects it to the real TV and may add to it. */
export interface TvProps<View, Details = unknown> {
  view: View;
  time(): number;
  name(player: string): string;
  result: Outcome<Details> | null;
}

/** Lives in bots.ts. One pretend player's next move, from what their phone would get. Null does nothing. */
export type Bot<Phone> = (view: Phone, now: { t: number; me: string; draw: () => number }) => unknown;
