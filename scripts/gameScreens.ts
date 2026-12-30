import path from 'node:path';
import react from '@vitejs/plugin-react';
import { build, type Plugin, type Rollup } from 'vite';
import { GAMES_DIR } from './games';

/** Looks at what really went into the files for phones and the TV, whatever the imports looked like. */
type Output = Rollup.OutputBundle | Rollup.RollupOutput['output'];

const PACKAGES = /(^|\/)node_modules\//;
const SCREEN_FILES = String.raw`(game\.ts|shared\.ts|(Phone|Tv)\.tsx|ui/.+\.tsx?|(ui/)?[^/]+\.module\.css|assets/.+)$`;
/** Everything that may go to a phone in the whole app. */
export const PUBLIC_FILES = [PACKAGES, /^src\/(client|shared)\//, /^src\/minigame-kit\/contract\.ts$/, /^\.generated\/screen-games\.ts$/, /^index\.html$/, new RegExp(`^${GAMES_DIR}/[^/]+/${SCREEN_FILES}`)];

export function laptopFilesIn(output: Output, root: string, allowed: readonly RegExp[]): string[] {
  const bad = new Set<string>();
  const look = (id: string) => {
    if (id.startsWith('\0')) return;
    const clean = id.split('?')[0];
    const file = (path.isAbsolute(clean) ? path.relative(root, clean) : clean).split(path.sep).join('/');
    if (!allowed.some((pattern) => pattern.test(file))) bad.add(file);
  };
  for (const part of Object.values(output) as Rollup.RollupOutput['output'][number][]) (part.type === 'chunk' ? Object.keys(part.modules) : part.originalFileNames).forEach(look);
  return [...bad].sort();
}

const stays = (files: string[]) => `These files must stay on the laptop, but a screen imports them:\n- ${files.join('\n- ')}`;

/** Stops a build that would send a laptop file to a phone. */
export const onlyPublicFiles = (root = process.cwd()): Plugin => ({
  name: 'only-public-files',
  apply: 'build',
  generateBundle(_options, bundle) {
    const bad = laptopFilesIn(bundle, root, PUBLIC_FILES);
    if (bad.length) this.error(stays(bad));
  },
});

/** Class and animation names get the game's name in front, so two games can both have a `.card`. */
export const scopedName = (name: string, file: string): string => `${new RegExp(`${GAMES_DIR}/([^/]+)/`).exec(file.split(path.sep).join('/'))?.[1] ?? 'app'}__${name}`;

/** Selectors in finished CSS that would also change something outside the game. */
export function looseSelectors(css: string, id: string): string[] {
  const loose: string[] = [];
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  /** What each open bracket belongs to. Inside a scoped rule, everything is scoped. */
  const open: ('at' | 'scoped' | 'skip')[] = [];
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"' || c === "'") {
      for (i++; i < text.length && text[i] !== c; i++) if (text[i] === '\\') i++;
    } else if (c === '\\') i++;
    else if (c === '{') {
      const head = text.slice(start, i).trim();
      const inside = open.at(-1);
      if (inside === 'scoped' || inside === 'skip') open.push(inside);
      else if (head.startsWith('@')) open.push(/^@(-\w+-)?(keyframes|font-face|property)\b/.test(head) ? 'skip' : 'at');
      else {
        // A class that is only a condition, as in body:has(.card), doesn't keep the rule inside the game.
        let own = head;
        for (let before = ''; before !== own; ) [before, own] = [own, own.replace(/:[\w-]+\([^()]*\)/g, '')];
        for (const selector of own.split(',')) if (!selector.includes(`.${id}__`)) loose.push(selector.trim() || head);
        open.push('scoped');
      }
      start = i + 1;
    } else if (c === '}') {
      open.pop();
      start = i + 1;
    } else if (c === ';') start = i + 1;
  }
  return loose;
}

/** Builds one game's screens on their own, without writing anything. Returns their size, or throws with the reason. */
export async function buildScreens(root: string, id: string): Promise<{ files: number; bytes: number; text: string }> {
  const own = [new RegExp(`^${GAMES_DIR}/${id}/${SCREEN_FILES}`), /^src\/minigame-kit\/contract\.ts$/];
  const result = (await build({
    root,
    configFile: false,
    logLevel: 'silent',
    publicDir: false,
    css: { modules: { generateScopedName: scopedName } },
    plugins: [react()],
    build: { write: false, rollupOptions: { input: ['Phone', 'Tv'].map((screen) => path.join(root, GAMES_DIR, id, `${screen}.tsx`)), external: /^react(\/|$)/, preserveEntrySignatures: 'strict' } },
  })) as Rollup.RollupOutput;
  const output = result.output;
  const bad = laptopFilesIn(output, root, own);
  if (bad.length) throw new Error(stays(bad));
  const contents = output.map((part) => (part.type === 'chunk' ? part.code : part.source));
  const css = output.flatMap((part) => (part.type === 'asset' && part.fileName.endsWith('.css') ? [String(part.source)] : [])).join('\n');
  const loose = looseSelectors(css, id);
  if (loose.length) throw new Error(`These style rules would change the whole app. Give them a class from the game:\n- ${[...new Set(loose)].join('\n- ')}`);
  return { files: output.length, bytes: contents.reduce((sum, c) => sum + Buffer.byteLength(c), 0), text: contents.map((c) => (typeof c === 'string' ? c : Buffer.from(c).toString('latin1'))).join('\n') };
}
