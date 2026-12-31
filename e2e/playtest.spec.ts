import { expect, test as base, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fits, listen } from './greybox.helpers';

/**
 * The whole way of an author: a new game from the starter, `game:play`, and a browser for the TV and for each person. It runs
 * in a copy of the project, so no game is left behind here.
 */

const FIRST_PORT = Number(process.env.E2E_PORT ?? 4173) + 60;
const PHONE = { width: 320, height: 568 };
const repo = process.cwd();
let root: string;

base.beforeAll(() => {
  mkdirSync(path.join(repo, '.generated'), { recursive: true });
  root = mkdtempSync(path.join(repo, '.generated/play-'));
  for (const file of ['src', 'scripts', 'index.html', 'package.json', 'tsconfig.json', 'vite.config.ts', 'public'].filter((f) => existsSync(path.join(repo, f)))) cpSync(path.join(repo, file), path.join(root, file), { recursive: true, filter: (from) => !from.includes('src/minigames/') });
  symlinkSync(path.join(repo, 'node_modules'), path.join(root, 'node_modules'));
  for (const [id, title] of [['door-test', 'Door Test'], ['other-game', 'Other Game']]) execFileSync('npx', ['tsx', 'scripts/game-new.ts', id, title], { cwd: root });
});
base.afterAll(() => rmSync(root, { recursive: true, force: true }));

class Launch {
  private process!: ChildProcess;
  private contexts: BrowserContext[] = [];
  out = '';
  tv!: Page;
  constructor(private readonly browser: Browser, readonly port: number) {}

  async start(...args: string[]): Promise<this> {
    this.out = '';
    this.process = spawn(process.execPath, ['--import', 'tsx', 'scripts/game-play.ts', ...args, '--port', String(this.port), '--address', '127.0.0.1'], { cwd: root });
    for (const stream of [this.process.stdout!, this.process.stderr!]) stream.on('data', (text) => (this.out += text));
    await expect.poll(() => this.out, { timeout: 60_000 }).toContain('Saved in:');
    return this;
  }
  get tvUrl() {
    return this.out.match(/http:\/\/localhost:\S+/)![0];
  }
  async stop(signal: NodeJS.Signals = 'SIGINT'): Promise<void> {
    if (this.process.exitCode !== null || this.process.signalCode) return;
    this.process.kill(signal);
    await once(this.process, 'exit');
    await expect.poll(() => fetch(`http://127.0.0.1:${this.port}`).then(() => 'up', () => 'down')).toBe('down');
  }
  async page(url: string, viewport: { width: number; height: number }): Promise<Page> {
    const ctx = await this.browser.newContext({ viewport, reducedMotion: 'reduce', hasTouch: viewport.width < 500 });
    this.contexts.push(ctx);
    const page = await ctx.newPage();
    if (url) await page.goto(url);
    return page;
  }
  async openTv(viewport = { width: 1280, height: 720 }): Promise<Page> {
    this.tv = await this.page(this.tvUrl, viewport);
    await expect(this.tv.getByTestId('conn-status')).toHaveText('Connected');
    return this.tv;
  }
  /** Scans the code, takes a seat and joins. */
  async person(name: string, seat: number, viewport = PHONE): Promise<Page> {
    const page = await this.page((await this.tv.getByTestId('join-url').textContent())!.trim(), viewport);
    await page.getByTestId('name-input').fill(name);
    await page.getByTestId(`pick-seat-${seat}`).click();
    await page.getByTestId('name-save').click();
    await expect(this.tv.getByTestId(`seat-${seat}`)).toContainText(name);
    return page;
  }
  async close(): Promise<void> {
    for (const ctx of this.contexts) await ctx.close();
    await this.stop();
  }
}
const test = base.extend<{ launch: Launch; second: Launch }>({
  launch: async ({ browser }, use, info) => {
    const launch = new Launch(browser, FIRST_PORT + 2 * info.parallelIndex);
    await use(launch);
    await launch.close();
  },
  second: async ({ browser }, use, info) => {
    const launch = new Launch(browser, FIRST_PORT + 2 * info.parallelIndex + 1);
    await use(launch);
    await launch.close();
  },
});

const stage = (page: Page, is: string) => expect(page.locator(`[data-testid=minigame][data-stage=${is}]`)).toBeVisible({ timeout: 20_000 });
/** Waits for the door on the TV and picks it, as a person would. */
async function find(tv: Page, phones: Page[]): Promise<void> {
  await stage(tv, 'live');
  const shown = tv.getByTestId('game-tv').getByText(/door (\d)/i);
  await expect(shown).toBeVisible({ timeout: 10_000 });
  const door = (await shown.textContent())!.match(/\d/)![0];
  for (const phone of phones) await phone.getByRole('button', { name: `Door ${door}` }).click();
}

test('one person and three computer players: scan once, play, see the result, play again', async ({ launch }) => {
  await launch.start('door-test', '--players', '4', '--bots', '3', '--fresh');
  const tv = await launch.openTv();
  // Phones can load everything in this folder. The rules and their words are only in the laptop's part.
  const app = path.join(root, '.data-minigame', `door-test-${launch.port}`, 'app');
  const files = readdirSync(path.join(app, 'public'), { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => readFileSync(path.join(f.parentPath, f.name), 'utf8')).join('\n');
  expect(files).toContain('Watch closely');
  expect(readFileSync(path.join(app, 'server.js'), 'utf8')).toContain('not_a_door');
  for (const secret of ['not_a_door', 'already_picked', new URL(launch.tvUrl).searchParams.get('key')!, 'bad_bot_key']) expect(files.includes(secret), secret).toBe(false);
  await expect(tv.getByTestId('roster')).toHaveText('4 seats: 1 person and 3 computer players. Everyone plays every round.');
  await fits(tv, ['join-url', 'start-playtest', 'format-onePerTeam']);
  await expect(tv.getByTestId('start-playtest')).toBeDisabled();
  const me = await launch.person('Alexandria Smyth', 3);
  await fits(me, ['pick-seat-1', 'pick-seat-4']);
  await tv.getByTestId('start-playtest').click();
  for (const round of [1, 2]) {
    await stage(tv, 'brief');
    await expect(tv.getByTestId('plays-Bot 1')).toBeVisible();
    await fits(me, ['game-ready']);
    await me.getByTestId('game-ready').click();
    await expect(tv.getByTestId('count-in')).toBeVisible({ timeout: 20_000 });
    await expect(me.getByTestId('count-in')).toBeVisible();
    await find(tv, [me]);
    await expect(me.getByTestId('move-status')).toHaveText('✓ Counted');
    await stage(tv, 'locked');
    await expect(me.getByTestId('reveal')).toBeVisible();
    await tv.getByTestId('skip-reveal').click();
    await expect(tv.getByTestId('game-result')).toContainText('+4 coins');
    await expect(me.getByTestId('my-result')).toContainText('Your team gets 4 coins.');
    await expect(tv.getByTestId('round')).toHaveText(`Round ${round}`);
    await fits(tv, ['play-again']);
    await fits(me, ['play-again']);
    // Once from the phone, once from the laptop.
    await (round === 1 ? me : tv).getByTestId('play-again').click();
  }
  await stage(tv, 'brief');
  await expect(tv.getByTestId('round')).toHaveText('Round 3');
});

test('two games at once, each with its own phones and saves, after a restart as well', async ({ launch, second }) => {
  await launch.start('door-test', '--players', '4', '--bots', '3', '--fresh');
  await second.start('other-game', '--players', '4', '--bots', '2', '--fresh');
  const [tv, tv2] = [await launch.openTv(), await second.openTv()];
  const ann = await launch.person('Ann', 1);
  // The same phone has both open, in two tabs. The browser keeps their seats apart.
  const ben = await ann.context().newPage();
  await ben.goto((await tv2.getByTestId('join-url').textContent())!.trim());
  await ben.getByTestId('name-input').fill('Ben');
  await ben.getByTestId('pick-seat-2').click();
  await ben.getByTestId('name-save').click();
  const cat = await second.person('Cat', 3);
  await tv.getByTestId('start-playtest').click();
  await tv2.getByTestId('start-playtest').click();
  await expect(tv.locator('.gb-mg-head h2')).toHaveText('Door Test');
  await expect(tv2.locator('.gb-mg-head h2')).toHaveText('Other Game');

  // A second start on a port in use says so, and changes nothing.
  const save = () => readFileSync(path.join(root, '.data-minigame', `door-test-${launch.port}`, 'current.json'), 'utf8');
  const before = save();
  const again = await new Promise<{ code: number | null; text: string }>((resolve) => {
    let text = '';
    const p = spawn(process.execPath, ['--import', 'tsx', 'scripts/game-play.ts', 'door-test', '--port', String(launch.port)], { cwd: root });
    p.stderr.on('data', (t) => (text += t));
    p.on('exit', (code) => resolve({ code, text }));
  });
  expect(again).toMatchObject({ code: 1 });
  expect(again.text).toContain(`Port ${launch.port} is already in use`);
  expect(save()).toBe(before);
  await expect(tv.getByTestId('conn-status')).toHaveText('Connected');

  // The first one is stopped in the middle of a game. The other plays on.
  await ann.getByTestId('game-ready').click();
  await stage(tv, 'live');
  await launch.stop('SIGKILL');
  for (const p of [ben, cat]) await p.getByTestId('game-ready').click();
  await find(tv2, [ben, cat]);
  await stage(tv2, 'locked');
  await launch.start('door-test', '--players', '4', '--bots', '3');
  expect(launch.out).toContain('This goes on with your last game');
  await expect(tv.getByTestId('paused')).toContainText('The game server restarted', { timeout: 20_000 });
  await expect(tv.getByTestId('reconnected')).toHaveText('Every phone is connected.', { timeout: 20_000 });
  await tv.getByTestId('resume').click();
  await find(tv, [ann]);
  await expect(ann.getByTestId('move-status')).toHaveText('✓ Counted');
  await expect(tv.getByTestId('game-result')).toBeVisible({ timeout: 20_000 });
  await expect(tv2.getByTestId('game-result')).toBeVisible({ timeout: 20_000 });
  // Nothing went near the saves of ordinary matches.
  expect(readdirSync(root).filter((f) => f.startsWith('.data'))).toEqual(['.data-minigame']);
});

test('in a match: once, one prize, and then the board goes on', async ({ launch }) => {
  await launch.start('door-test', '--in-match', '--players', '4', '--bots', '3', '--fresh');
  const tv = await launch.openTv();
  const me = await launch.person('Ann', 1);
  await tv.getByTestId('start-playtest').click();
  await expect(tv.getByTestId('board')).toBeVisible();
  await me.getByTestId('game-ready').click({ timeout: 20_000 });
  await find(tv, [me]);
  await expect(tv.getByTestId('game-result')).toContainText('+4 coins', { timeout: 20_000 });
  await expect(tv.getByTestId('board')).toBeVisible();
  await expect(me.getByTestId('play-again')).toBeHidden();
  await tv.getByRole('button', { name: 'Start round 2' }).click();
  await expect(tv.getByTestId('round')).toHaveText('Round 2 of 5');
  // Computer players take their turns, and so does the person.
  await expect(me.getByTestId('roll')).toBeVisible({ timeout: 90_000 });
  await me.getByTestId('roll').click();
  await expect(me.getByTestId('roll')).toBeHidden();
});

test('one player from each team: the others watch, and their phones neither help nor stop it', async ({ launch }) => {
  await launch.start('door-test', '--players', '4', '--bots', '0', '--format', 'onePerTeam', '--fresh');
  const tv = await launch.openTv();
  const phones: Record<string, Page> = {};
  for (const [i, name] of ['Ann', 'Ben', 'Cat', 'Dan'].entries()) phones[name] = await launch.person(name, i + 1);
  await expect(tv.getByTestId('turns')).toContainText('take turns');
  await tv.getByTestId('start-playtest').click();
  // Ann and Cat have the first seats of their teams.
  await expect(tv.getByTestId('game-watchers')).toHaveText('Watching this round: Ben and Dan');
  await expect(phones.Ben.getByTestId('my-part')).toHaveText('Ann and Cat play this one. You watch.');
  await expect(phones.Ben.getByTestId('game-ready')).toBeHidden();
  const heard = listen(phones.Ben);
  await phones.Ben.reload();
  for (const name of ['Ann', 'Cat']) await phones[name].getByTestId('game-ready').click();
  await stage(tv, 'live');
  await phones.Dan.close();
  await expect(phones.Ben.getByTestId('watching')).toBeVisible();
  await expect(phones.Ben.getByTestId('game-phone')).toBeHidden();
  await find(tv, [phones.Ann, phones.Cat]);
  await stage(tv, 'locked');
  expect(heard.filter((text) => text.includes('"stage":"l')).join()).not.toMatch(/"shown"|"prize":[123],"picks"|"scores"/);
  await expect(tv.getByTestId('game-result')).toBeVisible({ timeout: 20_000 });
  // The next round is for the others. Dan’s phone is gone, and the game says who it waits for.
  await phones.Ben.getByTestId('play-again').click();
  await expect(tv.getByTestId('game-watchers')).toHaveText('Watching this round: Ann and Cat');
  await phones.Ben.getByTestId('game-ready').click();
  await expect(tv.getByTestId('game-status')).toHaveText('Waiting for Dan to press Ready.');
  await tv.getByTestId('game-without').click();
  // Ben picks a wrong door, so nobody wins.
  await stage(tv, 'live');
  const shown = tv.getByTestId('game-tv').getByText(/door (\d)/i);
  await expect(shown).toBeVisible({ timeout: 10_000 });
  const door = Number((await shown.textContent())!.match(/\d/)![0]);
  await phones.Ben.getByRole('button', { name: `Door ${(door % 3) + 1}` }).click();
  await expect(tv.getByTestId('game-result')).toContainText('No winner this round. No coins.', { timeout: 20_000 });
  await expect(phones.Ben.getByTestId('my-result')).toHaveText('No winner this round. No coins.');
});

test('the laptop program is stopped in the reveal and after paying: one prize', async ({ launch }) => {
  const args = ['door-test', '--players', '4', '--bots', '3'];
  await launch.start(...args, '--fresh');
  const tv = await launch.openTv();
  const me = await launch.person('Ann', 1);
  await tv.getByTestId('start-playtest').click();
  await me.getByTestId('game-ready').click();
  await find(tv, [me]);
  await stage(tv, 'locked');
  const prize = await tv.getByTestId('game-tv').innerText();
  const coins: string[] = [];
  for (const when of ['reveal', 'paid', 'paid again']) {
    await launch.stop('SIGKILL');
    await launch.start(...args);
    await expect(tv.getByTestId('paused')).toContainText('The game server restarted', { timeout: 20_000 });
    await expect(tv.getByTestId('reconnected')).toHaveText('Every phone is connected.', { timeout: 20_000 });
    await tv.getByTestId('resume').click();
    if (when === 'reveal') {
      await expect(tv.getByTestId('game-tv')).toHaveText(prize.replace(/\n+/g, ''));
      await tv.getByTestId('skip-reveal').click();
    }
    await expect(tv.getByTestId('game-result')).toContainText('+4 coins');
    coins.push((await me.locator('.phone-stats').textContent())!);
  }
  expect(new Set(coins).size).toBe(1);
  await me.getByTestId('play-again').click();
  await stage(tv, 'brief');
});

test('a game whose rules break twice can be ended without a result', async ({ launch }) => {
  const at = path.join(root, 'src/minigames/other-game/server.ts');
  const good = readFileSync(at, 'utf8');
  writeFileSync(at, good.replace("if (state.step !== 'pick') return", "if (state.step === 'pick') throw new Error('broken on purpose');\n    if (state.step !== 'pick') return"));
  try {
    await launch.start('other-game', '--players', '4', '--bots', '3', '--fresh');
  } finally {
    writeFileSync(at, good);
  }
  const tv = await launch.openTv();
  const me = await launch.person('Ann', 1);
  await tv.getByTestId('start-playtest').click();
  await me.getByTestId('game-ready').click();
  await stage(tv, 'broken');
  await expect(me.getByText('The host decides on the TV how to go on.')).toBeVisible();
  await expect(tv.getByTestId('game-void')).toBeHidden();
  await tv.getByTestId('game-restart').click();
  await expect(tv.locator('[data-attempt="2"]')).toBeVisible();
  await me.getByTestId('game-ready').click();
  await stage(tv, 'broken');
  await tv.getByTestId('game-void').click();
  await expect(tv.getByTestId('game-result')).toContainText('This game broke, so the round doesn’t count. No coins.');
  await expect(me.getByTestId('my-result')).toHaveText('This game broke, so the round doesn’t count. No coins.');
  // What failed is in the terminal, without the error's own words.
  expect(launch.out).toContain('other-game');
  expect(launch.out).not.toContain('broken on purpose');
});

test('a phone that goes quiet stops the game, covers it and brings it back', async ({ launch }) => {
  await launch.start('door-test', '--players', '4', '--bots', '2', '--fresh');
  const tv = await launch.openTv();
  const [ann, ben] = [await launch.person('Ann', 1), await launch.person('Ben', 3)];
  await tv.getByTestId('start-playtest').click();
  for (const p of [ann, ben]) await p.getByTestId('game-ready').click();
  await stage(tv, 'live');
  // The page stops for six seconds, as when it is put away, but nothing closes the connection.
  const away = ann.evaluate(() => {
    for (const end = Date.now() + 6_000; Date.now() < end; );
  });
  await expect(tv.getByTestId('game-waits')).toContainText('Waiting for Ann', { timeout: 5_000 });
  await expect(tv.getByTestId('game-tv')).toBeHidden();
  await expect(ben.getByTestId('game-waits')).toHaveText('The game waits for Ann.');
  await expect(tv.getByTestId('game-without')).toHaveText('Go on without Ann');
  await away;
  await stage(tv, 'live');
  await stage(ann, 'live');
  // A pause of the host covers it too, and no button there works meanwhile.
  await tv.getByRole('button', { name: 'Pause' }).click();
  await expect(tv.getByTestId('paused')).toContainText('Round 1, Door Test');
  await expect(ben.getByTestId('game-phone')).toBeHidden();
  await tv.getByTestId('resume').click();
  await stage(tv, 'live');
  // The TV reloads, so everything waits for it.
  await tv.reload();
  await stage(tv, 'live');
  await tv.getByTestId('game-restart-ask').click();
  await tv.getByTestId('game-restart').click();
  await expect(tv.locator('[data-attempt="2"]')).toBeVisible();
});

test('a game with nothing to say to its screens, and a refusal in a word that the match uses too', async ({ launch }) => {
  const folder = (file: string) => path.join(root, 'src/minigames/other-game', file);
  const good = ['server.ts', 'Phone.tsx', 'Tv.tsx', 'bots.ts'].map((file) => [file, readFileSync(folder(file), 'utf8')]);
  // Its screens get null. The first door is refused with the word for a phone that sends too much.
  writeFileSync(folder('server.ts'), good[0][1].replace("step: 'wait', picks", "step: 'pick', picks").replace(/tvView: .*/, 'tvView: () => null as never,').replace(/phoneView: .*/, 'phoneView: () => null as never,').replace("if (state.step !== 'pick') return { refused: 'not_open' };", "if ((data as { door?: unknown } | null)?.door === 1) return { refused: 'slow_down' };"));
  writeFileSync(folder('Phone.tsx'), "import type { PhoneProps } from '../../minigame-kit/contract';\nexport default ({ send, sending, result }: PhoneProps<null, any>) => result ? <p>Over</p> : <>{[1, 2].map((door) => <button key={door} disabled={sending} onClick={() => send({ door })}>Door {door}</button>)}</>;\n");
  writeFileSync(folder('Tv.tsx'), "import type { TvProps } from '../../minigame-kit/contract';\nexport default ({ result }: TvProps<null, any>) => <p>{result ? 'Over' : 'Any door'}</p>;\n");
  writeFileSync(folder('bots.ts'), 'export default () => () => ({ door: 3 });\n');
  try {
    await launch.start('other-game', '--players', '4', '--bots', '3', '--fresh');
  } finally {
    for (const [file, text] of good) writeFileSync(folder(file), text);
  }
  const tv = await launch.openTv();
  const phone = await launch.person('Ann', 1);
  await tv.getByTestId('start-playtest').click();
  await phone.getByTestId('game-ready').click();
  await stage(phone, 'live');
  await expect(tv.getByTestId('game-tv')).toHaveText('Any door');
  await phone.getByRole('button', { name: 'Door 1' }).click();
  await expect(phone.getByTestId('move-status')).toHaveText('The game didn’t take that. If you still can, try again.');
  // Covered is still covered.
  await tv.getByTestId('pause').click();
  await expect(phone.getByRole('button', { name: 'Door 2' })).toBeHidden();
  await expect(tv.getByTestId('game-tv')).toBeHidden();
  await tv.getByTestId('resume').click();
  await stage(phone, 'live');
  await phone.getByRole('button', { name: 'Door 2' }).click();
  await expect(phone.getByTestId('phone-result')).toContainText('Over', { timeout: 15_000 });
});

test('ten people with long names on a small TV and small phones', async ({ launch }) => {
  await launch.start('door-test', '--players', '10', '--bots', '7', '--fresh');
  const tv = await launch.openTv();
  const names = ['Maximiliana Wong', 'WWWWWWWWWWWWWWWW', 'Bartholomew Quin'];
  const phones = [];
  for (const [i, name] of names.entries()) phones.push(await launch.person(name, [1, 5, 10][i]));
  await fits(tv, ['join-url', 'start-playtest', 'seat-10']);
  const all = () => tv.evaluate(() => [...document.querySelectorAll('.gb-tv > main > *')].every((el) => el.scrollHeight <= el.clientHeight + 1 && el.getBoundingClientRect().bottom <= innerHeight));
  // Every seat at once, without scrolling.
  expect(await all()).toBe(true);
  await tv.screenshot({ path: test.info().outputPath('seats.png') });
  await tv.getByTestId('start-playtest').click();
  await stage(tv, 'brief');
  expect(await all()).toBe(true);
  for (const p of phones) await fits(p, ['game-ready']);
  await tv.setViewportSize({ width: 1920, height: 1080 });
  expect(await all()).toBe(true);
  await tv.setViewportSize({ width: 1280, height: 720 });
  for (const p of phones) await p.getByTestId('game-ready').click();
  await stage(tv, 'live');
  for (const p of phones) {
    await expect(p.getByRole('button', { name: 'Door 1' })).toBeVisible({ timeout: 10_000 });
    const box = (await p.getByRole('button', { name: 'Door 1' }).boundingBox())!;
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
    await p.getByRole('button', { name: 'Door 1' }).click();
  }
  await expect(tv.getByTestId('game-result')).toBeVisible({ timeout: 30_000 });
  await fits(tv, ['play-again', 'game-scores']);
  expect(await all()).toBe(true);
});

test('a game that does not load, and one whose TV screen breaks', async ({ launch }) => {
  const at = path.join(root, 'src/minigames/door-test/Tv.tsx');
  const good = readFileSync(at, 'utf8');
  writeFileSync(at, good.replace(/(export default function Tv\([^\n]*\n)/, "$1  if (time() > 500 && !result && sessionStorage.getItem('fixed') !== 'yes') throw new Error('broken on purpose');\n").replace('{ view,', '{ time, view,'));
  try {
    await launch.start('door-test', '--players', '4', '--bots', '3', '--fresh');
  } finally {
    writeFileSync(at, good);
  }
  const tv = await launch.openTv();
  const me = await launch.person('Ann', 1);
  // The phone can't get the game's file for now.
  await me.route(/Phone-.*\.js/, (route) => route.abort());
  await tv.getByTestId('start-playtest').click();
  await expect(me.getByTestId('game-load-failed')).toBeVisible();
  await expect(me.getByTestId('game-ready')).toBeHidden();
  await expect(tv.getByTestId('game-without')).toHaveText('Go on without Ann', { timeout: 20_000 });
  await me.unroute(/Phone-.*\.js/);
  await me.getByTestId('game-reload').click();
  await me.getByTestId('game-ready').click();
  await expect(tv.getByText('This screen can’t show the game')).toBeVisible({ timeout: 20_000 });
  await expect(me.getByText('The game stands still.')).toBeVisible();
  await tv.evaluate(() => sessionStorage.setItem('fixed', 'yes'));
  await tv.getByTestId('game-reload').click();
  await tv.getByTestId('resume').click();
  await find(tv, [me]);
  await expect(tv.getByTestId('game-result')).toBeVisible({ timeout: 20_000 });
});
