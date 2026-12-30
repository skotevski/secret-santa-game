import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { parseSync } from 'vite';

/** Checks what each file of a game is for and what it imports, so that no answer can reach a phone. */
type Role = 'card' | 'shared' | 'rules' | 'screen' | 'style' | 'asset' | 'bots' | 'test' | 'notes';
const ROLES: [RegExp, Role][] = [
  [/\.test\.ts$/, 'test'],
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
const NOT_IN_RULES = new Set(['Date', 'performance', 'crypto', 'process', 'globalThis', 'global', 'setTimeout', 'setInterval', 'setImmediate', 'queueMicrotask', 'fetch', 'console', 'require', 'eval']);

interface Contents {
  /** Every path it names, also the ones that only name a type. */
  paths: string[];
  /** An import(…) whose path is worked out while it runs. */
  loosePath: boolean;
  importMeta: boolean;
  /** Everything written in quotes, in templates or between tags. */
  texts: string[];
  /** Things from outside that it uses, from NOT_IN_RULES and Math.random. */
  outside: string[];
}
type Node = { type: string } & Record<string, unknown>;
const isNode = (value: unknown): value is Node => typeof (value as Node | null)?.type === 'string';

/** The only TypeScript parts that are still there when the code runs. */
const RUNS = /^TS(AsExpression|SatisfiesExpression|NonNullExpression|TypeAssertion|InstantiationExpression|ParameterProperty|Enum.*|ExportAssignment)$/;

/** Reads code with a real parser, so that words in a title or a comment are never taken for code. */
function readCode(text: string, file: string): Contents {
  const { program, errors } = parseSync(file, text, { sourceType: 'module' });
  if (errors.length) throw new Error(`${file}: ${errors[0].message}`);
  const found: Contents = { paths: [], loosePath: false, importMeta: false, texts: [], outside: [] };
  const own = new Set<string>();
  const fixed = (node: unknown): string | null => {
    if (!isNode(node)) return null;
    if (node.type === 'Literal' && typeof node.value === 'string') return node.value;
    const quasis = node.type === 'TemplateLiteral' ? (node.quasis as { value: { cooked: string } }[]) : [];
    return quasis.length === 1 ? quasis[0].value.cooked : null;
  };
  /** Names that a declaration or a parameter introduces. */
  const declare = (node: unknown): void => {
    if (!isNode(node)) return;
    if (node.type === 'Identifier') own.add(node.name as string);
    else if (node.type === 'ObjectPattern') (node.properties as Node[]).forEach((p) => declare(p.type === 'RestElement' ? p.argument : p.value));
    else if (node.type === 'ArrayPattern') (node.elements as unknown[]).forEach(declare);
    else if (node.type === 'AssignmentPattern') declare(node.left);
    else if (node.type === 'RestElement') declare(node.argument);
  };
  const walk = (node: Node, parent: Node | null, key: string, onlyType: boolean): void => {
    const type = node.type;
    const isType = onlyType || (type.startsWith('TS') && !RUNS.test(type));
    if (/^(Import|ExportNamed|ExportAll)Declaration$|^TSImportType$/.test(type)) {
      const target = fixed(node.source);
      if (target !== null) found.paths.push(target);
    } else if (type === 'TSExternalModuleReference') found.paths.push(fixed(node.expression) ?? '');
    else if (type === 'ImportExpression' || (type === 'CallExpression' && isNode(node.callee) && node.callee.name === 'require')) {
      const target = fixed(type === 'ImportExpression' ? node.source : (node.arguments as unknown[])[0]);
      if (target === null) found.loosePath = true;
      else found.paths.push(target);
    } else if (type === 'MetaProperty' && (node.meta as Node).name === 'import') found.importMeta = true;
    else if (type === 'Literal' && typeof node.value === 'string') found.texts.push(node.value);
    else if (type === 'JSXText') found.texts.push(node.value as string);
    else if (type === 'TemplateElement') found.texts.push((node.value as { raw: string }).raw);
    else if (type === 'VariableDeclarator') declare(node.id);
    else if (type === 'CatchClause') declare(node.param);
    else if (/^Import(Default|Namespace)?Specifier$/.test(type)) declare(node.local);
    else if (!isType && /Function|^Class/.test(type)) {
      declare(node.id);
      if (Array.isArray(node.params)) node.params.forEach(declare);
    } else if (type === 'Identifier' && !isType && parent) {
      const name = node.name as string;
      // The name of a property is not a use of something outside.
      const isKey = !parent.computed && ((parent.type === 'MemberExpression' && key === 'property') || (/^(Property|MethodDefinition|PropertyDefinition)$/.test(parent.type) && key === 'key') || (parent.type === 'TSEnumMember' && key === 'id'));
      if (!isKey && NOT_IN_RULES.has(name)) found.outside.push(name);
      if (!isKey && name === 'Math') {
        const property = parent.type === 'MemberExpression' && key === 'object' ? (parent.computed ? fixed(parent.property) : ((parent.property as Node).name as string)) : null;
        // Handing Math on whole would hide the use of random.
        if (property === null || property === 'random') found.outside.push('Math.random');
      }
    }
    for (const [name, value] of Object.entries(node)) for (const child of Array.isArray(value) ? value : [value]) if (isNode(child)) walk(child, node, name, isType);
  };
  walk(program as unknown as Node, null, '', false);
  found.outside = found.outside.filter((name) => !own.has(name.split('.')[0]));
  return found;
}

/** The same for a style sheet. Quoted text is set aside first, so only real imports and addresses count. */
function readStyle(text: string): Contents {
  const texts: string[] = [];
  const code = text.replace(/\/\*[\s\S]*?\*\/|"((?:\\[\s\S]|[^"\\])*)"|'((?:\\[\s\S]|[^'\\])*)'/g, (_, a?: string, b?: string) => (a === undefined && b === undefined ? ' ' : `"${texts.push(a ?? b!) - 1}"`));
  const quoted = (pattern: RegExp) => [...code.matchAll(pattern)].map((m) => texts[Number(m[1])]);
  const bare = [...code.matchAll(/\burl\(\s*([^"')\s]+)\s*\)/gi)].map((m) => m[1]);
  const paths = [...quoted(/@import\s+"(\d+)"/gi), ...quoted(/\burl\(\s*"(\d+)"/gi), ...quoted(/(?:\bcomposes\s*:|@value\s)[^;{}]*\bfrom\s+"(\d+)"/gi), ...bare];
  return { paths: paths.filter((p) => !/^(data:|#)/i.test(p)), loosePath: false, importMeta: false, texts: [...texts, ...bare], outside: [] };
}

export function checkFiles(root: string, folder: string): string[] {
  const problems: string[] = [];
  const roles = new Map<string, Role>();
  for (const entry of readdirSync(path.join(root, folder), { withFileTypes: true, recursive: true })) {
    const file = path.relative(path.join(root, folder), path.join(entry.parentPath, entry.name)).split(path.sep).join('/');
    if (entry.name.startsWith('.') || entry.isDirectory()) continue;
    const role = ROLES.find(([pattern]) => pattern.test(file))?.[1];
    if (entry.isFile() && /\.(test|spec)\.\w+$/i.test(entry.name) && !entry.name.endsWith('.test.ts')) problems.push(`${folder}/${file}: this test would never run. Test files must end in .test.ts`);
    else if (!entry.isFile()) problems.push(`${folder}/${file}: only ordinary files, no links`);
    else if (!role) problems.push(`${folder}/${file}: the kit has no place for this file. See "What goes where" in docs/game-kit.md`);
    else roles.set(file, role);
  }
  for (const [file, role] of roles) {
    const may = MAY_USE[role];
    if (!may || file.endsWith('.json')) continue;
    const say = (problem: string) => problems.push(`${folder}/${file}: ${problem}`);
    const text = readFileSync(path.join(root, folder, file), 'utf8');
    const contents = role === 'style' ? readStyle(text) : readCode(text, `${folder}/${file}`);
    for (const named of new Set(contents.paths)) {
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
      const address = contents.texts.map((t) => /https?:\/\/(?!www\.w3\.org\/)[^\s"'`<>)]*/i.exec(t)?.[0]).find(Boolean);
      if (address) say(`uses ${address}, but the game has to work without the internet`);
    }
    if (contents.loosePath) say('import(…) needs a fixed path');
    if (role === 'screen' && contents.importMeta) say('may not use import.meta. Import the file instead');
    if (['rules', 'shared', 'card', 'bots'].includes(role) && contents.outside.length) say(`may not use ${contents.outside[0]}. It only gets draw and the time it is given`);
  }
  return problems;
}
