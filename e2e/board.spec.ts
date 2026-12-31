import { expect, test as base, type Page } from '@playwright/test';
import { readdirSync, readFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fits, listen } from './greybox.helpers';
import { Launch, projectCopy } from './launch.helpers';

/**
 * A whole board match as Steve starts it: `board:play`, a browser for the laptop, one for each person, and the real computer
 * players. `BOARD_ROUNDS=10` plays the length that a real test has.
 */

const FIRST_PORT = Number(process.env.E2E_PORT ?? 4173) + 90;
const ROUNDS = Number(process.env.BOARD_ROUNDS ?? 2);
/** A round of eight players takes up to a minute and a half with its animations. */
const LONG = 120_000 + ROUNDS * 150_000;
let root: string;
base.beforeAll(() => void (root = projectCopy('board', true)));
base.afterAll(() => rmSync(root, { recursive: true, force: true }));

const test = base.extend<{ launch: Launch; second: Launch }>({
  launch: async ({ browser }, use, info) => {
    const launch = new Launch(browser, FIRST_PORT + 2 * info.parallelIndex, () => root, 'scripts/board-play.ts');
    await use(launch);
    await launch.close();
  },
  second: async ({ browser }, use, info) => {
    const launch = new Launch(browser, FIRST_PORT + 2 * info.parallelIndex + 1, () => root, 'scripts/board-play.ts');
    await use(launch);
    await launch.close();
  },
});

/** In this order: what has only one button, what somebody would like, and then whatever says no. */
const BUTTONS = ['ready', 'opening-roll', 'game-ready', 'roll', 'buy', 'stop-reel', 'walk', 'leave-shop', 'no-item', 'let-happen', 'leave-casino', 'decline-star', 'keep-vault', 'stop-stars', 'credit-later', 'no-raise', 'refuse-raise', 'solo-standard', 'keep-places', 'leave-levers', 'leave-prize', 'keep-card', 'keep-bag', 'decline', 'leave', 'end-turn'];

/** One press on a phone, as somebody who plays along would make it. Says what it was, or null if there was nothing to press. */
async function press(page: Page): Promise<string | null> {
  return page.evaluate((ids) => {
    const usable = (el: Element | null): el is HTMLButtonElement => el instanceof HTMLButtonElement && !el.disabled && el.checkVisibility();
    for (const id of ids) {
      const el = document.querySelector(`[data-testid="${id}"]`);
      if (usable(el)) return el.click(), id;
    }
    for (const box of document.querySelectorAll('[data-testid$="-choice"]')) {
      const el = [...box.querySelectorAll('button')].find(usable);
      if (el) return el.click(), box.getAttribute('data-testid');
    }
    return null;
  }, BUTTONS);
}
/** The host's buttons that take the match on, as in an ordinary match. Going on without somebody who isn't ready is another one. */
const HOST = ['start-rounds', 'finish-round'];
async function hostOn(tv: Page): Promise<void> {
  for (const id of HOST) {
    const button = tv.getByTestId(id);
    if ((await button.isVisible()) && (await button.isEnabled())) await button.click({ timeout: 2_000 }).catch(() => {});
  }
}
/** Everyone plays on until this is so. Returns everything that was pressed on phones. */
async function playUntil(tv: Page, phones: Page[], until: () => Promise<boolean>, ms: number): Promise<Record<string, number>> {
  const pressed: Record<string, number> = {};
  for (const end = Date.now() + ms; !(await until()); ) {
    if (Date.now() > end) throw new Error(`nothing after ${ms / 1000} s: ${await textOf(tv, 'headline')}`);
    await expect(tv.getByTestId('bot-stuck')).toBeHidden();
    await hostOn(tv);
    for (const phone of phones) {
      const what = await press(phone);
      if (what) pressed[what] = (pressed[what] ?? 0) + 1;
    }
    await tv.waitForTimeout(150);
  }
  return pressed;
}
/** What it says there right now, without waiting for it to appear. */
const textOf = (tv: Page, id: string) => tv.evaluate((x) => document.querySelector(`[data-testid="${x}"]`)?.textContent ?? '', id);
const phase = (tv: Page, is: string) => async () => (await tv.getByTestId('tv').getAttribute('data-phase')) === is;

/** Every card is on the screen, clear of the bars above and below, and the board is big enough to follow. */
async function introFits(tv: Page): Promise<void> {
  const box = async (what: string) => (await tv.locator(what).first().boundingBox())!;
  const [top, bottom, board] = [await box('.gb-tv > header'), await box('.gb-intro > footer'), await box('.gb-intro svg')];
  for (const card of [...(await tv.getByTestId('intro-card').all()), tv.getByTestId('board-text')]) {
    const { y, height } = (await card.boundingBox())!;
    expect(y).toBeGreaterThanOrEqual(top.y + top.height);
    expect(y + height).toBeLessThanOrEqual(bottom.y);
  }
  expect(Math.min(board.width, board.height)).toBeGreaterThan(200);
}

test(`one phone and seven computer players: from the code on the TV to the standings, ${ROUNDS} rounds`, async ({ launch }) => {
  test.setTimeout(LONG);
  await launch.start('--players', '8', '--bots', '7', '--rounds', String(ROUNDS), '--speed', 'fast', '--seed', '11', '--fresh');
  const tv = await launch.openTv();

  // Phones can load everything in this folder. No decisions of computer players, no keys.
  const app = path.join(root, '.data-board', String(launch.port), 'app');
  const files = readdirSync(path.join(app, 'public'), { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => readFileSync(path.join(f.parentPath, f.name), 'utf8')).join('\n');
  for (const secret of ['stars decide the match', 'more use to the other pawn', new URL(launch.tvUrl).searchParams.get('key')!, 'bad_bot_key', 'PLAYTEST_BOT_KEY']) expect(files.includes(secret), secret).toBe(false);
  expect(readFileSync(path.join(app, 'server.js'), 'utf8')).not.toContain('stars decide the match');

  await expect(tv.getByTestId('roster')).toContainText('8 seats: 1 person and 7 computer players.');
  await fits(tv, ['join-url', 'start-playtest', 'seat-8']);
  await expect(tv.getByTestId('start-playtest')).toBeDisabled();
  const me = await launch.person('Alexandria Smyth', 5);
  await fits(me, ['pick-seat-1', 'pick-seat-8']);
  await tv.screenshot({ path: test.info().outputPath('lobby.png') });
  const heard = listen(me);
  await me.reload();
  await expect(me.getByTestId('pick-seat-5')).toBeVisible();
  await tv.getByTestId('start-playtest').click();

  // Getting ready and the opening dice, as in any match.
  await expect(tv.getByTestId('tv')).toHaveAttribute('data-phase', 'intro');
  await expect(tv.getByTestId('board-text')).toBeVisible();
  await expect(me.getByTestId('ready')).toBeVisible();
  await introFits(tv);
  await tv.screenshot({ path: test.info().outputPath('intro.png') });
  const pressed = await playUntil(tv, [me], phase(tv, 'finished'), LONG - 60_000);
  expect(pressed.ready).toBe(1);
  expect(pressed['opening-roll']).toBe(1);
  expect(pressed.roll).toBeGreaterThanOrEqual(Math.floor(ROUNDS / 2));
  await expect(tv.getByTestId('tv')).toContainText('Alexandria Smyth');
  await tv.screenshot({ path: test.info().outputPath('standings.png') });
  // The person's phone never got anything about the test or the computer players that the room doesn't see.
  expect(heard.join()).not.toMatch(/"stuck"|"tv":\{/);
  await launch.stop();
  expect(launch.out).toMatch(/decisions by computer players\. Refused: 0\. Sent again: 0\. Safest answer after an error: 0\. Stuck: 0\./);
});

test('two people in one team and a draft that this test was given: it is played, paid once, and the board goes on', async ({ launch }) => {
  test.setTimeout(420_000);
  await launch.start('--players', '4', '--bots', '2', '--rounds', '10', '--speed', 'instant', '--seed', '4242', '--game', 'parcel-recall', '--fresh');
  const tv = await launch.openTv();
  await expect(tv.getByTestId('board-text')).toContainText('Parcel Recall');
  const [ann, ben] = [await launch.person('Ann', 1), await launch.person('Ben', 2)];
  await tv.getByTestId('start-playtest').click();
  await expect(tv.getByTestId('board-text')).toContainText(/[Rr]ounds? \d/);
  await introFits(tv);
  await expect(tv.getByTestId('playtest-label')).toHaveText(/^Board test: draft game in round \d+$/);
  await tv.screenshot({ path: test.info().outputPath('intro.png') });
  await playUntil(tv, [ann, ben], async () => (await tv.locator('[data-testid=minigame][data-stage=live]').count()) > 0, 300_000);
  const round = await tv.getByTestId('round').textContent();
  await expect(tv.locator('.gb-mg-head h2')).toHaveText('Parcel Recall');

  // They watch the TV and enter what they saw.
  const order: string[] = [];
  for (let n = 1; n <= 5; n++) {
    await expect(tv.getByTestId('game-tv').getByText(`Parcel ${n} of 5`)).toBeVisible({ timeout: 10_000 });
    order.push((await tv.getByTestId('game-tv').locator('li').nth(n - 1).textContent())!.trim());
  }
  for (const phone of [ann, ben]) {
    await expect(phone.getByTestId('send-order')).toBeVisible({ timeout: 10_000 });
    for (const parcel of order) await phone.getByTestId(`parcel-${parcel}`).click();
    await phone.getByTestId('send-order').click();
    await expect(phone.getByTestId('move-status')).toHaveText('✓ Counted');
  }
  await expect(tv.getByTestId('finish-round')).toBeVisible({ timeout: 40_000 });
  await expect(ann.getByTestId('my-result')).toContainText('coins');
  const coins = await ann.locator('.phone-stats').textContent();
  await ann.reload();
  await expect(ann.locator('.phone-stats')).toHaveText(coins!);

  // And back on the board, everybody goes on.
  await tv.getByTestId('finish-round').click();
  await expect(tv.getByTestId('round')).not.toHaveText(round!);
  await expect(tv.getByTestId('board')).toBeVisible();
  await playUntil(tv, [ann, ben], async () => (await textOf(tv, 'headline')).includes('Bot'), 90_000);
});

test('stopped and started again with the same command, beside another match', async ({ launch, second }) => {
  test.setTimeout(300_000);
  const args = ['--players', '4', '--bots', '3', '--rounds', '10', '--speed', 'fast'];
  await launch.start(...args, '--fresh');
  await second.start('--players', '3', '--bots', '2', '--rounds', '1', '--speed', 'instant', '--fresh');
  const [tv, tv2] = [await launch.openTv(), await second.openTv()];
  const [ann, cat] = [await launch.person('Ann', 2), await second.person('Cat', 1)];
  await tv.getByTestId('start-playtest').click();
  await tv2.getByTestId('start-playtest').click();
  await playUntil(tv, [ann], async () => (await textOf(tv, 'round')).startsWith('Round 1 of 10'), 60_000);

  await launch.stop('SIGKILL');
  await expect(tv.getByTestId('conn-status')).not.toHaveText('Connected');
  // The other one doesn't notice.
  await expect(tv2.getByTestId('conn-status')).toHaveText('Connected');
  await launch.start(...args);
  expect(launch.out).toContain('This goes on with your last match');
  await expect(tv.getByTestId('paused')).toContainText('The game server restarted', { timeout: 20_000 });
  await expect(tv.getByTestId('reconnected')).toHaveText('Every phone is connected.', { timeout: 20_000 });
  await expect(ann.getByTestId('me-name')).toHaveText('Ann');
  await tv.getByTestId('resume').click();
  await playUntil(tv, [ann], async () => (await textOf(tv, 'round')).startsWith('Round 2 of 10'), 150_000);
  await playUntil(tv2, [cat], phase(tv2, 'finished'), 100_000);
  // Nothing went near the saves of ordinary matches or of `game:play`.
  expect(readdirSync(root).filter((f) => f.startsWith('.data'))).toEqual(['.data-board']);
});
