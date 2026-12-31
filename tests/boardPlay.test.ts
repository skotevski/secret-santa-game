import { describe, expect, it } from 'vitest';
import { MatchEngine } from '../src/engine/match';
import { MATCH_RULES, teamSizes } from '../src/shared/match';
import { openBoard, playBoard, type Played } from './boardTable';
import { findRemembered, rememberGames } from '../src/server/catalogue';
import { quiz } from './roundGames';
import { ROSTERS } from './table';

/** Whole board tests with computer players, in memory: from getting ready to the standings, without a refused press or a debug step. */

const things = ({ made }: Played) => new Set(made.map((x) => x.what));
const standings = (m: MatchEngine) => m.publicState().teams.map((t) => [t.stars, t.coins]);

describe('a board test', () => {
  it.each(ROSTERS)('%i players, trio %s: goes from the first dice to the standings', (players, trio) => {
    const m = openBoard({ players, trio, bots: players - 1, rounds: 10, seed: players });
    expect(m.publicState()).toMatchObject({ phase: 'intro', totalRounds: 10, round: 0 });
    expect(m.publicState().teams.map((t) => t.members.length)).toEqual(teamSizes(players, trio));
    const played = playBoard(m, { seed: `s${players}` });
    const turns = new Set(played.made.flatMap(({ decision: { command } }) => (command.type === 'roll' ? [command.turnId] : [])));
    expect(m.publicState()).toMatchObject({ phase: 'finished', round: 10 });
    expect(played.refused).toEqual([]);
    // Nothing was skipped: everyone got ready, all opening dice were rolled, and every turn began with a roll.
    const count = (what: string) => played.made.filter((x) => x.what === what).length;
    expect(count('ready')).toBe(players);
    expect(turns.size).toBe(10 * teamSizes(players, trio).length);
    expect(count('roll')).toBeGreaterThanOrEqual(turns.size);
    expect(new Set(played.made.map((x) => x.player)).size).toBe(players);
  });

  it('can be 1 to 100 rounds long, and only people', () => {
    for (const [rounds, bots] of [[1, 3], [100, 3], [2, 0]]) {
      const m = openBoard({ players: 4, bots, rounds });
      expect(m.publicState().playtest!.computers).toHaveLength(bots);
      expect(playBoard(m).refused).toEqual([]);
      expect(m.publicState()).toMatchObject({ phase: 'finished', round: rounds, totalRounds: rounds });
    }
    for (const rounds of [0, 101, 1.5]) expect(() => openBoard({ rounds })).toThrow('1 to 100 rounds');
    expect(() => openBoard({ players: 4, bots: 4 })).toThrow('at least one person');
    expect(MATCH_RULES.maxRounds).toBe(100);
  }, 30_000);

  it('is played with sense over many matches: stars, shops, items, partners and protection', () => {
    const all = [1, 2, 3, 4, 5, 6].map((seed) => playBoard(openBoard({ players: 8, bots: 7, rounds: 40, seed }), { seed: `m${seed}` }));
    expect(all.flatMap((p) => p.refused)).toEqual([]);
    const made = all.flatMap((p) => p.made);
    const options = (what: string) => new Set(made.filter((x) => x.what === what).map((x) => x.option.split('/')[0]));
    expect(options('star')).toContain('buy');
    // Both answers come up, so none of them is a habit.
    expect([...options('shop')].sort()).toEqual(['buy', 'leave']);
    expect([...options('lever')].sort()).toEqual(['pass', 'pull']);
    expect([...options('defend')].sort()).toEqual(['block', 'take']);
    for (const what of ['useItem', 'sendItem', 'wager', 'rival', 'raise', 'stopReel', 'nominate', 'bet', 'solo']) expect(all.some((p) => things(p).has(what)), what).toBe(true);
    // Teams buy more stars than somebody would by chance: at least two in a match of 40 rounds.
    for (const { m } of all) expect(m.publicState().teams.reduce((n, t) => n + t.stars, 0)).toBeGreaterThanOrEqual(2);
    // Nobody passes the same item on and back within a turn.
    for (const p of all) {
      const sent = p.made.filter((x) => x.what === 'sendItem').map((x) => x.decision.key);
      expect(new Set(sent).size).toBe(sent.length);
    }
    // Six matches of 40 rounds take a few seconds, and more on a busy laptop.
  }, 60_000);

  it('plays the same again from the same seeds, and differently from others', () => {
    const run = (seed: number, own: string) => {
      const m = openBoard({ players: 6, bots: 5, rounds: 15, seed });
      const { made } = playBoard(m, { seed: own });
      return JSON.stringify([made.map((x) => x.decision.command), standings(m)]);
    };
    expect(run(5, 'a')).toBe(run(5, 'a'));
    expect(run(6, 'a')).not.toBe(run(5, 'a'));
  });

  it('never uses up the match’s own chance: what a computer player draws changes nothing in it', () => {
    // Nothing is drawn while everybody only thinks.
    const m = openBoard({ players: 4, bots: 3, rounds: 5 });
    const until = (x: MatchEngine) => x.publicState().round >= 2;
    playBoard(m, { until });
    const before = JSON.stringify(m.checkpoint().streams);
    playBoard(m, { seed: 'other', until });
    expect(JSON.stringify(m.checkpoint().streams)).toBe(before);
  });
});

describe('minigames in a board test', () => {
  const draft = () => ({ ...quiz(), card: { ...quiz().card, status: 'draft' as const } });

  it('leaves drafts out unless one is named, and then uses it in the rounds for everyone only', () => {
    // What the server hands to the match, as `room.ts` does.
    const offered = (also?: string) => findRemembered(rememberGames([draft()], { also }), [draft()]).games;
    const plain = openBoard({ players: 4, bots: 3, rounds: 10, games: offered() });
    expect(plain.checkpoint().play!.picks.every((p) => p === null)).toBe(true);
    expect(plain.publicState().playtest).toMatchObject({ title: null, draft: false, board: { rounds: 10, gameRounds: null } });

    const named = openBoard({ players: 4, bots: 3, rounds: 10, games: offered('quiz'), game: 'quiz' });
    const { games: slots, picks } = named.checkpoint().play!;
    const { gameRounds } = named.publicState().playtest!.board!;
    expect(gameRounds!.length).toBeGreaterThan(0);
    expect(gameRounds).toEqual(slots.flatMap((slot, i) => (slot.everyone ? [i + 1] : [])));
    for (const [i, slot] of slots.entries()) expect(picks[i]?.game ?? null, `round ${i + 1}`).toBe(slot.everyone ? 'quiz' : null);
    // Which rounds are for everyone, and what else was drawn, is as without it.
    expect(slots).toEqual(plain.checkpoint().play!.games);
  });

  it('refuses a game that can’t be played by everyone in these teams', () => {
    const solo = { ...quiz(), card: { ...quiz().card, formats: ['onePerTeam' as const] } };
    expect(() => openBoard({ players: 4, bots: 3, games: [solo], game: 'quiz' })).toThrow("can't be played by everyone");
  });

  it('comes back unchanged from its save, in any phase', () => {
    const games = [draft()];
    const m = openBoard({ players: 5, bots: 4, rounds: 6, games, game: 'quiz' });
    let n = 0;
    playBoard(m, {
      until: (x) => {
        if (n++ % 4 === 0) {
          const again = new MatchEngine({ roomCode: 'TEST', seed: 1, state: JSON.parse(JSON.stringify(x.checkpoint())), games });
          expect(again.publicState()).toEqual(x.publicState());
        }
        return x.publicState().phase === 'scheduledGame' || !!x.publicState().minigame;
      },
    });
    expect(n).toBeGreaterThan(10);
  });
});
