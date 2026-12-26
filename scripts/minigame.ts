import { existsSync, readdirSync } from 'node:fs';
import { check, playOnce, ROSTERS, type Entry } from './minigameBench';

// npm run minigame -- <id> [players] [seed]
const [id, players = '4', seed = '1'] = process.argv.slice(2);
const file = new URL(`../tests/minigames/${id}.ts`, import.meta.url);
const sizes = ROSTERS.find((r) => r.reduce((a, b) => a + b) === Number(players));
if (!id || !existsSync(file) || !sizes || !Number.isInteger(Number(seed))) {
  const ids = readdirSync(new URL('../tests/minigames/', import.meta.url)).map((f) => f.replace('.ts', ''));
  console.error(`Usage: npm run minigame -- <id> [players, 3 to 10] [seed]\nMinigames: ${ids.join(', ')}`);
  process.exit(1);
}

const entry: Entry = (await import(file.href)).default;
const result = playOnce(entry, sizes, Number(seed));
console.log(`${entry.game.title}, ${players} pretend players, seed ${seed}\n`);
console.log('Scores  ', result.scores);
console.log('Details ', result.details);
for (const t of result.teams) console.log(`${t.place ?? '-'}. ${t.teamId}  ${t.score ?? 'nobody played'}`);
console.log(`\nAll checks passed in ${check(entry)} games, with 3 to 10 players and with someone missing.`);
