import type { Page } from '@playwright/test';
import { expect } from '@playwright/test';
import { FORTUNE_LIST, FORTUNES } from '../src/shared/fortune';
import { crash, fits, listen, openScenario as open, split, test, type Greybox } from './greybox.helpers';

/** The Lucky and Unlucky wheels and the regional Events on real pages, each opened in a prepared test situation. */

/** As long as names can be. */
const LONG_NAMES = ['Bartholomew the', 'Wilhelmina Worth', 'Maximilian Mount', 'Anastasia Montgo', 'Christopher Wood', 'Alexandrina Whit', 'Montgomery Wells', 'Guinevere Morgan', 'Theodore Mammoth', 'Josephine Wombat'].map((n) => n.slice(0, 14).trim());
const LONG = { timeout: 25_000 };

const moment = async (tv: Page, event: string) => expect(tv.getByTestId('moment')).toHaveAttribute('data-event', event, LONG);

async function roll(game: Greybox): Promise<string> {
  const name = await game.active();
  await game.phone(name).getByTestId('roll').click();
  return name;
}
async function endTurn(game: Greybox, name: string): Promise<void> {
  await game.phone(name).getByTestId('end-turn').click(LONG);
}
async function fitsTv(tv: Page, id: string): Promise<void> {
  const [card, line] = await Promise.all([id, 'headline'].map(async (x) => (await tv.getByTestId(x).boundingBox())!));
  expect(card.y).toBeGreaterThanOrEqual(0);
  expect(card.x).toBeGreaterThanOrEqual(0);
  expect(card.y + card.height).toBeLessThanOrEqual(line.y);
  // Next to the scores, not over them.
  expect(card.x + card.width).toBeLessThanOrEqual((await tv.getByTestId('scores').boundingBox())!.x);
  expect(await tv.evaluate(() => document.documentElement.scrollHeight - window.innerHeight)).toBeLessThanOrEqual(0);
}
/** No team's panel has to scroll. */
const scoresFit = async (tv: Page) => expect(await tv.getByTestId('scores').evaluate((el) => Math.max(el.scrollHeight - el.clientHeight, el.scrollWidth - el.clientWidth))).toBeLessThanOrEqual(0);

test('the Lucky wheel shows every slice as large as it is likely, and the prize goes to the team', async ({ game }, info) => {
  const tv = await open(game, 'lucky-jackpot');
  const name = await roll(game);
  await moment(tv, 'fortune');
  expect(await tv.locator('.gb-trick-wheel [data-share]').evaluateAll((all) => all.map((el) => Number(el.getAttribute('data-share'))))).toEqual(FORTUNE_LIST.map((f) => FORTUNES[f].share));
  await expect(tv.getByTestId('wheel-list')).toContainText('5 coins38%');
  await expect(tv.getByTestId('wheel-entry')).toHaveText('Jackpot5%');
  await expect(tv.getByTestId('moment-detail')).toHaveText('Gain 20 coins!');
  await fitsTv(tv, 'moment');
  await tv.screenshot({ path: info.outputPath('tv-lucky.png') });
  await expect(game.phone(name).getByTestId('waiting')).toHaveText('Jackpot!');
  await moment(tv, 'coins');
  await expect(tv.getByTestId('moment')).toContainText('gains 20 coins!');
  await tv.screenshot({ path: info.outputPath('tv-jackpot.png') });
  await expect(game.phone(name).getByTestId('my-stats')).toContainText('40 coins', LONG);
});

test('something impossible pays coins instead, and everybody hears why', async ({ game }, info) => {
  const tv = await open(game, 'lucky-last');
  const first = await roll(game);
  await moment(tv, 'fortune');
  await expect(tv.getByTestId('moment')).toContainText('Next roll +2? Not possible!');
  await expect(tv.getByTestId('moment-detail')).toHaveText('This pawn doesn’t move again. So it is 5 coins instead!');
  await tv.screenshot({ path: info.outputPath('tv-impossible.png') });
  await expect(game.phone(first).getByTestId('phone')).toContainText('This pawn doesn’t move again. So it is 5 coins instead!');
  await endTurn(game, first);
  const second = await roll(game);
  await moment(tv, 'fortune');
  await expect(tv.getByTestId('moment-detail')).toHaveText('This pawn doesn’t move again. So it costs up to 5 coins instead.');
  await tv.screenshot({ path: info.outputPath('tv-unlucky.png') });
  await expect(game.phone(second).getByTestId('my-stats')).toContainText('15 coins', LONG);
});

test('Roll again is a second, plain roll, a crash does not lose it, and it comes once in a turn', async ({ game }, info) => {
  const tv = await open(game, 'lucky-twice');
  const name = await roll(game);
  const page = game.phone(name);
  await expect(page.getByTestId('your-turn')).toContainText('Roll again!', LONG);
  await expect(page.getByTestId('roll-note')).toContainText('no item can change it');
  await expect(tv.getByTestId('headline')).toHaveText(`${name} to roll once more`);
  await expect(page.getByTestId('usable')).toBeHidden();
  await page.screenshot({ path: info.outputPath('phone-again.png') });
  await crash(game);
  await page.getByTestId('roll').click(LONG);
  await expect(tv.getByTestId('headline')).toHaveText(`${name} rolls again: 5`);
  // The steps left are those of the second roll.
  await expect(tv.getByTestId('steps-left')).toHaveText('3 steps left', LONG);
  await page.getByTestId('leave-shop').click();
  await page.getByRole('button', { name: 'North road' }).click(LONG);
  await moment(tv, 'fortune');
  await expect(tv.getByTestId('moment-detail')).toHaveText('Only one extra roll in a turn. So it is 5 coins instead!');
  await endTurn(game, name);
});

test('the host can press the second roll too, for a phone that dropped out after the first', async ({ game }) => {
  const tv = await open(game, 'lucky-twice');
  const name = await roll(game);
  const page = game.phone(name);
  await expect(page.getByTestId('your-turn')).toContainText('Roll again!', LONG);
  await page.goto('about:blank');
  await expect(tv.getByTestId('missing')).toContainText(`${name}'s phone is disconnected.`);
  await tv.getByTestId(`roll-for-${name}`).click();
  await expect(tv.getByTestId('headline')).toHaveText(`${name} rolls again: 5`);
});

test('the wheel does not give its result away while it turns, on the TV or on a phone', async ({ game }, info) => {
  const tv = await open(game, 'unlucky-shop');
  for (const page of [tv, ...game.phones.map((p) => p.page)]) await page.emulateMedia({ reducedMotion: 'no-preference' });
  const name = await roll(game);
  await moment(tv, 'fortune');
  await expect(tv.getByTestId('headline')).toContainText('spins the Unlucky wheel…');
  await expect(tv.getByTestId('moment-detail')).toBeHidden();
  await expect(tv.locator('[data-testid^="prices-"]')).toHaveCount(0);
  await expect(game.phone(name).getByTestId('phone-prices')).toBeHidden();
  await tv.screenshot({ path: info.outputPath('tv-turning.png') });
  await expect(tv.getByTestId('moment-detail')).toHaveText('Everything costs 3 coins more at your team’s next shop.', LONG);
  await moment(tv, 'shopChange');
  await tv.screenshot({ path: info.outputPath('tv-surcharge.png') });
  await expect(tv.locator('[data-testid^="prices-"]')).toHaveText('Shop +3', LONG);
  await expect(game.phone(name).getByTestId('phone-prices')).toHaveText('Everything costs your team 3 coins more at its next shop.');
});

test('a full bag makes room for an item from the wheel, or leaves it', async ({ game }, info) => {
  const tv = await open(game, 'lucky-full');
  const name = await roll(game);
  const page = game.phone(name);
  await expect(page.getByTestId('item-choice')).toBeVisible(LONG);
  await page.locator('[data-testid^="take-"]').click();
  await expect(page.getByTestId('make-room')).toBeVisible();
  await fits(page, ['keep-bag']);
  await page.screenshot({ path: info.outputPath('phone-room.png') });
  await page.getByTestId('keep-bag').click();
  await page.getByTestId('no-item').click();
  await endTurn(game, name);
  await expect(tv.getByTestId('headline')).toContainText(/to roll$/, LONG);
});

const LASTING = [
  { event: 'express', name: 'Express route', on: 'express', left: '2 more rounds' },
  { event: 'closed', name: 'Gate closed', on: 'closed', left: '2 more rounds' },
  { event: 'toll', name: 'Toll gate', on: 'toll', left: '6 more rounds' },
  { event: 'trap', name: 'Path trap', on: 'trap', left: '4 more rounds' },
] as const;
for (const { event, name: title, on, left } of LASTING)
  test(`${title}: announced, drawn on every board, with its time left, and still there after a crash`, async ({ game }, info) => {
    const tv = await open(game, `event-${event}`);
    const name = await roll(game);
    await moment(tv, 'region');
    await expect(tv.getByTestId('moment')).toContainText(`${title}!`);
    await expect(tv.getByTestId('event-tiles').locator('li')).toHaveCount(3);
    await expect(tv.getByTestId(`event-tile-${event}`)).toHaveClass(/lit/);
    await expect(tv.getByTestId(`on-board-${on}`)).toBeVisible();
    await fitsTv(tv, 'moment');
    await tv.screenshot({ path: info.outputPath('tv-event.png') });
    const phone = game.phone(name);
    await expect(phone.getByTestId(`running-${event}`)).toContainText(left, LONG);
    await endTurn(game, name);
    await crash(game);
    await expect(tv.getByTestId(`running-${event}`)).toContainText(title);
    await tv.screenshot({ path: info.outputPath('tv-running.png') });
    await phone.getByTestId('phone-board').locator('summary').click();
    await expect(phone.getByTestId('phone-board').getByTestId(`on-board-${on}`)).toHaveCount(1);
    if (event === 'trap') {
      await roll(game);
      await moment(tv, 'charge');
      await expect(tv.getByTestId('moment')).toContainText('Path trap!');
      await tv.screenshot({ path: info.outputPath('tv-charge.png') });
      await expect(tv.getByTestId('on-board-trap')).toHaveCount(0, LONG);
      return;
    }
    const page = game.phone(await roll(game));
    if (event === 'closed') {
      // There is no choice left at the fork, and the pawn goes over the platform.
      await expect(tv.getByTestId('gate-shut')).toHaveCount(1);
      await expect(page.getByTestId('waiting').or(page.getByTestId('end-turn'))).toBeVisible();
      await expect(page.getByTestId('route-choice')).toBeHidden();
      return;
    }
    await expect(page.getByTestId('route-choice')).toBeVisible(LONG);
    await fits(page, ['way-2']);
    await page.screenshot({ path: info.outputPath('phone-roads.png') });
    await tv.screenshot({ path: info.outputPath('tv-roads.png') });
    if (event === 'express') await expect(page.getByRole('button', { name: 'Express route east' })).toBeVisible();
    else {
      const west = page.getByRole('button', { name: 'Straight on west' });
      await expect(west).toContainText(/up to 3 coins toll to /);
      await west.click();
      await moment(tv, 'charge');
      await expect(tv.getByTestId('moment')).toContainText('Toll gate:');
      await tv.screenshot({ path: info.outputPath('tv-charge.png') });
    }
  });

for (const [event, next] of [['walkway', 'warp'], ['boost', 'boosted'], ['shared', 'coins']] as const)
  test(`the Event on the platform: ${event}`, async ({ game }, info) => {
    const tv = await open(game, `event-${event}`);
    await roll(game);
    await moment(tv, 'region');
    await tv.screenshot({ path: info.outputPath('tv-event.png') });
    if (next === 'warp') await expect(tv.getByTestId('headline')).toHaveText('Everyone on the platform moves one step on', LONG);
    else await moment(tv, next);
    await tv.screenshot({ path: info.outputPath('tv-after.png') });
    await expect(tv.getByTestId('running-events')).toHaveCount(0);
  });

test('two Blue spaces turn Lucky, for everyone and on every board', async ({ game }, info) => {
  const tv = await open(game, 'event-lucky');
  const name = await roll(game);
  await moment(tv, 'region');
  await expect(tv.locator('[data-space="b"][data-kind="lucky"]')).toHaveCount(1);
  await endTurn(game, name);
  const phone = game.phone(name);
  await phone.getByTestId('phone-board').locator('summary').click();
  await phone.locator('[data-testid="phone-board-view"] [data-space="p21"][data-kind="lucky"]').click();
  await expect(phone.getByTestId('space-info')).toContainText('Lucky.');
  await tv.screenshot({ path: info.outputPath('tv-stretch.png') });
});

test('an Event that cannot matter any more is explained, and nothing happens', async ({ game }, info) => {
  const tv = await open(game, 'event-nothing');
  const name = await game.active();
  await game.finishTurn(name);
  await roll(game);
  await moment(tv, 'region');
  await expect(tv.getByTestId('moment')).toContainText('Nothing changes here any more');
  await expect(tv.getByTestId('moment-detail')).toHaveText('With so few turns left, none of the three could make a difference to anyone.');
  await expect(tv.locator('[data-testid="event-tiles"] .not')).toHaveCount(3);
  await tv.screenshot({ path: info.outputPath('tv-nothing.png') });
});

test('the market: every price change and the real saving are on the phone, a crash keeps them, and it sells one item', async ({ game }, info) => {
  const tv = await open(game, 'market-prices');
  const name = await roll(game);
  const page = game.phone(name);
  const { mate, rivals } = await split(game, name);
  const heard = rivals.map((r) => listen(game.phone(r)));
  for (const r of rivals) await game.phone(r).reload();
  await expect(page.getByTestId('shop-choice')).toContainText('Market', LONG);
  const terms = page.getByTestId('price-terms');
  await expect(terms).toContainText('Market: 3 coins off everything, but never less than 1 coin.');
  await expect(terms).toContainText('Lucky wheel: 3 coins off everything on this visit.');
  await expect(terms).toContainText('Loyalty Card: up to 4 coins off the next item.');
  await fits(page, ['leave-shop', 'price-terms']);
  await page.screenshot({ path: info.outputPath('phone-market.png'), fullPage: true });
  await expect(tv.getByTestId('tv-shop')).toHaveAttribute('data-shop', 'market');
  await expect(tv.getByTestId('tv-terms')).toContainText('3 coins off, this visit');
  await fitsTv(tv, 'tv-shop');
  await tv.screenshot({ path: info.outputPath('tv-market.png') });
  const before = await page.getByTestId('shop-choice').innerText();
  await crash(game);
  await expect.poll(() => page.getByTestId('shop-choice').innerText(), LONG).toBe(before);
  // Whether there is a Loyalty Card is only the team's business.
  for (const frames of heard) expect(frames.join('')).not.toContain('"coupon"');
  await expect(game.phone(mate).getByTestId('shop-choice')).toBeHidden();
  await page.locator('[data-testid^="buy-"]:enabled').first().click();
  await expect(page.getByTestId('shop-choice')).toBeHidden();
  await moment(tv, 'buy');
  await game.finishTurn(name);
  await expect(tv.locator('[data-testid^="prices-"]')).toHaveCount(1);
});

for (const size of [{ width: 1280, height: 720 }, { width: 1920, height: 1080 }])
  test(`ten long names: wheel, Events, market and everything running fit on a ${size.height}p TV`, async ({ game }, info) => {
    test.setTimeout(240_000);
    const reopen = async (scenario: string) => {
      for (const p of game.phones) await p.ctx.close();
      game.phones = [];
      await game.tv?.close();
      const next = await open(game, scenario, LONG_NAMES);
      await next.setViewportSize(size);
      return next;
    };
    let tv = await reopen('event-push');
    await roll(game);
    await moment(tv, 'region');
    await expect(tv.getByTestId('moment-detail')).toContainText('Only two fit here, so Market day is over.');
    await fitsTv(tv, 'moment');
    await scoresFit(tv);
    await tv.screenshot({ path: info.outputPath('tv-ten-event.png') });
    tv = await reopen('event-all');
    await expect(tv.getByTestId('running-events').locator('li')).toHaveCount(4);
    await scoresFit(tv);
    await tv.screenshot({ path: info.outputPath('tv-ten-running.png') });
    const name = await game.active();
    await expect(game.phone(name).getByTestId('running-toll')).toContainText('Rivals pay');
    await game.phone(name).getByTestId('running-events').scrollIntoViewIfNeeded();
    await fits(game.phone(name), ['running-events']);
    await game.phone(name).screenshot({ path: info.outputPath('phone-ten-running.png'), fullPage: true });
    tv = await reopen('market-prices');
    await roll(game);
    await expect(tv.getByTestId('tv-shop')).toBeVisible(LONG);
    await fitsTv(tv, 'tv-shop');
    await scoresFit(tv);
    await tv.screenshot({ path: info.outputPath('tv-ten-market.png') });
    tv = await reopen('lucky-last');
    await roll(game);
    await moment(tv, 'fortune');
    await fitsTv(tv, 'moment');
    await tv.screenshot({ path: info.outputPath('tv-ten-wheel.png') });
  });
