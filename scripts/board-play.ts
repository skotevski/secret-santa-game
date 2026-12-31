import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { boardFormats } from '../src/engine/playtest';
import type { MatchGame } from '../src/engine/minigames';
import type { Bot } from '../src/minigame-kit/contract';
import { findRemembered } from '../src/server/catalogue';
import { readCurrentJournal, UnreadableSave } from '../src/server/journal';
import { unreadable } from '../src/server/unreadable';
import { teamDef } from '../src/shared/config';
import { MATCH_RULES, teamSizes, type MatchPublicState } from '../src/shared/match';
import type { PlaytestSetup } from '../src/shared/playtest';
import { SPEEDS, startBoardBot, type BotEvent, type Speed } from './board/runner';
import { buildApp, portInUse, runApp } from './gameApp';
import { GAMES_DIR, writeGameLists, type FoundGame } from './games';

// npm run board:play -- [--players 8] [--bots 7] [--trio] [--rounds 10] [--speed fast] [--game <id>] [--seed 1] [--port 4201] [--fresh]
const root = process.cwd();
const USAGE = `Usage: npm run board:play -- [options]

A whole match on the board, from the opening dice to the final standings, with computer players in the seats that people leave free.

  --players 8       everyone, computer players included: 3 to 10
  --bots 7          how many of them are computer players. The others need a phone each. 0 is a match with people only.
  --trio            7 or 9 players: one team of three instead of someone on their own
  --rounds 10       1 to 100
  --speed fast      how long computer players think: ${Object.keys(SPEEDS).join(', ')}. Nothing else gets faster.
  --game <id>       for this test only: this minigame in every round for everyone, even if it is a draft
  --port 4201       a port of its own for every match you run at the same time
  --fresh           start over instead of going on with the last match on this port
  --seed 7          the same chance again: the match's and the computer players'
  --address <ip>    if the phones can't reach the address that was picked`;
const stop = (problem: string): never => {
  console.error(`${problem}\n`);
  process.exit(1);
};
const usage = (problem: string): never => stop(`${problem}\n\n${USAGE}`);

const string = { type: 'string' } as const;
const boolean = { type: 'boolean' } as const;
const options = { players: string, bots: string, rounds: string, speed: string, game: string, port: string, seed: string, address: string, trio: boolean, fresh: boolean, help: boolean };
const read = () => parseArgs({ options });
let args: ReturnType<typeof read>;
try {
  args = read();
} catch (err) {
  args = usage((err as Error).message);
}
const { values } = args;
if (values.help) {
  console.log(USAGE);
  process.exit(0);
}

function whole(name: 'players' | 'bots' | 'rounds' | 'port' | 'seed', otherwise: number, min: number, max: number, why = ''): number {
  const text = values[name];
  const n = text === undefined ? otherwise : /^\d+$/.test(text) ? Number(text) : NaN;
  return n >= min && n <= max ? n : usage(`--${name} must be a whole number from ${min} to ${max}${why}, not "${text}".`);
}
const players = whole('players', 8, MATCH_RULES.minPlayers, MATCH_RULES.maxPlayers);
const bots = whole('bots', players - 1, 0, players - 1, `, because ${players} players include at least one person`);
const rounds = whole('rounds', 10, 1, MATCH_RULES.maxRounds);
const port = whole('port', 4201, 1024, 65_535);
const seed = values.seed === undefined ? undefined : whole('seed', 0, 0, 0xffffffff);
const trio = values.trio ?? false;
if (trio && !MATCH_RULES.trioPlayers.includes(players)) usage(`A team of three needs ${MATCH_RULES.trioPlayers.join(' or ')} players, not ${players}.`);
const speed = (values.speed ?? 'fast') as Speed;
if (!Object.hasOwn(SPEEDS, speed)) usage(`--speed must be ${Object.keys(SPEEDS).join(', ')}, not "${values.speed}".`);
const sizes = teamSizes(players, trio);

let games: FoundGame[] = [];
try {
  games = writeGameLists(root);
} catch (err) {
  stop((err as Error).message);
}
const id = values.game ?? null;
const game = id === null ? null : (games.find(({ card }) => card.id === id) ?? stop(`There is no game in ${GAMES_DIR}/${id}. ${games.length ? `There is: ${games.map(({ card }) => card.id).join(', ')}.` : ''}`));
if (game && !boardFormats(game.card, sizes).length) stop(`"${id}" has no way for all ${players} people to play in teams of ${sizes.join('+')}. It has: ${game.card.formats.join(', ')}${game.card.players ? `, for ${game.card.players.join(' to ')} people` : ''}.`);

// Before anything is built or opened, because the folder belongs to a match that is still running.
if (await portInUse(port)) stop(`Port ${port} is already in use, so nothing was started and that match goes on. Choose another one, such as  --port ${port + 1}`);

const setup: PlaytestSetup = { mode: 'board', game: id, players, bots, trio, format: null, rounds };
const dir = path.join(root, '.data-board', String(port));
const flags = (s: PlaytestSetup) => `--players ${s.players} --bots ${s.bots}${s.trio ? ' --trio' : ''} --rounds ${s.rounds}${s.game === null ? '' : ` --game ${s.game}`}`;

// A saved match is never replaced unless somebody says so.
const readSaved = () => {
  try {
    const header = readCurrentJournal(dir)?.loaded.header;
    // Another version may have written less, and is told apart below.
    if (header?.matchVersion === MATCH_RULES.version && (header.playtest?.mode !== 'board' || !header.minigames || typeof header.seed !== 'number')) throw new UnreadableSave('Its first line is not one of a board test');
    return header;
  } catch (err) {
    if (err instanceof UnreadableSave) return stop(unreadable(err, dir, port));
    throw err;
  }
};
const saved = values.fresh ? undefined : readSaved();
if (saved) {
  const otherwise = `Nothing was changed. To start over, add  --fresh  or choose another port, such as  --port ${port + 1}`;
  if (saved.matchVersion !== MATCH_RULES.version) stop(`The match saved on port ${port} is from another version of the game, so this one can't open it. ${otherwise}`);
  const { problems } = findRemembered(saved.minigames!, games as unknown as MatchGame[]);
  if (problems.length) stop(`The match saved on port ${port} can't go on: ${problems.join(', and ')}. ${otherwise}`);
  if (JSON.stringify(saved.playtest) !== JSON.stringify(setup)) stop(`The match saved on port ${port} was started with other settings:\n  ${flags(saved.playtest!)}\nUse those to go on with it. ${otherwise}`);
  if (seed !== undefined && saved.seed !== seed) stop(`The match saved on port ${port} has the seed ${saved.seed}, not ${seed}. Leave out  --seed  to go on with it. ${otherwise}`);
}

console.log('Building the board…');
try {
  await buildApp(root, dir);
} catch (err) {
  stop(`The game can't be built:\n${(err as Error).message}`);
}

const tally = { done: 0, refused: 0, lost: 0, failed: 0, stuck: 0 };
const summary = () => `${tally.done} decisions by computer players. Refused: ${tally.refused}. Sent again: ${tally.lost}. Safest answer after an error: ${tally.failed}. Stuck: ${tally.stuck}.`;
const { tv, join, resumed, botKey } = await runApp({ root, dir, setup, port, address: values.address, fresh: !!values.fresh, seed, onStop: () => bots && console.log(`\n  ${summary()}`) });

// The computer players' own chance goes on as well, so the same command later plays the same way.
const seedFile = path.join(dir, 'bot-seed');
const botSeed = seed !== undefined ? String(seed) : resumed && existsSync(seedFile) ? readFileSync(seedFile, 'utf8') : randomBytes(8).toString('hex');
writeFileSync(seedFile, botSeed);
const strategies = new Map<string, Bot<any, any>>();
for (const { card } of games) if (card.status === 'ready' || card.id === id) strategies.set(card.id, (await import(pathToFileURL(path.join(root, GAMES_DIR, card.id, 'bots.ts')).href)).default);

function onEvent(event: BotEvent): void {
  if (event.type !== 'stuck') tally[event.type]++;
  else if (event.step) {
    tally.stuck++;
    console.error(`Bot ${event.n} is stuck (${event.step}). Stop with Ctrl+C and start again with the same command. Nothing is lost.`);
  }
  if (event.type === 'failed' && tally.failed === 1) console.error(`Bot ${event.n} couldn't decide and gave the safest answer:`, event.error);
}
const teamsText = (s: MatchPublicState) => s.teams.map((t) => `${t.name}: ${t.members.map((m) => s.players.find((p) => p.id === m)!.name).join(' + ')}`).join('   ');
for (let n = 1; n <= bots; n++) startBoardBot({ url: `http://127.0.0.1:${port}`, key: botKey, n, seed: botSeed, speed, botFor: (g) => strategies.get(g) ?? null, onEvent, ...(n === 1 && { onSeated: (s) => console.log(`  Teams:        ${teamsText(s)}`) }) });

const people = players - bots;
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
console.log(`
  Board test: ${count(rounds, 'round', 'rounds')}, ${players} seats, ${people} for ${people === 1 ? 'a person' : 'people'} and ${bots} for computer players.
  Seats:        ${sizes.map((size, t) => `${teamDef(t).name} ${size}`).join(', ')}. People pick theirs, and computer players take the rest.
  Speed:        ${speed}
  Minigames:    ${game ? `${game.card.title}${game.card.status === 'draft' ? ' (a draft, for this test only)' : ''} in every round for everyone. The TV lists those rounds.` : 'only approved ones. Every other round has a made-up result, and the TV says so.'}

  1. Open this on the laptop. It is the TV, and the link is only for you:   ${tv}
${resumed
    ? `  2. This goes on with your last match on this port. Phones come back by themselves, if their page is still open.
     Then press Continue on the laptop. To start over, stop this and add  --fresh`
    : `  2. Scan the code there with ${people === 1 ? 'a phone' : `${people} phones`} in the same Wi-Fi, or open:   ${join}
  3. Pick a seat on the phone. The colour is your team, so this is also how you choose a teammate.
  4. Press Start on the laptop, and then I'm ready on the phone.`}

  Stop:         Ctrl+C
  Go on later:  the same command again, then Continue on the laptop
  Start over:   the same command with  --fresh
  Saved in:     ${path.relative(root, dir)}
`);
