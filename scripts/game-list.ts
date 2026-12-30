import { parseArgs } from 'node:util';
import { gameStream, planGames } from '../src/engine/foundation/games';
import { choiceStream, chooseGames } from '../src/engine/minigames';
import { MATCH_RULES, teamSizes } from '../src/shared/match';
import { writeGameLists, type FoundGame } from './games';

/**
 * npm run game:list
 * npm run game:list -- --seed 4242 --players 4 --rounds 10 [--trio]
 *
 * The second shows what a match with that seed would play. It uses the same functions as the match does.
 */
function matchOptions(): { seed: number; players: number; rounds: number; trio: boolean } | null {
  const { values } = parseArgs({ options: { seed: { type: 'string' }, players: { type: 'string' }, rounds: { type: 'string' }, trio: { type: 'boolean' } } });
  if (!Object.keys(values).length) return null;
  const whole = (name: 'seed' | 'players' | 'rounds', min: number, max: number): number => {
    const text = values[name];
    if (text === undefined) throw new Error(`--${name} is missing. A match needs --seed, --players and --rounds`);
    if (!/^\d{1,10}$/.test(text) || Number(text) < min || Number(text) > max) throw new Error(`--${name} must be a whole number from ${min} to ${max}, not "${text}"`);
    return Number(text);
  };
  const options = { seed: whole('seed', 0, 0xffffffff), players: whole('players', MATCH_RULES.minPlayers, MATCH_RULES.maxPlayers), rounds: whole('rounds', 1, MATCH_RULES.maxRounds), trio: values.trio ?? false };
  if (options.trio && !MATCH_RULES.trioPlayers.includes(options.players)) throw new Error(`--trio is only for ${MATCH_RULES.trioPlayers.join(' or ')} players: one team of three instead of somebody on their own`);
  return options;
}

const line = (cells: string[], widths: number[]) => cells.map((cell, i) => cell.padEnd(widths[i])).join('  ').trimEnd();

function roundsOf(games: FoundGame[], { seed, players, rounds, trio }: NonNullable<ReturnType<typeof matchOptions>>): string[] {
  const sizes = teamSizes(players, trio);
  let seat = 0;
  const members = sizes.map((size) => Array.from({ length: size }, () => ++seat));
  const slots = planGames(rounds, gameStream({}, seed, members, 0));
  const ready = games.filter(({ card }) => card.status === 'ready');
  const picks = chooseGames(slots, sizes, ready.map((g) => g.card), choiceStream({ seed, streams: {} }));
  const rows = picks.map((pick, i) => {
    const who = slots[i].everyone ? 'everyone' : 'one per team';
    if (!pick) return [String(i + 1), who, 'simulated', 'no ready game fits'];
    const { card, fingerprint } = ready.find((g) => g.card.id === pick.game)!;
    return [String(i + 1), who, pick.game, pick.format, `rules ${card.rules}`, fingerprint];
  });
  const table = [['round', 'who', 'game', 'format'], ...rows];
  const widths = [0, 1, 2, 3, 4].map((i) => Math.max(...table.map((row) => (row[i] ?? '').length)));
  const real = picks.filter(Boolean).length;
  return [
    `seed ${seed}, ${players} players in teams of ${sizes.join('+')}, ${rounds} rounds`,
    ...table.map((row) => line(row, widths)),
    `${real} of ${rounds} round games are real, ${rounds - real} simulated`,
  ];
}

try {
  const match = matchOptions();
  const games = writeGameLists();
  if (match) roundsOf(games, match).forEach((text) => console.log(text));
  else {
    if (!games.length) console.log('No minigames yet. Start one with:  npm run game:new -- parcel-recall "Parcel Recall"');
    for (const { card, fingerprint } of games) console.log([card.id, card.status, `rules ${card.rules}`, fingerprint, card.formats.join('+'), card.players ? `${card.players.join('-')} players` : 'any size', card.title].join('  '));
  }
} catch (err) {
  console.error((err as Error).message);
  process.exit(1);
}
