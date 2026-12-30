import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { transformSync } from 'esbuild';

/** Checks what each file of a game is for and what it imports, so that no answer can reach a phone. */
type Role = 'card' | 'shared' | 'rules' | 'screen' | 'style' | 'asset' | 'bots' | 'test' | 'notes';
const ROLES: [RegExp, Role][] = [
  [/\.test\.tsx?$/, 'test'],
  [/^game\.ts$/, 'card'],
  [/^shared\.ts$/, 'shared'],
  [/^server(\.ts|\/.+\.(ts|json))$/, 'rules'],
  [/^((Phone|Tv)\.tsx|ui\/.+\.tsx?)$/, 'screen'],
  [/^(ui\/)?[^/]+\.module\.css$/, 'style'],
  [/^assets\/.+\.(svg|png|jpe?g|webp|avif|gif|mp3|ogg|wav|m4a|woff2)$/, 'asset'],
  [/^bots\.ts$/, 'bots'],
  [/^README\.md$/, 'notes'],
];
const KIT = 'src/minigame-kit';
const MAY_USE: Partial<Record<Role, { own: Role[]; kit: string[]; packages?: RegExp }>> = {
  card: { own: [], kit: ['contract'] },
  shared: { own: [], kit: ['contract'] },
  rules: { own: ['rules', 'shared'], kit: ['contract', 'server'] },
  screen: { own: ['card', 'shared', 'screen', 'style', 'asset'], kit: ['contract'], packages: /^react(\/|$)/ },
  style: { own: ['style', 'asset'], kit: [] },
  // Only what a person could know as well. Never the rules.
  bots: { own: ['card', 'shared'], kit: ['contract'] },
  test: { own: ['card', 'shared', 'rules', 'bots', 'test'], kit: ['contract', 'server', 'testing', 'secrets', 'strategy', 'players'], packages: /^vitest$/ },
};
/** Would make a replay differ, reach outside the game, or print something secret. */
const NOT_IN_RULES = /(?<![.\w$])(Math\s*\.\s*random|(?:Date|performance|crypto|process|globalThis|setTimeout|setInterval|queueMicrotask|fetch|console|require|eval)(?=\s*[.(\[]))/;

/** Every path a file names, also the ones that only name a type. */
function pathsIn(text: string, role: Role): string[] {
  const all = (pattern: RegExp) => [...text.matchAll(pattern)].map((m) => m[1] ?? m[2] ?? m[3]);
  const named = all(/\b(?:from|import)\s*(?:"([^"\n]+)"|'([^'\n]+)')/g);
  if (role !== 'style') return [...named, ...all(/\bimport\s*\(\s*(?:"([^"\n]+)"|'([^'\n]+)'|`([^`$]+)`)/g)];
  return [...named, ...all(/@import\s+(?:"([^"\n]+)"|'([^'\n]+)')/g), ...all(/\burl\(\s*(?:"([^"]+)"|'([^']+)'|([^"')\s]+))\s*\)/g)].filter((p) => !p.startsWith('data:') && !p.startsWith('#'));
}

/** Without comments, so that a note about a file isn't taken for an import of it. */
function withoutComments(text: string, file: string): string {
  if (file.endsWith('.css')) return text.replace(/\/\*[\s\S]*?\*\//g, '');
  // Leaves strings, templates and types alone.
  return text.replace(/("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`)|\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, (_, string?: string) => string ?? ' ');
}

export function checkFiles(root: string, folder: string): string[] {
  const problems: string[] = [];
  const roles = new Map<string, Role>();
  for (const entry of readdirSync(path.join(root, folder), { withFileTypes: true, recursive: true })) {
    const file = path.relative(path.join(root, folder), path.join(entry.parentPath, entry.name)).split(path.sep).join('/');
    if (entry.name.startsWith('.') || entry.isDirectory()) continue;
    const role = ROLES.find(([pattern]) => pattern.test(file))?.[1];
    if (!entry.isFile()) problems.push(`${folder}/${file}: only ordinary files, no links`);
    else if (!role) problems.push(`${folder}/${file}: the kit has no place for this file. See "What goes where" in docs/game-kit.md`);
    else roles.set(file, role);
  }
  for (const [file, role] of roles) {
    const may = MAY_USE[role];
    if (!may || file.endsWith('.json')) continue;
    const say = (problem: string) => problems.push(`${folder}/${file}: ${problem}`);
    const text = withoutComments(readFileSync(path.join(root, folder, file), 'utf8'), file);
    for (const named of new Set(pathsIn(text, role))) {
      // Reported once, below.
      if (/^https?:/.test(named)) continue;
      if (!named.startsWith('.')) {
        if (!may.packages?.test(named)) say(`may not import ${named}`);
      } else {
        const target = path.posix.join(folder, path.posix.dirname(file), named.replace(/[?#].*$/, ''));
        const own = target.startsWith(`${folder}/`) ? target.slice(folder.length + 1) : null;
        const match = own && ['', '.ts', '.tsx', '/index.ts', '/index.tsx'].map((end) => own + end).find((name) => roles.has(name));
        if (match) {
          if (!may.own.includes(roles.get(match)!)) say(`may not import ${folder}/${match}`);
        } else if (own) say(`Could not resolve '${named}'`);
        else if (!may.kit.some((part) => target === `${KIT}/${part}`)) say(`may not import ${target}`);
      }
    }
    if (role !== 'test' && role !== 'bots') {
      const address = /https?:\/\/(?!www\.w3\.org\/)[^\s"'`<>)]*/.exec(text);
      if (address) say(`uses ${address[0]}, but the game has to work without the internet`);
    }
    if (role === 'style') continue;
    if (/\bimport\s*\(\s*(?!["'`])/.test(text) || /\bimport\s*\(\s*`[^`]*\$\{/.test(text)) say('import(…) needs a fixed path');
    if (role === 'screen' && /\bimport\s*\.\s*meta\b/.test(text)) say('may not use import.meta. Import the file instead');
    if (role === 'rules' || role === 'shared' || role === 'card' || role === 'bots') {
      const { code } = transformSync(text, { loader: 'ts', logLevel: 'silent', sourcefile: `${folder}/${file}` });
      const banned = NOT_IN_RULES.exec(code.replace(/"(?:\\.|[^"\\\n])*"/g, '""'));
      if (banned) say(`may not use ${banned[1].replace(/\s/g, '')}. It only gets draw and the time it is given`);
    }
  }
  return problems;
}
