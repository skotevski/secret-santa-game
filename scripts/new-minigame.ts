import { existsSync, readFileSync, writeFileSync } from 'node:fs';

// npm run minigame:new -- <id> "<Title>"
const [id = '', title = ''] = process.argv.slice(2);
if (!/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(id) || !title.trim() || /['\\]/.test(title)) {
  console.error('Usage: npm run minigame:new -- balloon-race "Balloon Race"\nThe id is lowercase words joined by dashes. The title can’t contain a straight quote or a backslash.');
  process.exit(1);
}
const pascal = id.replace(/(^|-)(.)/g, (_, _dash, letter: string) => letter.toUpperCase());
const camel = pascal[0].toLowerCase() + pascal.slice(1);
const root = new URL('../', import.meta.url);
const files = [
  ['src/engine/minigames/starter.ts', `src/engine/minigames/${camel}.ts`],
  ['src/client/minigames/Starter.tsx', `src/client/minigames/${pascal}.tsx`],
  ['tests/minigames/starter.ts', `tests/minigames/${id}.ts`],
];
const taken = files.find(([, to]) => existsSync(new URL(to, root)));
if (taken) {
  console.error(`${taken[1]} already exists, so nothing was created.`);
  process.exit(1);
}
for (const [from, to] of files) {
  const text = readFileSync(new URL(from, root), 'utf8')
    .replace(/\/\*\*\n \* A tiny complete minigame to copy[\s\S]*?\*\/\n/, '')
    .replace("id: 'starter'", `id: '${id}'`)
    .replace("title: 'Starter Game'", `title: '${title}'`)
    .replace(/Starter/g, pascal)
    .replace(/starter/g, camel);
  writeFileSync(new URL(to, root), text);
  console.log(`Created ${to}`);
}
console.log(`\nTry it now:  npm run minigame -- ${id}\nThen read docs/minigame-kit.md to play it on phones.`);
