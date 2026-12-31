import { FORMAT_SIZES } from '../minigame-kit/checks';
import type { Format, GameCard } from '../minigame-kit/contract';
import { MATCH_RULES, teamSizes } from '../shared/match';
import { teamOfSeat, type MatchPublicPlaytest, type PlaytestSetup } from '../shared/playtest';
import type { PlayerId } from '../shared/types';
import { rule } from './foundation/errors';
import { everyoneRounds, type Attendance, type GameSlot } from './foundation/games';
import { FOR_EVERYONE, type GamePick } from './minigames';
import type { MatchState, Play } from './play';

/**
 * Trying one minigame, or a whole match, with prepared teams. It only decides who sits where, which game comes and who
 * plays it. The round itself is the ordinary one in `minigames.ts`. A match that wasn't opened for this never gets here.
 */
export interface Playtest extends PlaytestSetup {
  /** By player, counted from 1 through the teams in order. */
  seats: Record<PlayerId, number>;
  /** Players that are the computer's, in the order of their seats. */
  computers: PlayerId[];
}

/** Rounds of a match that was opened to try a game in it: enough of the board to go on with afterwards. */
export const TEST_ROUNDS = 5;
/** Trying a game on its own never ends by itself. */
export const NO_LAST_ROUND = 1_000_000_000;

/** Whether a game can be played this way by teams of these sizes. */
export function fits({ formats, players }: Pick<GameCard, 'formats' | 'players'>, format: Format, sizes: readonly number[]): boolean {
  const people = format === 'onePerTeam' ? sizes.length : sizes.reduce((a, b) => a + b, 0);
  return formats.includes(format) && [FORMAT_SIZES[format], players ?? FORMAT_SIZES[format]].every(([min, max]) => people >= min && people <= max);
}

const sizesOf = ({ players, trio }: Pick<PlaytestSetup, 'players' | 'trio'>) => teamSizes(players, trio);

/** How the chosen game can be played in the rounds for everyone. */
export const boardFormats = (card: GameCard, sizes: readonly number[]): Format[] => FOR_EVERYONE.filter((f) => fits(card, f, sizes));

export function openPlaytest(playtest: PlaytestSetup, card: GameCard | null): Playtest {
  if (playtest.mode === 'board') return openBoard(playtest, card);
  const { format, ...setup } = playtest;
  if (!card) throw new Error('there is no game to try');
  const possible = card.formats.filter((f) => fits(card, f, sizesOf(setup)));
  const first = format ?? possible[0];
  if (!possible.includes(first) || setup.bots >= setup.players) throw new Error(`"${card.id}" can't be tried like this`);
  return { ...setup, format: first, seats: {}, computers: [] };
}

function openBoard(setup: PlaytestSetup, card: GameCard | null): Playtest {
  const { rounds = 0, players, bots } = setup;
  if (!Number.isInteger(rounds) || rounds < 1 || rounds > MATCH_RULES.maxRounds || bots >= players) throw new Error('a board test needs 1 to 100 rounds and at least one person');
  if (card && !boardFormats(card, sizesOf(setup)).length) throw new Error(`"${card.id}" can't be played by everyone in these teams`);
  return { ...setup, format: null, seats: {}, computers: [] };
}

/** What a round of the chosen game is played with. */
export function gameTried({ game, format }: Playtest): GamePick {
  if (game === null || format === null) throw new Error('this playtest has no game of its own');
  return { game, format };
}

/**
 * Puts the chosen game into every round where everyone plays. The rounds themselves, who plays and which one is last stay
 * as they were drawn, and so does every round with one player per team.
 */
export const useOnBoard = (slots: readonly GameSlot[], picks: readonly (GamePick | null)[], card: GameCard, sizes: readonly number[], draw: () => number): (GamePick | null)[] => {
  const formats = boardFormats(card, sizes);
  return picks.map((pick, i) => (slots[i].everyone && formats.length ? { game: card.id, format: formats[Math.floor(draw() * formats.length)] } : pick));
};

/** Only for the lobby. */
export function takeSeat(playtest: Playtest, playerId: PlayerId, seat: unknown): void {
  rule(Number.isInteger(seat) && (seat as number) >= 1 && (seat as number) <= playtest.players, 'pick_a_seat');
  rule(Object.entries(playtest.seats).every(([id, taken]) => taken !== seat || id === playerId), 'seat_taken');
  playtest.seats[playerId] = seat as number;
}

/** Computer players take whatever is left. They are players like any other, whose phones still have to connect. */
export function seatComputers(s: MatchState, playtest: Playtest): void {
  const taken = Object.values(playtest.seats);
  for (let seat = 1; seat <= playtest.players; seat++) {
    if (taken.includes(seat)) continue;
    const id = `p${++s.joined}`;
    s.players.push({ id, name: `Bot ${playtest.computers.length + 1}`, connected: false, ready: false });
    playtest.seats[id] = seat;
    playtest.computers.push(id);
  }
}

/** Makes round 1 of a short match the one that is tried, by swapping it with one that such a game may end. */
export function forceFirstRound(play: Play, { game, format }: GamePick): void {
  const everyone = format !== 'onePerTeam';
  const from = play.games.findIndex((slot) => slot.everyone === everyone);
  const slots: GameSlot[] = play.games;
  // The last round is for everyone and stays that way. A short match still has both kinds before it.
  rule(from >= 0 && (from === 0 || from < slots.length - 1), 'no_round_fits');
  [slots[0], slots[from]] = [slots[from], slots[0]];
  play.picks = slots.map((_, i) => (i === 0 ? { game, format } : null));
}

/**
 * Who plays for a team when only one may. People before computer players, and whoever has played least before the others,
 * so two people in one team take turns. Null leaves it to the ordinary draw, as in a board test.
 */
export function personFor(s: MatchState, team: readonly number[], attendance: readonly Attendance[]): number | null {
  const { playtest, play } = s;
  if (!playtest || playtest.mode === 'board') return null;
  const people = team.filter((seat) => !playtest.computers.includes(play!.seats[seat - 1]));
  const of = (seat: number) => attendance[seat - 1];
  return people.sort((a, b) => of(a).games - of(b).games || of(a).last - of(b).last || a - b)[0] ?? null;
}

export function publicPlaytest({ mode, players, bots, trio, format, seats, computers, rounds = 0 }: Playtest, card: GameCard | null, play: Play | null): MatchPublicPlaytest {
  const sizes = sizesOf({ players, trio });
  const by = new Map(Object.entries(seats).map(([id, seat]) => [seat, id]));
  const gameRounds = play && card ? play.games.flatMap((slot, i) => (slot.everyone && play.picks[i]?.game === card.id ? [i + 1] : [])) : null;
  return {
    mode,
    title: card?.title ?? null,
    draft: card?.status === 'draft',
    players,
    bots,
    sizes,
    seats: Array.from({ length: players }, (_, i) => by.get(i + 1) ?? null),
    formats: card && mode !== 'board' ? card.formats.filter((f) => fits(card, f, sizes)) : [],
    format,
    computers: [...computers],
    board: mode === 'board' ? { rounds, gameRounds, gameCount: card ? everyoneRounds(rounds) : 0 } : null,
  };
}

/** In the order of the seats, as the wheel would have filled the teams. */
export const seated = ({ seats, players, trio }: Playtest): { playerId: PlayerId; team: number; candidates: PlayerId[] }[] =>
  Object.entries(seats)
    .sort(([, a], [, b]) => a - b)
    .map(([playerId, seat]) => ({ playerId, team: teamOfSeat(sizesOf({ players, trio }), seat), candidates: [] }));
