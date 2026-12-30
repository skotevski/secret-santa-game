import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { build as bundle } from 'esbuild';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildScreens, laptopFilesIn, looseSelectors, PUBLIC_FILES } from '../scripts/gameScreens';
import { findGames, writeGameLists } from '../scripts/games';
import type { GameRules, Outcome } from '../src/minigame-kit/contract';
import card from '../src/minigame-kit/template/game';
import bot from '../src/minigame-kit/template/bots';
import rules, { type State } from '../src/minigame-kit/template/server';
import { computerPlayer } from '../src/minigame-kit/players';
import { winShares } from '../src/minigame-kit/strategy';
import { asGame, Round } from './roundGames';
import { Table } from './table';
import { checkGame, checkOutcome, draws, isPlain, playGame, sidesFor, whoNotices, type TestGame } from '../src/minigame-kit/testing';

const repo = process.cwd();
const made: string[] = [];
let blank: string;

/** A project of its own, inside the ignored folder so that it finds the installed packages. */
function project(...ids: string[]): string {
  const root = mkdtempSync(path.join(repo, '.generated/test-'));
  made.push(root);
  cpSync(path.join(repo, 'src/minigame-kit'), path.join(root, 'src/minigame-kit'), { recursive: true });
  for (const id of ids) {
    cpSync(blank, path.join(root, 'src/minigames', id), { recursive: true });
    edit(root, `${id}/game.ts`, "id: 'blank'", `id: '${id}'`);
  }
  return root;
}
const at = (root: string, file: string) => path.join(root, 'src/minigames', file);
function edit(root: string, file: string, from: string, to: string): void {
  const text = readFileSync(at(root, file), 'utf8');
  if (!text.includes(from)) throw new Error(`${file} has no "${from}"`);
  writeFileSync(at(root, file), text.replace(from, () => to));
}
function add(root: string, file: string, text: string): void {
  mkdirSync(path.dirname(at(root, file)), { recursive: true });
  writeFileSync(at(root, file), (existsSync(at(root, file)) ? readFileSync(at(root, file), 'utf8') : '') + text);
}
const run = (root: string, script: string, ...args: string[]) => {
  const { status, stdout, stderr } = spawnSync(process.execPath, ['--import', 'tsx', path.join(repo, 'scripts', script), ...args], { cwd: root, encoding: 'utf8' });
  return { status, text: stdout + stderr };
};
const problem = (f: () => unknown): string => {
  try {
    f();
  } catch (err) {
    return (err as Error).message;
  }
  return 'nothing was wrong';
};

beforeAll(() => {
  const root = project();
  expect(run(root, 'game-new.ts', 'blank', 'Blank').status).toBe(0);
  blank = at(root, 'blank');
});
afterAll(() => made.forEach((root) => rmSync(root, { recursive: true, force: true })));

describe('finding games', () => {
  it('has the same list whatever was added first, and forgets a deleted game', () => {
    const [ab, ba] = [project('apple-cart', 'zebra-run'), project('zebra-run', 'apple-cart')];
    const lists = (root: string) => ['server-games.ts', 'screen-games.ts'].map((f) => readFileSync(path.join(root, '.generated', f), 'utf8')).join();
    expect(writeGameLists(ab).map((g) => g.card.id)).toEqual(['apple-cart', 'zebra-run']);
    writeGameLists(ba);
    expect(lists(ab)).toBe(lists(ba));
    rmSync(at(ab, 'apple-cart'), { recursive: true });
    expect(writeGameLists(ab).map((g) => g.card.id)).toEqual(['zebra-run']);
    expect(lists(ab)).not.toContain('apple-cart');
    rmSync(at(ab, 'zebra-run'), { recursive: true });
    expect(writeGameLists(ab)).toEqual([]);
  });

  it('works without a games folder', () => expect(findGames(project())).toEqual([]));

  const mistakes: [string, (root: string) => void, string][] = [
    ['the same id twice', (r) => cpSync(at(r, 'game-a'), at(r, 'game-a-copy'), { recursive: true }), '- src/minigames/game-a-copy: uses the same id as src/minigames/game-a'],
    ['another id than the folder', (r) => edit(r, 'game-a/game.ts', "id: 'game-a'", "id: 'game-b'"), 'says the id is "game-b", but the folder is "game-a"'],
    ['capital letters', (r) => mkdirSync(at(r, 'Game-B')), '- src/minigames/Game-B: the folder name must be lowercase words joined by dashes'],
    ['half a game', (r) => add(r, 'half/game.ts', 'x'), '- src/minigames/half: missing server.ts, Phone.tsx, Tv.tsx, bots.ts, rules.test.ts, README.md'],
    ['a loose file', (r) => add(r, 'index.ts', ''), 'src/minigames/index.ts: only game folders belong here'],
    ['a newer kit', (r) => edit(r, 'game-a/game.ts', 'kit: 1', 'kit: 2'), 'made for kit 2, but this is kit 1'],
    ['too many players', (r) => edit(r, 'game-a/game.ts', 'seconds:', 'players: [3, 11],\n  seconds:'), 'says 11 players, but a match has at most 10'],
    ['players that a format never has', (r) => edit(r, 'game-a/game.ts', 'seconds:', 'players: [6, 10],\n  seconds:'), "onePerTeam has 2 to 5 players, so it can't have 6 to 10"],
    ['players the wrong way round', (r) => edit(r, 'game-a/game.ts', 'seconds:', 'players: [6, 3],\n  seconds:'), 'the smallest and the largest number'],
    ['an unknown format', (r) => edit(r, 'game-a/game.ts', "'individual'", "'solo'"), 'formats must be one or more of'],
    ['an unknown skill', (r) => edit(r, 'game-a/game.ts', "'Memory'", "'Strength'"), 'skill must be one of Reflex'],
    ['motion control', (r) => edit(r, 'game-a/game.ts', "['touch']", "['motion']"), "controls must be ['touch']"],
    ['no time limit', (r) => edit(r, 'game-a/game.ts', 'seconds: 20', 'seconds: 0'), 'seconds must be more than 0'],
    ['an unknown entry', (r) => edit(r, 'game-a/game.ts', 'seconds:', 'coins: 9,\n  seconds:'), '"coins" isn\'t part of kit 1'],
    ['code in game.ts', (r) => edit(r, 'game-a/game.ts', 'rules: 1', 'rules: Date.now()'), "can't be read"],
    ['a function in game.ts', (r) => edit(r, 'game-a/game.ts', "title: 'Blank'", "title: () => 'Blank'"), 'one object with plain values'],
    ['a syntax error', (r) => add(r, 'game-a/server.ts', '}'), "can't be read"],
    ['a file without a place', (r) => add(r, 'game-a/helpers.ts', ''), 'src/minigames/game-a/helpers.ts: the kit has no place for this file'],
    ['a test that would never run', (r) => add(r, 'game-a/screen.test.tsx', "import { expect, it } from 'vitest';\nit('fails', () => expect(1).toBe(2));"), 'src/minigames/game-a/screen.test.tsx: this test would never run. Test files must end in .test.ts'],
    ['such a test in another folder', (r) => add(r, 'game-a/ui/card.spec.ts', ''), 'src/minigames/game-a/ui/card.spec.ts: this test would never run'],
    ['a link to somewhere else', (r) => symlinkSync(path.join(repo, 'package.json'), at(r, 'game-a/shared-link.ts')), 'only ordinary files, no links'],
    ['a missing picture', (r) => add(r, 'game-a/Tv.tsx', "import art from './assets/art.svg';"), "src/minigames/game-a/Tv.tsx: Could not resolve './assets/art.svg'"],
  ];
  it.each(mistakes)('refuses %s', (_, change, message) => {
    const root = project('game-a');
    change(root);
    expect(problem(() => writeGameLists(root))).toContain(message);
    expect(existsSync(path.join(root, '.generated'))).toBe(false);
  });

  it('lists every problem at once', () => {
    const root = project('game-a', 'game-b');
    edit(root, 'game-a/game.ts', 'kit: 1', 'kit: 3');
    edit(root, 'game-b/game.ts', "'Memory'", "'Strength'");
    expect(problem(() => findGames(root)).split('\n')).toHaveLength(3);
  });
});

describe('keeping answers on the laptop', () => {
  const imports: [string, string, string, string][] = [
    ['the rules', 'Phone.tsx', "import x from './server'; console.log(x);", 'may not import src/minigames/game-a/server.ts'],
    ['the rules as text', 'Tv.tsx', "import x from './server.ts?raw'; console.log(x);", 'may not import src/minigames/game-a/server.ts'],
    ['the rules later on', 'Phone.tsx', "void import('./server');", 'may not import src/minigames/game-a/server.ts'],
    ['the rules, once more', 'Phone.tsx', "export * from /* hm */ './server';", 'may not import src/minigames/game-a/server.ts'],
    ['a path that is put together', 'Phone.tsx', "const p = './ser' + 'ver'; void import(p);", 'import(…) needs a fixed path'],
    ['an address of a file', 'Phone.tsx', "console.log(new URL('./server.ts', import.meta.url));", 'may not use import.meta'],
    ['the pretend players', 'Tv.tsx', "import x from './bots'; console.log(x);", 'may not import src/minigames/game-a/bots.ts'],
    ['the rules in a computer player', 'bots.ts', "import rules from './server'; console.log(rules);", 'may not import src/minigames/game-a/server.ts'],
    ['answers in a computer player', 'bots.ts', "import type { State } from './server'; export type X = State;", 'may not import src/minigames/game-a/server.ts'],
    ['the test runner in a computer player', 'bots.ts', "import { draws } from '../../minigame-kit/testing'; export const x = draws(1);", 'may not import src/minigame-kit/testing'],
    ['chance in a computer player', 'bots.ts', 'export const x = () => Math.random();', 'may not use Math.random'],
    ['another game', 'Phone.tsx', "import X from '../game-b/Tv'; console.log(X);", 'may not import src/minigames/game-b/Tv'],
    ['only a type of another game', 'Phone.tsx', "import type { State } from '../game-b/server'; export type X = State;", 'may not import src/minigames/game-b/server'],
    ['a type of another game inline', 'rules.test.ts', "export type X = import('../game-b/server').State;", 'may not import src/minigames/game-b/server'],
    ['the match', 'Phone.tsx', "import { post } from '../../engine/foundation/ledger'; console.log(post);", 'may not import src/engine/foundation/ledger'],
    ['another package', 'Phone.tsx', "import { io } from 'socket.io-client'; console.log(io);", 'may not import socket.io-client'],
    ['the internet', 'Tv.tsx', "export const logo = 'https://example.com/logo.png';", 'uses https://example.com/logo.png, but the game has to work without the internet'],
    ['an address in shared.ts', 'shared.ts', "export const logo = 'https://example.com/logo.png';", 'uses https://example.com/logo.png, but the game has to work without the internet'],
    ['a font from the internet', 'style.module.css', "@import url('https://example.com/font.css');", 'uses https://example.com/font.css'],
    ['a picture from the internet', 'style.module.css', '.x { background: image-set("https://example.com/a.png" 1x); }', 'uses https://example.com/a.png'],
    ['an address without https', 'style.module.css', '.x { background: url(//example.com/a.png); }', 'may not import //example.com/a.png'],
    ['the rules as a picture', 'style.module.css', '.x { background: url(./server.ts); }', 'may not import src/minigames/game-a/server.ts'],
    ['the title in the rules', 'server.ts', "import card from './game'; export const x = card;", 'may not import src/minigames/game-a/game.ts'],
    ['the match in the rules', 'server.ts', "import { post } from '../../engine/foundation/ledger'; export const x = post;", 'may not import src/engine/foundation/ledger'],
    ['files in the rules', 'server.ts', "import fs from 'node:fs'; export const x = fs;", 'may not import node:fs'],
    ['the rules in shared.ts', 'shared.ts', "export { default } from './server';", 'may not import src/minigames/game-a/server.ts'],
    ['chance in the rules', 'server.ts', 'export const x = () => Math.random();', 'may not use Math.random'],
    ['the real time in the rules', 'server.ts', 'export const x = () => new Date().getTime() + Date.now();', 'may not use Date'],
    ['printing in the rules', 'server.ts', 'export const x = () => console.log(1);', 'may not use console'],
  ];
  it.each(imports)('refuses %s', (_, file, code, message) => {
    const root = project('game-a', 'game-b');
    add(root, `game-a/${file}`, `\n${code}\n`);
    expect(problem(() => findGames(root))).toContain(`- src/minigames/game-a/${file}: ${message}`);
  });

  it.each([
    ['a type', "import type { State } from './server'; export type X = State;"],
    ['a type in the middle', "export type X = import('./server').State;"],
    ['passing it on', "export { default as rules } from './server';"],
    ['passing everything on', "export * from './server';"],
    ['only running it', "import './server';"],
    ['later on', 'void import(`./server`);'],
    ['the old way', "import rules = require('./server'); console.log(rules);"],
  ])('finds an import by %s, and leaves text and comments alone', (_, code) => {
    const root = project('game-a');
    const prose = '\n// import x from "./server"\n/* export * from "./server" */\nexport const Prose = () => <p title=\'import "./server"\'>Choose from "A" and "B", or import("./server") {`from "./server"`} {/from "B"/.source}</p>;\n';
    add(root, 'game-a/Phone.tsx', prose);
    expect(findGames(root)).toHaveLength(1);
    add(root, 'game-a/Phone.tsx', `${code}\n`);
    expect(problem(() => findGames(root)).split('\n')).toEqual(["Minigames can't be loaded:", '- src/minigames/game-a/Phone.tsx: may not import src/minigames/game-a/server.ts']);
  });

  it('leaves text in the rules and styles alone', () => {
    const root = project('game-a');
    add(root, 'game-a/server.ts', "\nexport const words = ['Math.random()', `Date.now() and fetch(x)`, 'from \"A\"'];\nexport const when = (process: { Date: number }) => process.Date;\n");
    add(root, 'game-a/style.module.css', '\n.note::after { content: "from \'A\' url(./server.ts) @import \'x\'"; }\n');
    expect(findGames(root)).toHaveLength(1);
    add(root, 'game-a/style.module.css', '.other { composes: secret from "./server.ts"; }');
    expect(problem(() => findGames(root))).toContain('style.module.css: may not import src/minigames/game-a/server.ts');
  });

  it.each(['new Date', "Math['random']()", 'Object.values(Math)', '[1].map(fetch as never)', '{ Date }'])('finds %s in the rules', (code) => {
    const root = project('game-a');
    add(root, 'game-a/server.ts', `\nexport const x = () => (${code});\n`);
    expect(problem(() => findGames(root))).toContain('server.ts: may not use ');
  });

  it('allows everything the guide allows', () => {
    const root = project('game-a');
    add(root, 'game-a/server/words.json', '["one", "two"]');
    add(root, 'game-a/server/pick.ts', "import words from './words.json';\nexport const word = words[0]; // not from './server' and not Math.random()\n");
    add(root, 'game-a/server.ts', "\nexport { word } from './server/pick';\nexport const process = (update: number) => update;\nexport const note = 'the Date (today)';\n");
    add(root, 'game-a/assets/art.svg', '<svg xmlns="http://www.w3.org/2000/svg"/>');
    add(root, 'game-a/ui/Card.tsx', "import art from '../assets/art.svg';\nimport css from './card.module.css';\nexport const Card = () => <svg xmlns=\"http://www.w3.org/2000/svg\"><image href={art} className={css.card} /></svg>;\n");
    add(root, 'game-a/ui/card.module.css', '.card { background: url("../assets/art.svg"); }');
    add(root, 'game-a/Tv.tsx', "\nexport { Card } from './ui/Card';\n");
    expect(findGames(root)).toHaveLength(1);
  });

  it('sends the screens and pictures, but no answer and no pretend player', async () => {
    const root = project('game-a');
    add(root, 'game-a/server.ts', "\nexport const pool = ['PLANTED_ANSWER'];\n");
    add(root, 'game-a/bots.ts', "\nexport const note = 'PLANTED_BOT';\n");
    add(root, 'game-a/assets/art.svg', `<svg xmlns="http://www.w3.org/2000/svg"><title>PUBLIC_PICTURE</title>${'<g/>'.repeat(2_000)}</svg>`);
    edit(root, 'game-a/Tv.tsx', "import css from './style.module.css';", "import art from './assets/art.svg';\nimport css from './style.module.css';\nexport const picture = () => <img src={art} />;");
    edit(root, 'game-a/Tv.tsx', 'if (!result) return <p', 'if (!result) return <p title={art}');
    findGames(root);
    const { text } = await buildScreens(root, 'game-a');
    expect(text).toContain('PUBLIC_PICTURE');
    expect(text).toContain('Nobody found it.');
    expect(text).not.toContain('PLANTED');
  });

  // The first check would stop these too. This one looks at the finished files, in case it ever misses something.
  it.each([
    ['the rules', "import x from './server';\nconsole.log(x);\n", 'src/minigame-kit/server.ts\n- src/minigames/game-a/server.ts'],
    ['the rules as text', "import x from './server.ts?raw';\nconsole.log(x);\n", 'src/minigames/game-a/server.ts'],
    ['the pretend players', "import x from './bots';\nconsole.log(x);\n", 'src/minigames/game-a/bots.ts'],
    ['another game', "import X from '../game-b/Tv';\nconsole.log(X);\n", 'src/minigames/game-b/Tv.tsx'],
  ])('stops a build that has %s in it', async (_, code, file) => {
    const root = project('game-a', 'game-b');
    writeFileSync(at(root, 'game-a/Phone.tsx'), code + readFileSync(at(root, 'game-a/Phone.tsx'), 'utf8'));
    await expect(buildScreens(root, 'game-a')).rejects.toThrow(`These files must stay on the laptop, but a screen imports them:\n- ${file}`);
  });

  it('knows what the whole app may send', () => {
    const chunk = (...files: string[]) => [{ type: 'chunk', modules: Object.fromEntries(files.map((f) => [f, {}])) }] as never;
    expect(laptopFilesIn(chunk('/p/src/client/main.tsx', '/p/node_modules/react/index.js', '\0vite/helper', '/p/src/minigames/a/Phone.tsx', '/p/src/minigames/a/assets/b.svg?url'), '/p', PUBLIC_FILES)).toEqual([]);
    const secret = ['src/engine/match.ts', 'src/minigame-kit/testing.ts', 'src/minigames/a/server.ts', 'src/minigames/a/server/words.json', 'src/server/room.ts'];
    expect(laptopFilesIn(chunk(...secret.map((f) => `/p/${f}`)), '/p', PUBLIC_FILES)).toEqual(secret);
    expect(laptopFilesIn([{ type: 'asset', originalFileNames: ['src/minigames/a/server.ts'] }] as never, '/p', PUBLIC_FILES)).toEqual(['src/minigames/a/server.ts']);
  });
});

describe('styles', () => {
  it.each([
    ['.a__card{color:red}', []],
    ['@media (width>1px){.a__card button{color:red}}@keyframes a__pop{to{opacity:1}}', []],
    ['.a__card{& button{color:red}}.a__x::before{content:"}body{"}', []],
    ['button{color:red}', ['button']],
    ['.a__card,h1{color:red}', ['h1']],
    ['@media print{:root{--x:1}}', [':root']],
    ['body:has(.a__card){color:red}', ['body']],
    ['.b__card{color:red}', ['.b__card']],
  ])('%s', (css, loose) => expect(looseSelectors(css, 'a')).toEqual(loose));

  it('gives two games their own classes and refuses a rule for the whole app', async () => {
    const root = project('game-a', 'game-b');
    const [a, b] = [await buildScreens(root, 'game-a'), await buildScreens(root, 'game-b')];
    expect(a.text).toContain('.game-a__doors');
    expect(b.text).toContain('.game-b__doors');
    add(root, 'game-a/style.module.css', '\nbutton { color: red; }\n');
    await expect(buildScreens(root, 'game-a')).rejects.toThrow('would change the whole app. Give them a class from the game:\n- button');
  });
});

describe('fingerprint', () => {
  const change = (edits: (root: string) => void) => {
    const root = project('game-a');
    const [before] = findGames(root);
    edits(root);
    const [after] = findGames(root);
    return before.fingerprint === after.fingerprint;
  };
  it.each<[string, (root: string) => void]>([
    ['the look', (r) => ['Phone.tsx', 'Tv.tsx', 'style.module.css'].forEach((f) => add(r, `game-a/${f}`, '\n'))],
    ['the title', (r) => edit(r, 'game-a/game.ts', "title: 'Blank'", "title: 'New'")],
    ['the instructions', (r) => edit(r, 'game-a/game.ts', 'Watch the TV', 'Look at the TV')],
    ['the status', (r) => edit(r, 'game-a/game.ts', "'draft'", "'ready'")],
    ['the pretend players and tests', (r) => ['bots.ts', 'rules.test.ts'].forEach((f) => add(r, `game-a/${f}`, '\n'))],
    ['another game', (r) => cpSync(at(r, 'game-a'), at(r, 'zebra'), { recursive: true, filter: (f) => (f.endsWith('game.ts') ? (mkdirSync(at(r, 'zebra'), { recursive: true }), writeFileSync(at(r, 'zebra/game.ts'), readFileSync(f, 'utf8').replace("'game-a'", "'zebra'")), false) : true) })],
    ['Windows line endings', (r) => writeFileSync(at(r, 'game-a/server.ts'), readFileSync(at(r, 'game-a/server.ts'), 'utf8').replaceAll('\n', '\r\n'))],
  ])('stays the same with %s', (_, edits) => expect(change(edits)).toBe(true));

  it.each<[string, (root: string) => void]>([
    ['a rule that nothing uses', (r) => add(r, 'game-a/server.ts', '\nexport const rare = (n: number) => (n > 99 ? 1 : 0);\n')],
    ['a number both halves use', (r) => edit(r, 'game-a/shared.ts', 'DOORS = 3', 'DOORS = 4')],
    ['the kit half that rules use', (r) => add(r, '../minigame-kit/server.ts', '\n')],
    ['the formats', (r) => edit(r, 'game-a/game.ts', "['individual', 'onePerTeam']", "['individual']")],
    ['the length', (r) => edit(r, 'game-a/game.ts', 'seconds: 20', 'seconds: 21')],
    ['the players', (r) => edit(r, 'game-a/game.ts', 'seconds:', 'players: [3, 5],\n  seconds:')],
    ['the skill', (r) => edit(r, 'game-a/game.ts', "'Memory'", "'Luck'")],
    ['the rules number', (r) => edit(r, 'game-a/game.ts', 'rules: 1', 'rules: 2')],
  ])('changes with %s', (_, edits) => expect(change(edits)).toBe(false));
});

describe('the shared tester', () => {
  const starter: TestGame = { card, rules, bot };
  type Rules = GameRules<State, any, any, any>;
  const broken = (changes: Partial<Rules>, more: Partial<TestGame> = {}) => problem(() => checkGame({ ...starter, ...more, rules: { ...rules, ...changes } }, 1));

  it('passes the starter in every group from 3 to 10', () => {
    const report = checkGame(starter);
    expect(report.sizes).toEqual([2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(report.ties).toBeGreaterThan(0);
    expect(report.ordinary).toBe(60);
    expect(checkGame({ ...starter, bot: () => ({ phone }) => (phone.open && phone.mine === null ? { door: 1 } : null) }).withoutWinner).toBeGreaterThan(0);
  });

  let counter = 0;
  it.each<[string, () => string, string]>([
    ['chance of its own', () => broken({ setup: (s) => ({ ...rules.setup(s), prize: 1 + (counter++ % 3) }) }), 'the same seed gave a different game'],
    ['a state that a restart would lose', () => broken({ setup: (s) => ({ ...rules.setup(s), when: new Date(0) }) as State }), 'setup must return plain data'],
    ['a changed old state', () => broken({ input: (s, p, d, at) => { const next = rules.input(s, p, d); if (!('refused' in next)) s.picks[p] = 1; return next; } }), 'input changed the state it was given'],
    ['a view that changes the state', () => broken({ tvView: (s) => { s.gone.push('x'); return {}; } }), 'tvView changed the state it was given'],
    ['nonsense as a move', () => broken({ input: (s, p) => ({ ...s, picks: { ...s.picks, [p]: 1 } }) }), 'makes no sense, but input accepted it'],
    ['a refusal that says too much', () => broken({ input: (s) => ({ refused: `The prize is behind ${s.prize}` }) }), 'a refusal is a short code'],
    ['waiting for somebody who left', () => broken({ away: (s) => s }), 'still waited for them until its time was up'],
    ['never ending', () => broken({ finished: () => false }), 'everyone had made their moves'],
    ['taking back what somebody did', () => broken({ away: (s, p, gone, t) => { const { [p]: _, ...picks } = s.picks; return { ...rules.away(s, p, gone), picks }; } }), 'away took back what'],
    ['a clock that stands still', () => broken({ nextAt: () => 500 }), 'nextAt still says 500'],
    ['a win for somebody who was left out', () => broken({
      // The lowest score wins, and somebody who never took part has 0.
      outcome: (s) => {
        const scores = Object.fromEntries(s.sides.flat().map((p) => [p, s.picks[p] ?? 0]));
        const sums = s.sides.map((side) => side.reduce((sum, p) => sum + scores[p], 0));
        return { winners: sums.flatMap((sum, i) => (sum === Math.min(...sums) ? [i] : [])), scores, details: null };
      },
    }), 'the outcome counts on them'],
    ['an empty list of winners', () => broken({ outcome: (s) => ({ ...rules.outcome(s), winners: [] }) }), "Say 'none' if nobody won"],
    ['a player without a score', () => broken({ outcome: (s) => ({ ...rules.outcome(s), scores: {} }) }), 'one score for each player'],
    ['a crash', () => broken({ phoneView: () => { throw new Error('oops'); } }), 'the game crashed: Error: oops'],
    ['computer players who do nothing', () => broken({}, { bot: () => () => null }), 'never made a move'],
    ['computer players who only get refused', () => broken({}, { bot: () => () => ({ door: 9 }) }), 'every move of the computer players was refused'],
    ['computer players who share what they see', () => { let shared = 0; return broken({}, { bot: ({ me }) => ({ phone }) => (me === 'p1' && shared++, phone.open && phone.mine === null ? { door: 1 + (shared % 3) } : null) }); }, 'moved differently when it was alone with its own screens'],
    ['fresh content that is always the same', () => broken({ setup: ({ sides }) => ({ sides, prize: 1, step: 'wait', picks: {}, gone: [] }) }), 'setup never uses draw'],
  ])('catches %s', (_, result, message) => expect(result()).toContain(message));

  it('notices a computer player that sits out one kind of game', () => {
    const quiet = (sitsOut: (tv: { count: number }, me: string) => boolean) => {
      const real: TestGame['bot'] = (seat) => {
        const play = bot(seat);
        return (now) => (sitsOut(now.tv, seat.me) ? null : play(now));
      };
      return broken({ tvView: (s) => ({ ...rules.tvView(s), count: s.sides.length }) }, { bot: real });
    };
    expect(quiet(() => false)).toBe('nothing was wrong');
    expect(quiet((tv) => tv.count === 2)).toMatch(/never made a move that counted in 20 games[\s\S]*onePerTeam, side 1 of 2, sides of 1, 1/);
    expect(quiet((tv, me) => tv.count === 7 && me === 'p3')).toMatch(/never made a move[\s\S]*side 3 of 7/);
  });

  it('lets a computer player pass now and then, and still tests people who leave', () => {
    const sometimes: TestGame['bot'] = (seat) => {
      const passes = seat.draw() < 0.5;
      const play = bot(seat);
      return (now) => (passes ? null : play(now));
    };
    const report = checkGame({ ...starter, bot: sometimes });
    expect(report).toMatchObject({ ordinary: 60, sizes: [2, 3, 4, 5, 6, 7, 8, 9, 10] });
    expect(report.games).toBeGreaterThanOrEqual(380);
    // Nobody moved in some of these games, and leaving is still tried in them.
    expect(broken({ away: () => { throw new Error('left'); } }, { bot: sometimes })).toContain('left');
  });

  it('plays one scripted person against one computer player that tries to win', () => {
    const picks = (right: boolean): TestGame['bot'] => () => {
      let shown = 1;
      return ({ t, tv }) => ((shown = tv.shown ?? shown), t === 2_500 ? { door: right ? shown : (shown % 3) + 1 } : null);
    };
    const wins = (right: boolean) => {
      const played = Array.from({ length: 50 }, (_, seed) => playGame(starter, [['person'], ['computer']], seed, { bots: { person: picks(right) } }));
      expect(played.every(({ moved }) => moved.includes('person') && moved.includes('computer'))).toBe(true);
      return [0, 1].map((side) => played.filter(({ outcome }) => outcome.winners !== 'none' && outcome.winners.includes(side)).length);
    };
    expect(wins(true)[0]).toBe(50);
    const [person, computer] = wins(false);
    expect(person).toBe(0);
    expect(computer).toBeGreaterThan(35);
  });

  it('follows deadlines in the order a match will use', () => {
    // A light goes on at 1 s and off at 2 s. Pressing counts only in between.
    interface Light { on: boolean; step: number; hits: string[]; seen: number[]; people: string[] }
    const light: GameRules<Light, unknown, unknown, unknown> = {
      setup: ({ sides }) => ({ on: false, step: 0, hits: [], seen: [], people: sides.flat() }),
      input: (s, p, d, at) => ((d as { press?: boolean } | null)?.press !== true ? { refused: 'not_a_press' } : !s.on ? { refused: 'light_is_off' } : { ...s, hits: [...new Set([...s.hits, p])], seen: [...s.seen, at] }),
      nextAt: ({ step }) => [1_000, 2_000][step] ?? null,
      advance: (s) => ({ ...s, step: s.step + 1, on: s.step === 0 }),
      away: (s) => s,
      finished: ({ step }) => step === 2,
      tvView: ({ on }) => ({ on }),
      phoneView: () => ({}),
      outcome: ({ hits, people }) => ({ winners: hits.length ? hits.map((p) => people.indexOf(p)) : 'none', scores: Object.fromEntries(people.map((p) => [p, Number(hits.includes(p))])), details: null }),
    };
    const game: TestGame = { card: { ...card, restart: 'same', seconds: 5 }, rules: light, bot: () => ({ t }) => (t === 900 || t === 1_500 ? { press: true } : null) };
    const played = playGame(game, [['a'], ['b']], 1);
    expect(played).toMatchObject({ accepted: 2, endedAt: 2_000, outcome: { winners: [0, 1] } });
    expect(checkGame(game).games).toBeGreaterThan(100);
  });

  it('gives every player and every seed luck of its own', () => {
    const first = [1, 2, 3, 4, 5].flatMap((seed) => ['game', 'player p1', 'player p2', 'delay'].map((name) => draws(seed, name)()));
    expect(new Set(first.map((n) => n.toFixed(3))).size).toBe(20);
    // Somebody who only guesses finds the prize in about one game of three.
    const guess: TestGame['bot'] = ({ draw }) => ({ phone }) => (phone.open && phone.mine === null ? { door: 1 + Math.floor(draw() * 3) } : null);
    const found = Array.from({ length: 300 }, (_, seed) => playGame({ ...starter, bot: guess }, [['a'], ['b']], seed).outcome.scores.a!).reduce((a, b) => a + b);
    expect(found).toBeGreaterThan(75);
    expect(found).toBeLessThan(125);
  });

  it('can put weaker players or scripted people in any seat', () => {
    const lazy: TestGame['bot'] = () => () => null;
    const share = winShares(starter, lazy);
    expect(share.weak).toBe(0);
    expect(share.real).toBeGreaterThan(0.7);
    const person: TestGame['bot'] = () => ({ t }) => (t === 2_500 ? { door: 1 } : null);
    const { seats } = playGame(starter, [['a'], ['b'], ['c']], 1, { bots: { a: person, c: person } });
    expect(['a', 'b', 'c'].map((p) => seats[p].filter(({ move }) => move !== null).map(({ t }) => t === 2_500))).toEqual([[true], [false], [true]]);
  });

  it('shows a computer player nothing sooner than a person could react', () => {
    const play = computerPlayer<number, string>(() => ({ phone, tv }) => ({ phone, tv }), 'a', () => 0);
    expect([0, 100, 200, 300, 400].map((t) => play(t, t, `tv ${t}`))).toEqual([null, null, { phone: 0, tv: 'tv 0' }, { phone: 100, tv: 'tv 100' }, { phone: 200, tv: 'tv 200' }]);
  });

  it('builds the sides like a match does', () => {
    const half = () => 0.5;
    expect(sidesFor('team', [3, 2], half)).toEqual([['p1', 'p2', 'p3'], ['p4', 'p5']]);
    expect(sidesFor('onePerTeam', [3, 2, 1], half)).toEqual([['p2'], ['p5'], ['p6']]);
    expect(sidesFor('asymmetric', [2, 2], half).map((s) => s.length)).toEqual([1, 3]);
    expect(sidesFor('alliance', [3, 2, 2], half).map((s) => s.length)).toEqual([3, 4]);
  });

  it('checks winners against the sides', () => {
    const sides = [['a', 'b'], ['c']];
    const outcome = (winners: Outcome['winners'], c: number | null = 1): Outcome => ({ winners, scores: { a: 1, b: null, c }, details: {} });
    for (const good of [outcome([0]), outcome([0, 1]), outcome('none')]) expect(() => checkOutcome(good, sides)).not.toThrow();
    for (const bad of [outcome([2]), outcome([0, 0]), outcome([0.5]), outcome([1], null), outcome('nobody' as 'none')]) expect(() => checkOutcome(bad, sides)).toThrow();
  });

  it('knows what a restart keeps', () => {
    for (const good of [null, 0, 'x', [1, [2]], { a: { b: null } }]) expect(isPlain(good)).toBe(true);
    for (const bad of [undefined, NaN, Infinity, () => 1, new Date(), new Map(), [undefined], { a: undefined }, 1n]) expect(isPlain(bad)).toBe(false);
  });

  it('sees who can tell two games apart', () => {
    const state: State = { sides: [['a'], ['b']], prize: 1, step: 'pick', picks: { a: 1 }, gone: [] };
    const people = ['a', 'b'];
    const other = { ...state, prize: 2 };
    expect(whoNotices(rules, state, other, people, 0)).toEqual([]);
    expect(whoNotices(rules, state, other, people, 0, true)).toEqual(['result']);
    expect(whoNotices(rules, state, { ...state, picks: { a: 3 } }, people, 0)).toEqual(['a']);
    const leaky: Rules = { ...rules, tvView: ({ prize }) => ({ prize }), watchView: ({ prize }) => prize };
    expect(whoNotices(leaky, state, other, people, 0)).toEqual(['tv', 'watch']);
  });
});

it('the starter plays through a real match, unchanged', () => {
  const t = Table.open(5, { games: [{ ...asGame('starter', rules), card: { ...card, status: 'ready' } }], rounds: 3, seed: 4 });
  for (let round = 1; round <= 3; round++) {
    const r = Round.live(t);
    expect(r.mg).toMatchObject({ round, game: { id: 'starter' } });
    const { prize } = r.secret.state as State;
    r.players.forEach((p, i) => expect(r.move(p, { door: i === 0 ? prize : (prize % 3) + 1 }, 8_000 + i)).toMatchObject({ ok: true }));
    const [winner] = r.players;
    r.pay();
    expect(t.pub.game).toMatchObject({ simulated: false, ended: 'won', winners: [winner] });
    t.step();
  }
  expect(t.pub.phase).toBe('finished');
});

describe('the commands', () => {
  it('refuses a bad name or a folder that exists', () => {
    const root = project('game-a');
    for (const args of [['Balloon', 'X'], ['../x', 'X'], ['x'], ['x', "It's"], ['balloon', 'race', 'x']]) expect(run(root, 'game-new.ts', ...args)).toMatchObject({ status: 1, text: expect.stringContaining('Usage') });
    expect(run(root, 'game-new.ts', 'game-a', 'X')).toMatchObject({ status: 1, text: expect.stringContaining('already exists') });
  });

  it.each(['Choose from "A" and "B"', 'import "./server"', 'Date.now() // Math.random()', '</p> {x} `$1 ${y}`', 'Où est l’Éléphant?'])('makes a game called %s', (title) => {
    const root = project();
    expect(run(root, 'game-new.ts', 'game-a', title).status).toBe(0);
    expect(findGames(root).map(({ card }) => card.title)).toEqual([title]);
  });

  it('lists what a match with this seed plays, the same as the match itself', { timeout: 60_000 }, () => {
    const root = project('game-a', 'game-b', 'game-c');
    const list = (...args: string[]) => run(root, 'game-list.ts', ...args);
    const rows = (text: string) => text.trim().split('\n').slice(2, -1).map((line) => line.split(/ {2,}/));
    const args = (seed: number, players: number, rounds: number, ...more: string[]) => ['--seed', `${seed}`, '--players', `${players}`, '--rounds', `${rounds}`, ...more];
    // Only drafts: everything is made up, and says so.
    const drafts = list(...args(4242, 4, 10));
    expect(drafts.status).toBe(0);
    expect(rows(drafts.text)).toHaveLength(10);
    expect(rows(drafts.text).every(([, , game, why]) => game === 'simulated' && why === 'no ready game fits')).toBe(true);

    for (const id of ['game-a', 'game-c']) edit(root, `${id}/game.ts`, "status: 'draft'", "status: 'ready'");
    edit(root, 'game-c/game.ts', "formats: ['individual', 'onePerTeam']", "formats: ['individual']");
    const cases: [number, number, number, boolean][] = [[4242, 4, 10, false], [7, 7, 20, false], [7, 7, 20, true], [99, 9, 12, true], [4242, 3, 1, false]];
    for (const [seed, players, rounds, trio] of cases) {
      const command = args(seed, players, rounds, ...(trio ? ['--trio'] : []));
      const first = list(...command);
      expect(first.status, first.text).toBe(0);
      if (seed === 4242) expect(list(...command)).toEqual(first);
      const found = findGames(root);
      const games = found.map(({ card: c, fingerprint }) => ({ card: c, fingerprint, rules }));
      const t = Table.open(players, { seed, rounds, trio, games: games.filter((g) => g.card.status === 'ready').reverse() });
      expect(rows(first.text).map(([round, who, game, format]) => [Number(round), who, game, format]), command.join(' ')).toEqual(
        t.play.picks.map((pick, i) => [i + 1, t.play.games[i].everyone ? 'everyone' : 'one per team', pick?.game ?? 'simulated', pick?.format ?? 'no ready game fits']),
      );
      for (const [, , game, , , fingerprint] of rows(first.text)) if (game !== 'simulated') expect(fingerprint).toBe(found.find((g) => g.card.id === game)!.fingerprint);
      expect(first.text).not.toContain('game-b');
      expect(t.play.picks.at(-1)).not.toBeNull();
    }

    for (const [bad, says] of [
      [['--seed', '1'], '--players is missing'],
      [args(1, 2, 5), '--players must be a whole number from 3 to 10'],
      [args(1, 11, 5), '--players must be a whole number from 3 to 10'],
      [args(1, 4, 0), '--rounds must be a whole number from 1 to 100'],
      [args(1, 4, 101), '--rounds must be'],
      [args(4294967296, 4, 5), '--seed must be'],
      [['--seed', '1.5', '--players', '4', '--rounds', '5'], '--seed must be'],
      [args(1, 8, 5, '--trio'), '--trio is only for 7 or 9 players'],
      [args(1, 4, 5, '--games'), '--games'],
    ] as const) expect(list(...bad), bad.join(' ')).toMatchObject({ status: 1, text: expect.stringContaining(says) });
  });

  it('shows the same games in every tool, runs the tests of a game and notices when they fail', { timeout: 60_000 }, async () => {
    const root = project('game-a', 'game-b');
    for (const file of ['src', 'scripts', 'index.html', 'package.json', 'tsconfig.json', 'vite.config.ts']) cpSync(path.join(repo, file), path.join(root, file), { recursive: true, filter: (f) => !f.startsWith(path.join(repo, 'src/minigames')) });
    symlinkSync(path.join(repo, 'node_modules'), path.join(root, 'node_modules'));
    const git = (...args: string[]) => execFileSync('git', ['-c', 'user.name=test', '-c', 'user.email=test@example.com', ...args], { cwd: root, encoding: 'utf8' });
    writeFileSync(path.join(root, '.gitignore'), 'node_modules\n.generated\ndist\n');
    git('init', '-q');
    git('add', '-A');
    git('commit', '-qm', 'kit');

    const list = run(root, 'game-list.ts');
    expect(list.text.trim().split('\n').map((line) => line.split('  ')[0])).toEqual(['game-a', 'game-b']);
    writeFileSync(path.join(root, 'ids.ts'), "import { SERVER_GAMES } from './.generated/server-games';\nconsole.log(SERVER_GAMES.map((g) => `${g.card.id} ${g.fingerprint}`).join());\n");
    await bundle({ absWorkingDir: root, entryPoints: ['ids.ts'], bundle: true, platform: 'node', format: 'esm', packages: 'external', outfile: 'dist/ids.mjs' });
    const node = (...args: string[]) => execFileSync(process.execPath, args, { cwd: root, encoding: 'utf8' }).trim();
    const ids = node('dist/ids.mjs');
    expect(ids).toBe(findGames(root).map((g) => `${g.card.id} ${g.fingerprint}`).join());
    expect(node('--import', 'tsx', 'ids.ts')).toBe(ids);
    rmSync(path.join(root, 'ids.ts'));

    const good = run(root, 'game-check.ts');
    expect(good.text).toContain('4 of your own');
    expect(good.text.match(/ok {4}screens/g)).toHaveLength(2);
    expect(good.status).toBe(0);

    add(root, 'game-a/README.md', '\nMore.\n');
    expect(run(root, 'game-check.ts', 'game-a', '--since', 'HEAD').status).toBe(0);
    add(root, 'game-b/README.md', '\nMore.\n');
    expect(run(root, 'game-check.ts', 'game-a', '--since', 'HEAD')).toMatchObject({ status: 1, text: expect.stringContaining('src/minigames/game-b/README.md') });

    add(root, 'game-a/more.test.ts', "import { expect, it } from 'vitest';\nit('adds up', () => expect(1 + 1).toBe(3));\n");
    expect(run(root, 'game-check.ts', 'game-a')).toMatchObject({ status: 1, text: expect.stringContaining('adds up') });
    edit(root, 'game-a/more.test.ts', 'toBe(3)', 'toBe(2)');
    expect(run(root, 'game-check.ts', 'game-a')).toMatchObject({ status: 0, text: expect.stringContaining('5 of your own') });

    edit(root, 'game-a/rules.test.ts', "toBe('none')", "toBe('somebody')");
    expect(run(root, 'game-check.ts', 'game-a')).toMatchObject({ status: 1, text: expect.stringContaining('has no winner if nobody finds the prize') });
    writeFileSync(at(root, 'game-a/rules.test.ts'), "import { it } from 'vitest';\nit('is fine', () => {});\n");
    expect(run(root, 'game-check.ts', 'game-a')).toMatchObject({ status: 1, text: expect.stringContaining('says nothing about secrets') });
    const kit = "import { it } from 'vitest';\nimport { noSecrets } from '../../minigame-kit/secrets';\nimport { noWeakControl } from '../../minigame-kit/strategy';\nit('is fine', () => {});\nnoSecrets('everything is on the TV');\n";
    writeFileSync(at(root, 'game-a/rules.test.ts'), `${kit}noWeakControl('it is pure luck');\n`);
    expect(run(root, 'game-check.ts', 'game-a')).toMatchObject({ status: 1, text: expect.stringContaining('how the computer players try to win') });
    writeFileSync(at(root, 'game-a/rules.test.ts'), '');
    expect(run(root, 'game-check.ts', 'game-a')).toMatchObject({ status: 1, text: expect.stringContaining('FAIL  tests') });
    edit(root, 'game-b/Phone.tsx', 'view.mine', 'view.yours');
    expect(run(root, 'game-check.ts', 'game-b')).toMatchObject({ status: 1, text: expect.stringContaining('FAIL  types') });
    expect(run(root, 'game-check.ts', 'nothing')).toMatchObject({ status: 1, text: expect.stringContaining('There is no game') });
  });
});
