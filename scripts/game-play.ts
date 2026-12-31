import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { fits } from '../src/engine/playtest';
import type { Format } from '../src/minigame-kit/contract';
import { FORMAT_SIZES } from '../src/minigame-kit/checks';
import { MATCH_RULES, teamSizes } from '../src/shared/match';
import type { PlaytestSetup } from '../src/shared/playtest';
import { buildApp, portInUse, runApp } from './gameApp';
import { startBot } from './gameBots';
import { GAMES_DIR, writeGameLists, type FoundGame } from './games';

// npm run game:play -- <id> [--players 4] [--bots 3] [--format individual] [--trio] [--in-match] [--port 4101] [--fresh]
const root = process.cwd();
const USAGE = `Usage: npm run game:play -- <id> [options]

  --players 4       everyone, computer players included: 3 to 10
  --bots 3          how many of them are computer players. The others need a phone each.
  --format <name>   ${Object.keys(FORMAT_SIZES).join(', ')}. You can change it on the TV.
  --trio            7 or 9 players: one team of three instead of someone on their own
  --in-match        in a short match on the board, at the end of round 1
  --port 4101       a port of its own for every game you try at the same time
  --fresh           start over instead of going on with the last game on this port
  --seed 7          the same chance again: the game's and the computer players'
  --address <ip>    if the phones can't reach the address that was picked`;
const stop = (problem: string): never => {
  console.error(`${problem}\n`);
  process.exit(1);
};
const usage = (problem: string): never => stop(`${problem}\n\n${USAGE}`);

const string = { type: 'string' } as const;
const boolean = { type: 'boolean' } as const;
const options = { players: string, bots: string, format: string, port: string, seed: string, address: string, trio: boolean, 'in-match': boolean, fresh: boolean, help: boolean };
const read = () => parseArgs({ allowPositionals: true, options });
let args: ReturnType<typeof read>;
try {
  args = read();
} catch (err) {
  args = usage((err as Error).message);
}
const { values, positionals } = args;
if (values.help) {
  console.log(USAGE);
  process.exit(0);
}
const [id, ...extra] = positionals;
if (!id || extra.length) usage('Name one game to try.');

function whole(name: 'players' | 'bots' | 'port' | 'seed', otherwise: number, min: number, max: number, why = ''): number {
  const text = values[name];
  const n = text === undefined ? otherwise : /^\d+$/.test(text) ? Number(text) : NaN;
  return n >= min && n <= max ? n : usage(`--${name} must be a whole number from ${min} to ${max}${why}, not "${text}".`);
}
const players = whole('players', 4, MATCH_RULES.minPlayers, MATCH_RULES.maxPlayers);
const bots = whole('bots', players - 1, 0, players - 1, `, because ${players} players include at least one person`);
const port = whole('port', 4101, 1024, 65_535);
const seed = values.seed === undefined ? undefined : whole('seed', 0, 0, 0xffffffff);
const trio = values.trio ?? false;
if (trio && !MATCH_RULES.trioPlayers.includes(players)) usage(`A team of three needs ${MATCH_RULES.trioPlayers.join(' or ')} players, not ${players}.`);

let games: FoundGame[] = [];
try {
  games = writeGameLists(root);
} catch (err) {
  stop((err as Error).message);
}
const game = games.find(({ card }) => card.id === id) ?? stop(`There is no game in ${GAMES_DIR}/${id}. ${games.length ? `There is: ${games.map(({ card }) => card.id).join(', ')}.` : `Make one with:  npm run game:new -- ${id} "A Title"`}`);
const { card } = game;
const sizes = teamSizes(players, trio);
const possible = card.formats.filter((f) => fits(card, f, sizes));
const wish = values.format;
if (wish !== undefined && !possible.includes(wish as Format)) stop(`"${id}" can't be played as "${wish}" by ${players} people in teams of ${sizes.join('+')}. ${possible.length ? `Possible: ${possible.join(', ')}.` : 'No format fits. Try another number of players.'}`);
if (!possible.length) stop(`"${id}" has no format for ${players} people in teams of ${sizes.join('+')}. It has: ${card.formats.join(', ')}${card.players ? `, for ${card.players.join(' to ')} people` : ''}.`);

// Before anything is built or opened, because the folder could belong to a game that is still running.
if (await portInUse(port)) stop(`Port ${port} is already in use, so nothing was started and that game goes on. Choose another one, such as  --port ${port + 1}`);

const setup: PlaytestSetup = { mode: values['in-match'] ? 'match' : 'direct', game: id, players, bots, trio, format: (wish as Format | undefined) ?? null };
const dir = path.join(root, '.data-minigame', `${id}-${port}`);
console.log(`Building ${card.title}…`);
try {
  await buildApp(root, dir);
} catch (err) {
  stop(`The game can't be built:\n${(err as Error).message}`);
}

const { tv, join, resumed, botKey } = await runApp({ root, dir, setup, port, address: values.address, fresh: !!values.fresh, seed });
const { default: bot } = await import(pathToFileURL(path.join(root, GAMES_DIR, id, 'bots.ts')).href);
const botSeed = seed === undefined ? randomBytes(8).toString('hex') : String(seed);
for (let n = 1; n <= bots; n++) startBot({ url: `http://127.0.0.1:${port}`, key: botKey, n, seed: botSeed, bot });

const people = players - bots;
console.log(`
  ${card.title} (${card.status}): ${players} seats, ${people} for ${people === 1 ? 'a person' : 'people'} and ${bots} for computer players.

  1. Open this on the laptop. It is the TV:   ${tv}
${resumed
    ? `  2. This goes on with your last game on this port. Phones come back by themselves, if their page is still open.
     Then press Continue on the laptop. To start over, stop this and add  --fresh`
    : `  2. Scan the code there with ${people === 1 ? 'a phone' : `${people} phones`} in the same Wi-Fi, or open:   ${join}
  3. Pick a seat on the phone, and press Start on the laptop.`}

  Stop:         Ctrl+C
  Go on later:  the same command again, then Continue on the laptop
  Start over:   the same command with  --fresh
  Saved in:     ${path.relative(root, dir)}
`);
