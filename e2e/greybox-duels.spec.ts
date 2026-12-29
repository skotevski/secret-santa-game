import type { Page } from '@playwright/test';
import { expect } from '@playwright/test';
import type { SpaceId } from '../src/shared/board';
import { ITEM } from '../src/shared/items';
import { crash, fits, listen, openScenario as open, split, test, type Greybox } from './greybox.helpers';

/** Duels and Solo challenges on real pages, each opened in a prepared test situation. */

const SIX = ['Ana', 'Ben', 'Cy', 'Dot', 'Eve', 'Fay'];
const LONG = { timeout: 20_000 };

/** The first player rolls onto the Duel or Solo space that is one step away. */
async function land(game: Greybox, { road, walk }: { road?: SpaceId; walk?: boolean } = {}): Promise<{ name: string; page: Page }> {
  const name = await game.active();
  const page = game.phone(name);
  await page.getByTestId('roll').click();
  // Someone with an item to use on the way is asked before setting off.
  if (walk) await page.getByTestId('walk').click(LONG);
  if (road) {
    await expect(page.getByTestId('route-choice')).toBeVisible(LONG);
    await (await game.road(page, road)).click();
  }
  return { name, page };
}
/** The phone that is asked this now. */
async function asked(game: Greybox, kind: string): Promise<{ name: string; page: Page }> {
  let found: { name: string; page: Page } | undefined;
  await expect.poll(async () => {
    for (const p of game.phones) if (await p.page.getByTestId(`${kind}-choice`).isVisible()) found = p;
    return !!found;
  }, LONG).toBe(true);
  return found!;
}
/** Both of these fit on the TV without touching the line at the bottom. */
async function fitsTv(tv: Page, id: string): Promise<void> {
  const [card, line] = await Promise.all([id, 'headline'].map(async (x) => (await tv.getByTestId(x).boundingBox())!));
  expect(card.y).toBeGreaterThanOrEqual(0);
  expect(card.y + card.height <= line.y || card.y >= line.y + line.height || card.x + card.width <= line.x || card.x >= line.x + line.width).toBe(true);
  expect(await tv.evaluate(() => document.documentElement.scrollHeight - window.innerHeight)).toBeLessThanOrEqual(0);
}
const moment = async (tv: Page, event: string) => expect(tv.getByTestId('moment')).toHaveAttribute('data-event', event, LONG);

test('a Duel for coins: rivals, a raise that is agreed, a crash in between, and the result', async ({ game }, info) => {
  test.setTimeout(150_000);
  const tv = await open(game, 'duel', SIX);
  const { name, page } = await land(game);
  await moment(tv, 'duel');
  await tv.screenshot({ path: info.outputPath('tv-duel.png') });
  // The room sees who would play before anyone is asked, and nothing about the stakes.
  await expect(tv.getByTestId('rivals').locator('.gb-fighter')).toHaveCount(2);
  await expect(page.getByTestId('rival-choice')).toBeHidden();
  await expect(page.getByTestId('rival-choice')).toBeVisible(LONG);
  await expect(tv.getByTestId('tv-encounter')).toHaveAttribute('data-kind', 'rival');
  await expect(tv.getByTestId('tv-encounter')).not.toContainText(/Play for|What is the Duel for/);
  await expect(page.getByTestId('rival-choice').getByRole('button')).toHaveCount(3);
  await tv.screenshot({ path: info.outputPath('tv-rivals.png') });
  await fitsTv(tv, 'tv-encounter');
  await page.screenshot({ path: info.outputPath('phone-rivals.png'), fullPage: true });
  await fits(page, ['spin-rival']);
  const { mate, rivals } = await split(game, name);
  for (const other of [mate, ...rivals]) await expect(game.phone(other).getByTestId('rival-choice')).toHaveCount(0);
  await page.getByTestId('spin-rival').click();
  await moment(tv, 'rival');
  await tv.screenshot({ path: info.outputPath('tv-spin.png') });

  await expect(page.getByTestId('raise-choice')).toBeVisible(LONG);
  await tv.screenshot({ path: info.outputPath('tv-raise.png') });
  await fitsTv(tv, 'tv-encounter');
  await expect(tv.getByTestId('versus')).toContainText(name);
  await page.getByTestId('raise-most').click();
  await expect(page.getByTestId('raise-to')).toHaveText('15');
  await expect(page.getByTestId('raise-more')).toBeDisabled();
  await page.getByTestId('raise-less').click();
  await page.screenshot({ path: info.outputPath('phone-raise.png'), fullPage: true });
  await fits(page, ['raise-less', 'ask-raise', 'no-raise']);
  await page.getByTestId('ask-raise').click();
  const reply = await asked(game, 'reply');
  expect(rivals).toContain(reply.name);
  await expect(reply.page.getByTestId('accept-raise')).toContainText('Win and you’d have 34. Lose and you’d have 6.');
  await tv.screenshot({ path: info.outputPath('tv-reply.png') });
  await reply.page.screenshot({ path: info.outputPath('phone-reply.png'), fullPage: true });
  await fits(reply.page, ['accept-raise', 'refuse-raise']);

  const question = await reply.page.getByTestId('reply-choice').innerText();
  await crash(game);
  await expect(reply.page.getByTestId('reply-choice')).toBeVisible(LONG);
  expect(await reply.page.getByTestId('reply-choice').innerText()).toBe(question);
  await reply.page.getByTestId('accept-raise').click();
  // The third team can bet now, so the panel for that says who plays and for what (Stage 5C).
  await expect(tv.getByTestId('tv-betting')).toBeVisible(LONG);
  await expect(tv.getByTestId('versus')).toContainText(name);
  await expect(tv.getByTestId('playing-for')).toHaveText('14 coins');
  await tv.screenshot({ path: info.outputPath('tv-ready.png') });
  await moment(tv, 'outcome');
  await expect(tv.getByTestId('moment')).toContainText('Simulated result');
  await tv.screenshot({ path: info.outputPath('tv-outcome.png') });
  await expect(page.getByTestId('end-turn')).toBeVisible(LONG);
  await expect(tv.getByTestId('tv')).toContainText('34');
  await game.finishTurn(name);

  // The second Duel is two against two.
  await land(game);
  const second = await asked(game, 'rival');
  await expect(tv.getByTestId('tv-encounter')).toContainText('Two against two');
  await tv.screenshot({ path: info.outputPath('tv-pairs.png') });
  await second.page.getByTestId('spin-rival').click();
  const raise = await asked(game, 'raise');
  await expect(raise.page.getByTestId('against')).toContainText(/ and .* against .* and /);
  await game.finishTurn(second.name);
});

test('losing off your turn: a private bet on credit with a Safety Net, and no say in the other team’s move', async ({ game }, info) => {
  test.setTimeout(120_000);
  const tv = await open(game, 'duel-credit');
  const { name } = await land(game);
  const { page, name: rival } = await asked(game, 'credit');
  const { rivals, mate } = await split(game, name);
  expect(rivals).toContain(rival);
  await expect(tv.getByTestId('tv')).toContainText('−2');
  await expect(tv.locator('.gb-now')).toContainText(/(.+), on (?!\1).+’s turn/);
  await tv.screenshot({ path: info.outputPath('tv-credit.png') });
  await page.screenshot({ path: info.outputPath('phone-credit.png'), fullPage: true });
  // The phone says which pawn's net it is, and what the chosen bet would get back.
  const net = page.locator('.gb-net');
  await expect(net).toContainText(/Use pawn [AB]’s Safety Net if this loses/);
  await expect(net).toContainText('You get 2 coins back');
  await page.getByTestId('use-net').check();
  await expect(page.getByTestId('credit-1')).toContainText('or down to −5');
  await page.getByTestId('stake-1').click();
  await expect(net).toContainText('nothing back for a bet of 1 coin');
  await expect(page.getByTestId('use-net')).toBeDisabled();
  await expect(page.getByTestId('use-net')).not.toBeChecked();
  await expect(page.getByTestId('credit-1')).toContainText('or down to −3');
  await page.screenshot({ path: info.outputPath('phone-one-coin.png'), fullPage: true });
  await page.getByTestId('stake-4').click();
  await expect(page.getByTestId('use-net')).toBeChecked();
  await expect(page.getByTestId('credit-1')).toContainText('or down to −4');
  await expect(page.getByTestId('roll')).toHaveCount(0);
  await expect(page.getByTestId('end-turn')).toHaveCount(0);
  await expect(tv.getByTestId('tv')).not.toContainText('Safety Net');
  for (const other of [name, mate]) await expect(game.phone(other).locator('body')).not.toContainText('Safety Net');
  await game.finishTurn(name);
});

test('an item won with full bags: throw one out, and nobody else learns what it was', async ({ game }, info) => {
  test.setTimeout(120_000);
  const tv = await open(game, 'duel-items', SIX);
  const { name, page } = await land(game, { walk: true });
  const { rivals } = await split(game, name);
  await page.getByTestId('spin-rival').click(LONG);
  await page.getByTestId('stake-item').click({ timeout: 30_000, trial: true });
  await expect(tv.getByTestId('tv-encounter')).toHaveAttribute('data-kind', 'stake');
  await tv.screenshot({ path: info.outputPath('tv-stakes.png') });
  await page.screenshot({ path: info.outputPath('phone-stakes.png'), fullPage: true });
  await fits(page, ['stake-coins', 'stake-item']);
  const heard = [tv, ...rivals.map((n) => game.phone(n))].map(listen);
  await tv.reload();
  await page.getByTestId('stake-item').click();
  await expect(page.getByTestId('room-choice')).toBeVisible(LONG);
  await expect(tv.getByTestId('tv-encounter')).toHaveAttribute('data-kind', 'room');
  await tv.screenshot({ path: info.outputPath('tv-room.png') });
  await page.screenshot({ path: info.outputPath('phone-room.png'), fullPage: true });
  await fits(page, ['leave-prize', `throw-${ITEM.shield}`]);
  const won = (await page.getByTestId('room-choice').locator('.big').innerText()).replace('You won ', '');
  await expect(tv.getByTestId('tv')).not.toContainText(won);
  expect(heard[0].join('\n')).not.toMatch(/"bags"|"encounter"|"streams"/);
  await page.getByTestId(`throw-${ITEM.shield}`).click();
  await expect(page.getByTestId('room-choice')).toBeHidden();
  await game.finishTurn(name);
});

test('a star at stake, saved by an Insurance Policy', async ({ game }, info) => {
  test.setTimeout(120_000);
  const tv = await open(game, 'duel-stars');
  const { name, page } = await land(game);
  await page.getByTestId('stake-star').click(LONG);
  const defender = await asked(game, 'defend');
  await tv.screenshot({ path: info.outputPath('tv-insurance.png') });
  await defender.page.screenshot({ path: info.outputPath('phone-insurance.png'), fullPage: true });
  await defender.page.getByTestId('defend-choice').getByRole('button').first().click();
  await game.finishTurn(name);
});

test('other prizes: a lever from afar, then swapping places', async ({ game }, info) => {
  test.setTimeout(150_000);
  const tv = await open(game, 'duel-specials');
  const { name, page } = await land(game);
  await expect(page.getByTestId('remote-choice')).toBeVisible(LONG);
  await page.screenshot({ path: info.outputPath('phone-levers.png'), fullPage: true });
  await fits(page, ['remote-bridge', 'leave-levers']);
  await page.getByTestId('remote-bridge').click();
  await expect(page.getByTestId('pull-prize')).toBeVisible();
  await page.screenshot({ path: info.outputPath('phone-lever-preview.png'), fullPage: true });
  await fits(page, ['pull-prize', 'remote-back']);
  await page.getByTestId('pull-prize').click();
  await expect(tv.getByTestId('board')).toHaveAttribute('data-bridge', 'reversed', LONG);
  await game.finishTurn(name);
  await land(game);
  const swap = await asked(game, 'places');
  await tv.screenshot({ path: info.outputPath('tv-places.png') });
  await swap.page.screenshot({ path: info.outputPath('phone-places.png'), fullPage: true });
  await fits(swap.page, ['swap-places', 'keep-places']);
  await swap.page.getByTestId('swap-places').click();
  await game.finishTurn(swap.name);
});

test('Solo challenges: the hard version for coins, then two items with full bags, with a missing player', async ({ game }, info) => {
  test.setTimeout(150_000);
  const tv = await open(game, 'solo');
  const { name, page } = await land(game, { road: 'p50' });
  await expect(page.getByTestId('solo-choice')).toBeVisible(LONG);
  await expect(tv.getByTestId('tv-encounter')).toContainText('Losing the hard version costs 5 coins.');
  await tv.screenshot({ path: info.outputPath('tv-solo.png') });
  await fitsTv(tv, 'tv-encounter');
  await page.screenshot({ path: info.outputPath('phone-solo.png'), fullPage: true });
  await fits(page, ['solo-standard', 'solo-hard']);
  await page.getByTestId('solo-hard').click();
  await moment(tv, 'outcome');
  await tv.screenshot({ path: info.outputPath('tv-solo-outcome.png') });
  await expect(page.getByTestId('end-turn')).toBeVisible(LONG);
  await expect(tv.getByTestId('tv')).toContainText('40');
  await game.finishTurn(name);

  const second = await land(game, { road: 'p50', walk: true });
  await expect(second.page.getByTestId('solo-choice')).toBeVisible(LONG);
  const { mate, rivals } = await split(game, second.name);
  await second.page.close();
  // The host can only let a teammate answer. It can't choose for them.
  await tv.getByTestId('let-teammate').click(LONG);
  await expect(game.phone(rivals[0]).getByTestId('solo-choice')).toHaveCount(0);
  await game.phone(mate).getByTestId('solo-hard').click(LONG);
  // The teammate answered, but whoever landed is the one who plays. Time to bet stands still for them (Q330 A, Stage 5C).
  await tv.getByTestId('play-without').click(LONG);
  await expect(tv.getByTestId('tv-encounter')).toHaveAttribute('data-kind', 'room', LONG);
});
