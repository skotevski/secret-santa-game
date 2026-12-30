import { cpSync, existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { GAME_ID, GAMES_DIR } from './games';

// npm run game:new -- <id> "<Title>"
const [id = '', title = '', ...rest] = process.argv.slice(2);
if (!GAME_ID.test(id) || !title.trim() || title.length > 40 || /['\\\n]/.test(title) || rest.length) {
  console.error('Usage: npm run game:new -- parcel-recall "Parcel Recall"\nThe id is lowercase words joined by dashes. The title has at most 40 letters, and no straight quote or backslash.');
  process.exit(1);
}
const folder = path.join(GAMES_DIR, id);
if (existsSync(folder)) {
  console.error(`${folder} already exists, so nothing was created.`);
  process.exit(1);
}
cpSync('src/minigame-kit/template', folder, { recursive: true });
const files = readdirSync(folder).sort();
for (const file of files) {
  const at = path.join(folder, file);
  const text = readFileSync(at, 'utf8')
    .replace(/from '\.\.\//g, "from '../../minigame-kit/")
    .replace("id: 'starter'", `id: '${id}'`)
    .replace("describe('starter'", `describe('${id}'`)
    .replace(/Starter Game/g, () => title);
  writeFileSync(at, text);
  console.log(`Created ${folder}/${file}`);
}
console.log(`\nIt already works. Check it now:  npm run game:check -- ${id}\nThen read docs/game-kit.md and change it.`);
