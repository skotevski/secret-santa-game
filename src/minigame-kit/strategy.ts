import { expect, it } from 'vitest';
import type { Bot, Format } from './contract';
import { computerPlayer } from './players';
import { draws, FORMAT_SIZES, playGame, sidesFor, TEAMS, type TestGame } from './testing';

/** Only for rules.test.ts. `npm run game:check` counts these tests, so every game has to say how its players try to win. */

export interface Example<Phone, Tv> {
  /** The situation, in words. */
  when: string;
  /** What is on the TV and on this player's phone, from each moment on. */
  screens: { t: number; phone: Phone; tv: Tv }[];
  /** Watch until then. */
  until: number;
  /** The last move by then, or a test for it. Null means no move at all. */
  does: null | object | ((move: any) => boolean);
}

const PLAYERS = 20;
/** Players may slip now and then, as people do. */
const USUALLY = 0.6;

/** Shows a computer player some screens and looks at what it does. The same twenty players every time. */
export function strategy<Phone, Tv>(name: string, bot: Bot<Phone, Tv>, examples: Example<Phone, Tv>[]): void {
  it(`strategy: ${name} · depends on what is on the screens`, () => {
    const different = new Set(examples.map(({ does }) => (typeof does === 'function' ? String(does) : JSON.stringify(does))));
    expect(different.size, 'add an example with another move, or a player that always does the same would pass').toBeGreaterThan(1);
    expect(examples.some(({ does }) => does !== null), 'add an example with a move').toBe(true);
  });
  it.each(examples)(`strategy: ${name} · $when`, ({ screens, until, does }) => {
    const moves = Array.from({ length: PLAYERS }, (_, i) => {
      const play = computerPlayer(bot, 'me', draws(i + 1, 'example'));
      let last: unknown = null;
      for (let t = screens[0].t; t <= until; t += 100) {
        const now = screens.filter((s) => s.t <= t).at(-1)!;
        last = play(t, now.phone, now.tv) ?? last;
      }
      return last;
    });
    if (does === null) return expect(moves.filter((move) => move !== null)).toEqual([]);
    const right = moves.filter((move) => move !== null && (typeof does === 'function' ? does(move) : JSON.stringify(move) === JSON.stringify(does)));
    expect(right.length / PLAYERS, `most players should do this. They did ${JSON.stringify(moves)}`).toBeGreaterThanOrEqual(USUALLY);
  });
}

/** How often a side wins, with half of the sides played by a weaker strategy. The same games every time. */
export function winShares(game: TestGame, weak: Bot<any, any>, format: Format = game.card.formats[0], seeds = 10): { real: number; weak: number } {
  const [min, max] = game.card.players ?? FORMAT_SIZES[format];
  const wins = { real: 0, weak: 0 };
  const sidesPlayed = { real: 0, weak: 0 };
  for (const teams of TEAMS)
    for (let seed = 1; seed <= seeds; seed++) {
      const sides = sidesFor(format, teams, draws(seed, 'sides'));
      const people = sides.flat().length;
      if (people < min || people > max) continue;
      // Every other side, and the other half in every second game.
      const kind = (side: number) => ((side + seed) % 2 ? 'weak' : 'real');
      const bots = Object.fromEntries(sides.flatMap((side, i) => (kind(i) === 'weak' ? side.map((p) => [p, weak]) : [])));
      const { winners } = playGame(game, sides, seed, { bots }).outcome;
      sides.forEach((_, i) => {
        sidesPlayed[kind(i)]++;
        if (winners !== 'none' && winners.includes(i)) wins[kind(i)]++;
      });
    }
  return { real: wins.real / sidesPlayed.real, weak: wins.weak / sidesPlayed.weak };
}

/** The real strategy has to win clearly more often than a weak one that, for example, ignores the TV. */
export function beatsWeak(name: string, game: TestGame, weak: Bot<any, any>, format?: Format): void {
  it(`control: beats ${name}`, () => {
    const share = winShares(game, weak, format);
    expect(share.real, `the real strategy won ${Math.round(share.real * 100)}% of the time, the weak one ${Math.round(share.weak * 100)}%`).toBeGreaterThan(share.weak + 0.1);
  });
}

/** For a game where no strategy can be better than another, such as pure luck. Say why, so a reviewer can check it. */
export function noWeakControl(why: string): void {
  it(`no control: ${why}`, () => {
    expect(why.trim().length, 'say why no strategy can be better').toBeGreaterThan(10);
  });
}
