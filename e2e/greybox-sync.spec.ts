import { expect, type Page } from '@playwright/test';
import { exitsFrom, initialBoard, LEVERS } from '../src/shared/board';
import { test, type Greybox } from './greybox.helpers';

/** What the TV has shown, noted by the page itself so nothing is missed between two looks. */
interface Shown {
  at: number;
  view: number[];
  space: string;
  headline: string;
  looking: boolean;
}
const OVERVIEW = [0, 0, 1600, 900];

async function watch(tv: Page): Promise<void> {
  const pawn = (await tv.locator('.gbb-pawn.active').getAttribute('data-testid'))!;
  await tv.evaluate((id) => {
    const log: unknown[] = ((window as unknown as { shown: unknown[] }).shown = []);
    const text = (name: string) => document.querySelector(`[data-testid=${name}]`)?.textContent ?? '';
    (function frame() {
      log.push({
        at: Date.now(),
        view: document.querySelector('[data-testid=board]')?.getAttribute('viewBox')?.split(' ').map(Number) ?? [],
        space: document.querySelector(`[data-testid="${id}"]`)?.getAttribute('data-space') ?? '',
        headline: text('headline'),
        looking: !!text('looking'),
      });
      requestAnimationFrame(frame);
    })();
  }, pawn);
}
const shown = (tv: Page) => tv.evaluate(() => (window as unknown as { shown: Shown[] }).shown);
const walked = (log: Shown[]) => log.map((x) => x.space).filter((s, i, all) => s && s !== all[i - 1]);

/** Notes the moment each prompt first appears on a phone. */
const listen = (page: Page) =>
  page.evaluate(() => {
    const seen: { id: string; at: number }[] = ((window as unknown as { prompts: unknown }).prompts = []) as never;
    let last = '';
    (function frame() {
      const now = ['route-choice', 'lever-choice', 'star-choice', 'end-turn'].find((id) => document.querySelector(`[data-testid=${id}]`)) ?? '';
      if (now && now !== last) seen.push({ id: now, at: Date.now() });
      last = now;
      requestAnimationFrame(frame);
    })();
  });

/** Sends a command straight to the server, as an altered phone page could. */
const force = (page: Page, make: 'endTurn' | 'answer') =>
  page.evaluate(async (type) => {
    const { socket } = (window as unknown as { __game: { socket: import('socket.io-client').Socket } }).__game;
    const snap = await new Promise<any>((resolve) => (socket.once('snapshot', resolve), socket.emit('sync')));
    const { choice } = snap.me;
    const command = type === 'answer' ? { type, choiceId: choice?.id, option: choice?.options[0] } : { type, turnId: snap.public.turn.turnId };
    return socket.timeout(3000).emitWithAck('command', { commandId: Math.random().toString(36), command });
  }, make);

/** A match at its first roll, with the TV and the phones set to different motion preferences. */
async function firstTurn(game: Greybox, tvMotion: Greybox['reducedMotion'], phoneMotion: Greybox['reducedMotion']) {
  const tv = await game.openTv();
  game.reducedMotion = phoneMotion;
  await game.join(['Ana', 'Ben', 'Cy', 'Dot']);
  await game.toRoundOne();
  // Only now, so that nobody has to watch the wheel spin.
  await tv.emulateMedia({ reducedMotion: tvMotion });
  const name = await game.active();
  return { tv, name, page: game.phone(name) };
}

for (const [tvMotion, phoneMotion] of [
  ['no-preference', 'reduce'],
  ['reduce', 'no-preference'],
  ['reduce', 'reduce'],
] as const) {
  test(`phones ask nothing until the TV has shown the move (TV ${tvMotion}, phones ${phoneMotion})`, async ({ game }) => {
    const { tv, name, page } = await firstTurn(game, tvMotion, phoneMotion);
    await watch(tv);
    await listen(page);
    await page.getByTestId('roll').click();

    // A road and then a lever in one roll. Early presses are refused even when they skip the phone's own page.
    const prompt = page.getByTestId('route-choice').or(page.getByTestId('lever-choice')).or(page.getByTestId('end-turn'));
    const met: string[] = [];
    for (;;) {
      await expect(prompt).toHaveCount(0);
      await expect(page.getByTestId('waiting')).toBeVisible();
      const early = await Promise.all([force(page, 'endTurn'), force(page, 'answer')]);
      expect(early.map((r) => r.ok)).toEqual([false, false]);
      expect(early.map((r) => r.error)).toContain('still_moving');
      await expect(prompt).toBeVisible({ timeout: 15_000 });
      if (await page.getByTestId('end-turn').isVisible()) break;
      const kind = (await page.getByTestId('lever-choice').isVisible()) ? 'lever' : 'route';
      met.push(kind);
      await (kind === 'lever' ? page.getByTestId('pull') : await game.road(page, LEVERS.platform)).click();
    }
    expect(met).toEqual(['route', 'lever']);
    await page.getByTestId('end-turn').click();
    await expect(tv.getByTestId('headline')).toHaveText(/ to roll$/);
    await expect(tv.getByTestId('headline')).not.toHaveText(`${name} to roll`);

    const log = await shown(tv);
    const roll = Number(log.find((x) => / rolled \d$/.test(x.headline))!.headline.at(-1));
    const path = walked(log);
    // Every step was on screen, one space at a time, and it was over before the next player was called.
    expect(path).toHaveLength(roll + 1);
    path.slice(1, 5).forEach((to, i) => expect(exitsFrom(initialBoard(), path[i])).toContain(to));
    const handedOver = log.find((x) => / to roll$/.test(x.headline) && !x.headline.startsWith(name))!;
    const arrived = log.find((x) => x.space === path.at(-1))!;
    expect(handedOver.at - arrived.at).toBeGreaterThan(850);

    // Each prompt came up with the pawn already standing where it had to decide.
    const prompts = await page.evaluate(() => (window as unknown as { prompts: { id: string; at: number }[] }).prompts);
    expect(prompts.map((p) => p.id)).toEqual(['route-choice', 'lever-choice', 'end-turn']);
    const stood = prompts.map((p) => log.filter((x) => x.at <= p.at).at(-1)!.space);
    expect(stood).toEqual([path[2], LEVERS.platform, path.at(-1)]);
  });
}

test('a move survives a pause, a phone refresh and a TV refresh, and is skipped after a server restart', async ({ game }) => {
  const { tv, name, page } = await firstTurn(game, 'no-preference', 'reduce');
  await watch(tv);
  await page.getByTestId('roll').click();
  await expect(tv.getByTestId('headline')).toHaveText(/ rolled \d$/);
  // Paused halfway: the TV stands still, and nothing is asked however long it lasts.
  await tv.getByTestId('pause').click();
  await expect(page.getByTestId('paused')).toBeVisible();
  await tv.waitForTimeout(300);
  const held = (await shown(tv)).at(-1)!;
  await tv.waitForTimeout(2500);
  expect((await shown(tv)).at(-1)).toMatchObject({ space: held.space, headline: held.headline });
  await expect(page.getByTestId('route-choice')).toHaveCount(0);
  // The phone comes back in the middle of it and still waits for the rest.
  await page.reload();
  await expect(page.getByTestId('waiting')).toBeVisible();
  await tv.getByTestId('resume').click();
  await expect(page.getByTestId('route-choice')).toBeVisible();
  const path = walked(await shown(tv));
  expect(path).toHaveLength(3);
  expect(await tv.locator('.gbb-pawn.active').getAttribute('data-space')).toBe(path[2]);

  // The TV itself refreshes during the next stretch. It joins in again and the phone waits for it.
  await (await game.road(page, LEVERS.platform)).click();
  await expect(tv.getByTestId('headline')).toHaveText(new RegExp(`^${name} (takes|rolled)`));
  await tv.reload();
  await expect(tv.getByTestId('board')).toBeVisible();
  await expect(page.getByTestId('lever-choice')).toBeVisible();
  await expect(tv.getByTestId('headline')).toHaveText(`${name}: pull the platform lever?`);
  expect(await tv.locator('.gbb-pawn.active').getAttribute('data-space')).toBe(LEVERS.platform);

  // The server stops while the platform turns. Everything is settled when it returns, so nobody waits again.
  await page.getByTestId('pull').click();
  await expect(tv.getByTestId('headline')).toHaveText(`${name} pulls the platform lever!`);
  await game.kill();
  await game.start();
  await expect(tv.getByTestId('reconnected')).toHaveText('Every phone is connected.', { timeout: 20_000 });
  await expect(tv.getByTestId('board')).toHaveAttribute('data-quarter', '1');
  await tv.getByTestId('resume').click();
  await expect(page.getByTestId('end-turn')).toBeVisible({ timeout: 1000 });
});

/** Drags the phone's own board, as a finger would. */
async function drag(page: Page, dx: number, { release = true } = {}): Promise<void> {
  const box = (await page.getByTestId('phone-board-view').boundingBox())!;
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let i = 1; i <= 4; i++) await page.mouse.move(x + (dx * i) / 4, y);
  if (release) await page.mouse.up();
}
const phoneView = async (page: Page) => (await page.getByTestId('phone-board-view').locator('svg').getAttribute('viewBox'))!.split(' ').map(Number);
const tvView = async (tv: Page) => (await tv.getByTestId('board').getAttribute('viewBox'))!.split(' ').map(Number);
const near = (a: number[], b: number[]) => a.every((x, i) => Math.abs(x - b[i]) < 12);
const follows = (page: Page, tv: Page) => expect.poll(async () => near(await tvView(tv), await phoneView(page))).toBe(true);
const settles = (tv: Page, view: number[]) => expect.poll(async () => near(await tvView(tv), view), { timeout: 8000 }).toBe(true);

/** The board open and zoomed in on this phone, and scrolled to where it can be dragged. */
async function openBoard(page: Page): Promise<void> {
  await page.getByTestId('phone-board').locator('summary').click();
  for (let i = 0; i < 3; i++) await page.getByTestId('zoom-in').click();
  await page.getByTestId('phone-board-view').scrollIntoViewIfNeeded();
}

test('sharing the phone view steers the TV only while the player moves it, and tracking comes back by itself', async ({ game }) => {
  const { tv, name, page } = await firstTurn(game, 'no-preference', 'reduce');
  await watch(tv);
  await openBoard(page);
  const looking = tv.getByTestId('looking');

  // Private until shared, and sharing alone changes nothing.
  await drag(page, 60);
  await tv.waitForTimeout(400);
  expect(await tvView(tv)).toEqual(OVERVIEW);
  await page.getByTestId('look-around').click();
  await tv.waitForTimeout(600);
  expect(await tvView(tv)).toEqual(OVERVIEW);
  await expect(looking).toHaveCount(0);

  // Between moves: the TV follows the finger, holds while it rests, and returns to the overview after about 1.2 seconds.
  await drag(page, -50, { release: false });
  await expect(looking).toHaveText(`${name} is looking around`);
  await follows(page, tv);
  await tv.waitForTimeout(1800);
  await expect(looking).toBeVisible();
  await page.mouse.up();
  const released = Date.now();
  await expect(looking).toHaveCount(0);
  const wait = Date.now() - released;
  expect(wait).toBeGreaterThan(900);
  expect(wait).toBeLessThan(2100);
  await settles(tv, OVERVIEW);
  // Still shared: moving again steers again, with no switch to press.
  await drag(page, 40);
  await follows(page, tv);
  await settles(tv, OVERVIEW);

  // Shared but untouched, the camera follows the pawn to the fork and frames the decision.
  await page.getByTestId('roll').click();
  await expect(page.getByTestId('route-choice')).toBeVisible();
  const quiet = (await shown(tv)).filter((x) => / rolled \d$/.test(x.headline));
  expect(quiet.some((x) => x.looking)).toBe(false);
  expect(quiet.some((x) => x.view[2] < 1000)).toBe(true);
  await tv.waitForTimeout(2000);
  const framing = await tvView(tv);
  expect(framing[2]).toBeLessThan(1500);

  // Steering during a decision gives way to the decision's own view.
  await drag(page, 70);
  await follows(page, tv);
  await settles(tv, framing);
  await expect(page.getByTestId('look-around')).toHaveText('Stop moving the TV');
});

test('steering during a move gives way to the pawn if it still walks, and to what comes next if it has stopped', async ({ game }) => {
  const { tv, name, page } = await firstTurn(game, 'no-preference', 'reduce');
  await openBoard(page);
  await page.getByTestId('look-around').click();
  await page.getByTestId('roll').click();
  await expect(page.getByTestId('route-choice')).toBeVisible();
  await watch(tv);

  // Three steps and a landing: a pan at the start is over long before the pawn is.
  const other = (await tv.getByTestId('route-1').getAttribute('data-exit')) === 'p47' ? 'way-1' : 'way-2';
  await page.getByTestId(other).click();
  await expect(page.getByTestId('waiting')).toBeVisible();
  await drag(page, 60);
  await expect(page.getByTestId('end-turn')).toBeVisible();
  const log = await shown(tv);
  const last = log.map((x) => x.looking).lastIndexOf(true);
  expect(last).toBeGreaterThan(0);
  const after = log.slice(last + 1).filter((x) => !x.headline.includes('is done'));
  // The pawn was still being shown when tracking came back, and the camera closed in on it.
  expect(after.length).toBeGreaterThan(5);
  const pawnView = await tv.evaluate((space) => {
    const t = document.querySelector(`[data-space="${space}"]`)!.getAttribute('transform')!.match(/-?[\d.]+/g)!.map(Number);
    return t;
  }, after.at(-1)!.space);
  const off = (v: number[]) => Math.hypot(v[0] + v[2] / 2 - pawnView[0], v[1] + v[3] / 2 - pawnView[1]);
  expect(off(after.at(-1)!.view)).toBeLessThan(off(after[0].view));

  // A pan as the turn ends: back to the overview, never stuck.
  await drag(page, -60);
  await expect(tv.getByTestId('looking')).toHaveText(`${name} is looking around`);
  await settles(tv, OVERVIEW);

  // Changing turns takes the camera away at once, even with a finger still on the board.
  await drag(page, 50, { release: false });
  await expect(tv.getByTestId('looking')).toBeVisible();
  await expect(tv.getByTestId('headline')).toHaveText(/ to roll$/, { timeout: 10_000 });
  await expect(tv.getByTestId('looking')).toHaveCount(0);
  await settles(tv, OVERVIEW);
  await expect(page.getByTestId('look-around')).toHaveCount(0);
  await page.mouse.up();
  await drag(page, 50);
  await tv.waitForTimeout(500);
  expect(near(await tvView(tv), OVERVIEW)).toBe(true);
});

test('closing the board or losing the phone hands the TV back', async ({ game }) => {
  const { tv, page } = await firstTurn(game, 'no-preference', 'reduce');
  await openBoard(page);
  await page.getByTestId('look-around').click();
  const looking = tv.getByTestId('looking');
  for (const leave of [() => page.getByTestId('phone-board').locator('summary').click(), () => page.goto('about:blank')]) {
    if (!(await page.getByTestId('look-around').isVisible())) {
      await openBoard(page);
      await page.getByTestId('look-around').click();
    }
    await drag(page, 60);
    await expect(looking).toBeVisible();
    const at = Date.now();
    await leave();
    await expect(looking).toHaveCount(0);
    // Sooner than the 1.2 seconds it would take without leaving.
    expect(Date.now() - at).toBeLessThan(900);
    await settles(tv, OVERVIEW);
  }
});
