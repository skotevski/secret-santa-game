import type { SKILLS } from '../shared/betting';

/**
 * What a game and the match agree on. Types only, so any file of a game may use them. The guide is
 * docs/game-kit.md.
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

/**
 * What Phone.tsx is given, for somebody who plays. It is on the screen while the game is live, and again once the result is
 * paid. In between, and in every pause, the match covers it. So check `result` first: from then on there is no `view`.
 */
export type PhoneProps<View, Details = unknown> = {
  me: string;
  /** Hands in a move. The match numbers it, sends it again if it gets lost, and says on the phone whether it counted. */
  send(data: unknown): void;
  /** A move is on its way and hasn't been answered. A game with one final answer can switch its buttons off. */
  sending: boolean;
  /** Milliseconds since GO, by the shared clock. */
  time(): number;
  name(player: string): string;
} & ({ view: View; result: null } | { view: null; result: Outcome<Details> });

/**
 * Phone.tsx may also export a `Watch` screen, for everyone who doesn't play this round. It gets what `watchView` returns.
 * Without one, their phones show who plays and how much time is left.
 */
export interface WatchProps<View> {
  view: View;
  time(): number;
  name(player: string): string;
}

/** What Tv.tsx is given. `result` is null until the reveal, and `view` is always there. */
export interface TvProps<View, Details = unknown> {
  view: View;
  time(): number;
  name(player: string): string;
  result: Outcome<Details> | null;
}

/**
 * Lives in bots.ts. A computer player that tries to win. It is called once for each player and game, so what it keeps
 * in its own variables is that player's private memory. The function it returns is called ten times a second, and
 * gives back what the phone would send, or null.
 *
 * It knows only what a person in that seat could: their own phone, the TV, the time and its own memory. Never the state, the
 * rules, another phone or what comes next. The kit shows it every screen a fifth of a second late, as nobody reacts faster.
 */
export type Bot<Phone, Tv> = (seat: { me: string; /** This player's own, from 0 up to but not including 1. */ draw: () => number }) => (now: {
  /** Milliseconds since GO. */
  t: number;
  phone: Phone;
  tv: Tv;
}) => unknown;
