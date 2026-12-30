import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { checkGame, type TestGame } from '../src/minigame-kit/testing';
import { buildScreens } from './gameScreens';
import { GAMES_DIR, writeGameLists, type FoundGame } from './games';

// npm run game:check [-- <id>] [--since <commit>]
const root = process.cwd();
const ok = (what: string, detail: string) => console.log(`  ok    ${what.padEnd(9)}${detail}`);
const fail = (what: string, detail: string): never => {
  console.error(`  FAIL  ${what.padEnd(9)}${detail.replace(/\n/g, `\n${' '.repeat(17)}`)}`);
  process.exit(1);
};
const usage = (problem: string): never => {
  console.error(`${problem}\nUsage: npm run game:check                      every game\n       npm run game:check -- <id>              one game\n       npm run game:check -- <id> --since <commit>   and nothing outside its folder has changed`);
  process.exit(1);
};
const tool = (name: string, args: string[]) => spawnSync(process.execPath, [path.join(root, 'node_modules', name), ...args], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 26 });

let args: { positionals: string[]; values: { since?: string } };
try {
  args = parseArgs({ allowPositionals: true, options: { since: { type: 'string' } } });
} catch (err) {
  args = usage((err as Error).message);
}
const [id, ...extra] = args.positionals;
const { since } = args.values;
if (extra.length) usage('Name one game, or none to check all of them.');
if (since !== undefined && !id) usage('--since needs one game.');

let games: FoundGame[];
try {
  games = writeGameLists(root);
} catch (err) {
  console.error((err as Error).message);
  process.exit(1);
}
const chosen = id ? games.filter(({ card }) => card.id === id) : games;
if (id && !chosen.length) usage(`There is no game in ${GAMES_DIR}/${id}.${games.length ? ` There is: ${games.map(({ card }) => card.id).join(', ')}.` : ''}`);
if (!chosen.length) {
  console.log('No minigames yet. Start one with:  npm run game:new -- parcel-recall "Parcel Recall"');
  process.exit(0);
}

console.log('Whole project');
const types = tool('typescript/bin/tsc', ['--pretty', 'false']);
if (types.status !== 0) fail('types', (types.stdout + types.stderr).trim());
ok('types', 'no errors');

for (const { card, fingerprint } of chosen) {
  const folder = `${GAMES_DIR}/${card.id}`;
  console.log(`\n${card.title} (${folder})`);
  if (since !== undefined) {
    const git = (...a: string[]) => execFileSync('git', a, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    try {
      const outside = ['--', '.', `:(exclude)${folder}/`];
      // Committed, uncommitted and new files alike.
      const changed = [...git('diff', '--name-only', git('rev-parse', '--verify', `${since}^{commit}`).trim(), ...outside).split('\n'), ...git('ls-files', '--others', '--exclude-standard', ...outside).split('\n')].filter(Boolean);
      if (changed.length) fail('folder', `these files outside the game have changed since ${since}. A game may only change its own folder:\n${changed.join('\n')}`);
    } catch (err) {
      fail('folder', `couldn’t compare with ${since}: ${((err as { stderr?: string }).stderr ?? (err as Error).message).trim()}`);
    }
    ok('folder', `nothing outside it has changed since ${since}`);
  }
  ok('files', 'every file and import is allowed');

  const reports = mkdtempSync(path.join(tmpdir(), 'game-check-'));
  try {
    const file = path.join(reports, 'tests.json');
    const run = tool('vitest/vitest.mjs', ['run', `${folder}/`, '--reporter=json', `--outputFile=${file}`]);
    let results: { testResults: { message: string; assertionResults: { status: string; fullName: string; failureMessages: string[] }[] }[] };
    try {
      results = JSON.parse(readFileSync(file, 'utf8'));
    } catch {
      results = fail('tests', `they didn’t run:\n${(run.stdout + run.stderr).trim()}`);
    }
    const tests = results.testResults.flatMap((f) => f.assertionResults);
    const broken = [...results.testResults.filter((f) => f.message).map((f) => f.message), ...tests.filter((t) => t.status === 'failed').map((t) => `${t.fullName}\n${t.failureMessages[0]?.split('\n    at ')[0] ?? ''}`)];
    if (run.status !== 0 || broken.length) fail('tests', broken.join('\n\n') || (run.stdout + run.stderr).trim());
    const passed = tests.filter((t) => t.status === 'passed');
    if (passed.length < tests.length) fail('tests', `${tests.length - passed.length} of ${tests.length} were skipped`);
    const secrets = passed.filter((t) => /^(secret|no secrets): /.test(t.fullName));
    const players = passed.filter((t) => /^(strategy|control|no control): /.test(t.fullName));
    const own = passed.length - secrets.length - players.length;
    if (!own) fail('tests', 'rules.test.ts has no tests of its own');
    ok('tests', `${own} of your own`);
    if (!secrets.length) fail('secrets', 'rules.test.ts says nothing about secrets. Use secret(…) for everything hidden, or noSecrets(…)');
    ok('secrets', secrets.every((t) => t.fullName.startsWith('no secrets')) ? secrets.map((t) => t.fullName).join(', ') : `${secrets.length} checks of who may see what`);
    const examples = players.filter((t) => t.fullName.startsWith('strategy')).length;
    const control = players.filter((t) => !t.fullName.startsWith('strategy')).map((t) => t.fullName);
    if (!examples) fail('players', 'rules.test.ts doesn’t show how the computer players try to win. Use strategy(…)');
    if (!control.length) fail('players', 'compare the computer players with a weak one. Use beatsWeak(…), or noWeakControl(…) if no strategy can be better');
    ok('players', `${examples} checks of what they do, ${control.join(', ')}`);
  } finally {
    rmSync(reports, { recursive: true, force: true });
  }

  try {
    const load = async (file: string) => (await import(pathToFileURL(path.join(root, folder, file)).href)).default;
    const r = checkGame({ card, rules: await load('server.ts'), bot: await load('bots.ts') } satisfies TestGame);
    ok('rules', `${r.games} games with ${r.sizes[0]} to ${r.sizes.at(-1)} players. Of ${r.ordinary} with everyone there, ${r.ties} tied and ${r.withoutWinner} had no winner. Usually ${r.usualSeconds} s, views up to ${(r.largestView / 1024).toFixed(1)} KB`);
  } catch (err) {
    fail('rules', (err as Error).message);
  }

  try {
    const { files, bytes } = await buildScreens(root, card.id);
    ok('screens', `${files} files, ${Math.ceil(bytes / 1024)} KB, none of them from the laptop's side`);
  } catch (err) {
    fail('screens', (err as Error).message);
  }
  ok(card.status, `rules ${card.rules}, fingerprint ${fingerprint}`);
}
console.log('\nNot checked: whether it is fun, readable or fair, and anything on a real phone or TV.');
