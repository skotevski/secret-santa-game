import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import vm from 'node:vm';
import { buildSync, transformSync } from 'esbuild';
import { FORMAT_SIZES, isPlain } from '../src/minigame-kit/testing';
import { SKILLS } from '../src/shared/betting';
import type { GameCard } from '../src/minigame-kit/contract';
import { checkFiles } from './gameFiles';

/**
 * Finds every minigame folder, checks it and writes the two lists that the server and the screens import. Vite,
 * Vitest and the type check all start with this, so nobody keeps a list and every tool sees the same games.
 */
export const GAMES_DIR = 'src/minigames';
const KIT = 1;
const NEEDED = ['game.ts', 'server.ts', 'Phone.tsx', 'Tv.tsx', 'bots.ts', 'rules.test.ts', 'README.md'];
export const GAME_ID = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;
const MAX_PLAYERS = 10;
const MAX_SECONDS = 180;

export interface FoundGame {
  card: GameCard;
  /** Changes with anything that could change a result, and with nothing else. */
  fingerprint: string;
}

/** Reads game.ts without running any of the project. It may only hold plain values. */
function readCard(root: string, folder: string): GameCard {
  const file = `${folder}/game.ts`;
  const { code } = transformSync(readFileSync(path.join(root, file), 'utf8'), { loader: 'ts', format: 'cjs', sourcefile: file, logLevel: 'silent' });
  const module = { exports: {} as { default?: unknown } };
  const none = undefined;
  vm.runInNewContext(code, { module, exports: module.exports, Math: none, Date: none, require: (name: string) => { throw new Error(`it imports '${name}'`); } }, { timeout: 1_000 });
  const card = module.exports.default;
  if (!card || typeof card !== 'object' || !isPlain(card)) throw new Error('its default export must be one object with plain values');
  return JSON.parse(JSON.stringify(card)) as GameCard;
}

function cardProblems(card: GameCard, folderName: string): string[] {
  if (card.kit !== KIT) return [`made for kit ${card.kit}, but this is kit ${KIT}`];
  const problems: string[] = [];
  const need = (ok: boolean, problem: string) => void (ok || problems.push(`game.ts: ${problem}`));
  const text = (value: unknown) => typeof value === 'string' && value.trim().length > 0;
  if (card.id !== folderName) problems.push(`game.ts says the id is "${card.id}", but the folder is "${folderName}"`);
  need(Number.isInteger(card.rules) && card.rules > 0, 'rules must be 1 or a higher whole number');
  need(card.status === 'draft' || card.status === 'ready', "status must be 'draft' or 'ready'");
  need(text(card.title) && card.title.length <= 40, 'it needs a title of at most 40 letters');
  need(SKILLS.some(({ name }) => name === card.skill), `skill must be one of ${SKILLS.map(({ name }) => name).join(', ')}`);
  need(JSON.stringify(card.controls) === '["touch"]', "controls must be ['touch']. Kit 1 has nothing else");
  need(Number.isFinite(card.seconds) && card.seconds > 0 && card.seconds <= MAX_SECONDS, `seconds must be more than 0 and at most ${MAX_SECONDS}`);
  need(card.restart === 'same' || card.restart === 'fresh', "restart must be 'same' or 'fresh'");
  need(Array.isArray(card.howTo) && card.howTo.length > 0 && card.howTo.every(text), 'howTo needs at least one sentence');
  const formats = Array.isArray(card.formats) ? card.formats : [];
  need(formats.length > 0 && new Set(formats).size === formats.length && formats.every((f) => Object.hasOwn(FORMAT_SIZES, f)), `formats must be one or more of ${Object.keys(FORMAT_SIZES).join(', ')}`);
  if (card.players !== undefined) {
    const [min, max] = Array.isArray(card.players) ? card.players : [NaN, NaN];
    if (!Number.isInteger(min) || !Number.isInteger(max) || card.players.length !== 2 || min < 2 || min > max) problems.push('game.ts: players must be the smallest and the largest number, like [3, 10]');
    else if (max > MAX_PLAYERS) problems.push(`game.ts says ${max} players, but a match has at most ${MAX_PLAYERS}`);
    else
      for (const format of formats) {
        const [least, most] = FORMAT_SIZES[format] ?? [min, max];
        need(max >= least && min <= most, `${format} has ${least} to ${most} players, so it can't have ${min} to ${max}`);
      }
  }
  const known = ['id', 'kit', 'rules', 'status', 'title', 'skill', 'formats', 'players', 'controls', 'seconds', 'restart', 'howTo'];
  for (const key of Object.keys(card)) need(known.includes(key), `"${key}" isn't part of kit ${KIT}`);
  return problems;
}

/** What the match reads from the card. Not the title, the instructions or the status, which can't change a result. */
const COUNTS = ['id', 'kit', 'rules', 'formats', 'players', 'controls', 'seconds', 'restart', 'skill'] as const;

/** From the text of server.ts, everything it imports and the values above. Line endings don't count. */
export function fingerprint(root: string, card: GameCard): string {
  const { metafile } = buildSync({ absWorkingDir: root, entryPoints: [`${GAMES_DIR}/${card.id}/server.ts`], bundle: true, write: false, metafile: true, platform: 'node', format: 'esm', packages: 'external', outdir: 'out', logLevel: 'silent' });
  const hash = createHash('sha256');
  for (const file of Object.keys(metafile.inputs).sort()) hash.update(`${file}\0${readFileSync(path.join(root, file), 'utf8').replaceAll('\r\n', '\n')}\0`);
  return hash.update(JSON.stringify(COUNTS.map((key) => card[key] ?? null))).digest('hex').slice(0, 12);
}

const firstLine = (err: unknown) => ((err as { errors?: { text: string }[] }).errors?.[0]?.text ?? (err as Error).message).split('\n')[0];

/** Every game, sorted by id. Throws one error that lists everything wrong in any folder. */
export function findGames(root = process.cwd()): FoundGame[] {
  const dir = path.join(root, GAMES_DIR);
  const problems: string[] = [];
  const games: FoundGame[] = [];
  const owners = new Map<string, string>();
  const names = existsSync(dir) ? readdirSync(dir, { withFileTypes: true }).filter((e) => !e.name.startsWith('.')) : [];
  // By code, not by language, so the order is the same on every laptop.
  for (const entry of names.sort((a, b) => (a.name < b.name ? -1 : 1))) {
    const folder = `${GAMES_DIR}/${entry.name}`;
    const found: string[] = [];
    if (!entry.isDirectory()) found.push('only game folders belong here');
    else {
      if (!GAME_ID.test(entry.name)) found.push('the folder name must be lowercase words joined by dashes');
      const missing = NEEDED.filter((file) => !existsSync(path.join(dir, entry.name, file)));
      if (missing.length) found.push(`missing ${missing.join(', ')}`);
      else {
        try {
          const card = readCard(root, folder);
          found.push(...cardProblems(card, entry.name));
          const owner = owners.get(String(card.id).toLowerCase());
          if (owner) found.push(`uses the same id as ${owner}`);
          else owners.set(String(card.id).toLowerCase(), folder);
          found.push(...checkFiles(root, folder));
          if (!found.length) games.push({ card, fingerprint: fingerprint(root, card) });
        } catch (err) {
          found.push(`can't be read: ${firstLine(err)}`);
        }
      }
    }
    problems.push(...found.map((problem) => `- ${problem.startsWith(`${folder}/`) ? problem : `${folder}: ${problem}`}`));
  }
  if (problems.length) throw new Error(`Minigames can't be loaded:\n${problems.join('\n')}`);
  return games;
}

/** Replaces a file in one step, and only if it changes, so tools running at the same time never see half of it. */
function put(file: string, text: string): void {
  if (existsSync(file) && readFileSync(file, 'utf8') === text) return;
  const part = `${file}.${process.pid}.tmp`;
  writeFileSync(part, text);
  renameSync(part, file);
}

/** The commit this code is from, so a message about an old save can say which code opens it. `+` means with changes. */
function codeVersion(root: string): string {
  const git = (...args: string[]) => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  try {
    return git('rev-parse', '--short=12', 'HEAD') + (git('status', '--porcelain', '--', 'src', 'scripts') ? '+' : '');
  } catch {
    return 'unknown';
  }
}

/** Writes both lists into .generated/, which Git ignores. */
export function writeGameLists(root = process.cwd()): FoundGame[] {
  const games = findGames(root);
  const out = path.join(root, '.generated');
  mkdirSync(out, { recursive: true });
  const note = '// Written by scripts/games.ts from the folders in src/minigames. Don’t edit it.\n';
  const from = (id: string, file: string) => `'../${GAMES_DIR}/${id}/${file}'`;
  const imports = (file: string, name: string) => games.map(({ card }, i) => `import ${name}${i} from ${from(card.id, file)};\n`).join('');
  put(
    path.join(out, 'server-games.ts'),
    `${note}import type { GameCard, GameRules } from '../src/minigame-kit/contract';\n${imports('game', 'card')}${imports('server', 'rules')}
export const SERVER_GAMES: { card: GameCard; rules: GameRules<any, any, any, any>; fingerprint: string }[] = [
${games.map(({ fingerprint }, i) => `  { card: card${i}, rules: rules${i}, fingerprint: '${fingerprint}' },\n`).join('')}];\n`,
  );
  put(path.join(out, 'code-version.ts'), `${note.replace('from the folders in src/minigames', 'as the code is built')}export const CODE_VERSION = '${codeVersion(root)}';\n`);
  put(
    path.join(out, 'screen-games.ts'),
    `${note}import type { ComponentType } from 'react';\nimport type { GameCard, PhoneProps, TvProps, WatchProps } from '../src/minigame-kit/contract';\n${imports('game', 'card')}
type Load<Props> = () => Promise<{ default: ComponentType<Props>; Watch?: ComponentType<WatchProps<any>> }>;
export const SCREEN_GAMES: { card: GameCard; Phone: Load<PhoneProps<any, any>>; Tv: Load<TvProps<any, any>> }[] = [
${games.map(({ card }, i) => `  { card: card${i}, Phone: () => import(${from(card.id, 'Phone')}), Tv: () => import(${from(card.id, 'Tv')}) },\n`).join('')}];\n`,
  );
  return games;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    writeGameLists();
  } catch (err) {
    console.error((err as Error).message);
    process.exit(1);
  }
}
