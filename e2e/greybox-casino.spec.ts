import type { Page } from '@playwright/test';
import { expect } from '@playwright/test';
import { ITEM } from '../src/shared/items';
import { fits, listen, openScenario as open, split, test, type Greybox } from './greybox.helpers';

/** The casino on real pages, each opened in a prepared test situation. */

/** The first player rolls, reaches the fork, and goes in. */
async function goIn(game: Greybox): Promise<{ name: string; page: Page }> {
  const name = await game.active();
  const page = game.phone(name);
  await page.getByTestId('roll').click();
  await expect(page.getByTestId('route-choice')).toBeVisible();
  await (await game.road(page, 'p29')).click();
  return { name, page };
}

/** Stops the server like a flat battery, starts it again and lets the host carry on. */
async function crash(game: Greybox): Promise<void> {
  await game.kill();
  await game.start();
  await expect(game.tv.getByTestId('reconnected')).toHaveText('Every phone is connected.', { timeout: 20_000 });
  await game.tv.getByTestId('resume').click();
}

test('coins: the smallest bet before going in, three bets, a crash in between, and back to the walk', async ({ game }, info) => {
  const tv = await open(game, 'casino');
  const name = await game.active();
  const page = game.phone(name);
  const { mate, rivals } = await split(game, name);
  await page.getByTestId('roll').click();
  await expect(page.getByTestId('casino-terms')).toHaveText('You have to make at least one bet, of 5 coins or more.');
  await expect(tv.getByTestId('tv-casino')).toContainText('They have to make at least one bet, of 5 coins or more.');
  await tv.screenshot({ path: info.outputPath('tv-casino-road.png') });
  // Both roads and the line below stay in view.
  const card = (await tv.getByTestId('tv-casino').boundingBox())!;
  for (const id of ['route-1', 'route-2', 'headline']) {
    const box = (await tv.getByTestId(id).boundingBox())!;
    expect(box.y + box.height <= card.y || box.y >= card.y + card.height, id).toBe(true);
  }
  await page.screenshot({ path: info.outputPath('phone-casino-road.png'), fullPage: true });
  await fits(page, ['way-1', 'way-2']);

  await (await game.road(page, 'p29')).click();
  await expect(page.getByTestId('wager-choice')).toBeVisible();
  await expect(tv.getByTestId('headline')).toHaveText(`${name}: how much to bet?`);
  await expect(tv.getByTestId('tv-casino')).toContainText('bet 1 of up to 3');
  await expect(page.getByTestId('leave-casino')).toBeHidden();
  await expect(page.getByTestId('casino-coins')).toHaveText('60 coins');
  for (const other of [mate, ...rivals]) await expect(game.phone(other).getByTestId('waiting')).toHaveText(`${name} is betting at the casino.`);
  await tv.screenshot({ path: info.outputPath('tv-wager.png') });
  await page.screenshot({ path: info.outputPath('phone-wager.png'), fullPage: true });
  await fits(page, ['bet-5', 'bet-60']);

  // Everything asks twice.
  await page.getByTestId('bet-60').click();
  await expect(page.getByTestId('all-in')).toBeVisible();
  await page.screenshot({ path: info.outputPath('phone-all-in.png'), fullPage: true });
  await page.getByTestId('not-all').click();
  await page.getByTestId('bet-5').click();
  await expect(tv.getByTestId('moment')).toHaveAttribute('data-event', 'wager');
  await expect(tv.getByTestId('moment')).toContainText('Simulated result');
  await tv.screenshot({ path: info.outputPath('tv-wager-result.png') });
  await expect(page.getByTestId('leave-casino')).toBeVisible();

  const coins = await page.getByTestId('casino-coins').innerText();
  expect(coins).not.toBe('60 coins');
  const question = await page.getByTestId('wager-choice').innerText();
  await crash(game);
  await expect(page.getByTestId('casino-coins')).toHaveText(coins);
  expect(await page.getByTestId('wager-choice').innerText()).toBe(question);
  await page.getByTestId('bet-5').click();
  await expect(page.getByTestId('wager-choice')).toContainText('Bet 3 of up to 3');
  await page.getByTestId('bet-5').click();
  await expect(page.getByTestId('wager-choice')).toBeHidden();
  await game.finishTurn(name);
});

test('no coins: the pawn walks past without being asked, and 3 coins are the only bet', async ({ game }) => {
  await open(game, 'casino-low');
  const { page, name } = await goIn(game);
  await expect(page.getByTestId('wager-choice').getByRole('button')).toHaveText([/^All in: 3/]);
  // There is nothing else to do, so it isn't asked twice.
  await page.getByTestId('bet-3').click();
  await expect(page.getByTestId('all-in')).toBeHidden();
  await game.finishTurn(name);
  const next = await game.active();
  const other = game.phone(next);
  await other.getByTestId('roll').click();
  await expect(other.getByTestId('end-turn').or(other.getByTestId('route-choice')).or(other.getByTestId('star-choice')).or(other.getByTestId('lever-choice'))).toBeVisible({ timeout: 15_000 });
  await expect(game.tv.getByTestId('tv')).not.toContainText('Casino road');
});

test('stars: the invitation, three vaults, keep or change, one more, and nobody is told where it is', async ({ game }, info) => {
  const tv = await open(game, 'casino-stars');
  const name = await game.active();
  const { rivals } = await split(game, name);
  const heard = [tv, ...[name, ...rivals].map((n) => game.phone(n))].map(listen);
  await tv.reload();
  for (const n of [name, ...rivals]) await game.phone(n).reload();
  const { page } = await goIn(game);
  await expect(page.getByTestId('invite-choice')).toBeVisible({ timeout: 15_000 });
  await expect(tv.getByTestId('tv-casino')).toHaveAttribute('data-kind', 'invite');
  await tv.screenshot({ path: info.outputPath('tv-invite.png') });
  await page.screenshot({ path: info.outputPath('phone-invite.png'), fullPage: true });
  await fits(page, ['two-vaults', 'three-vaults', 'decline-star']);
  await page.getByTestId('three-vaults').click();
  await expect(page.getByTestId('vault-choice')).toBeVisible();
  await page.screenshot({ path: info.outputPath('phone-vaults.png'), fullPage: true });
  await fits(page, ['vault-1', 'vault-3']);
  // The star is behind the first one, and no page was told.
  const all = heard.flat().join('\n');
  expect(all.length).toBeGreaterThan(1000);
  expect(all).not.toMatch(/"prize"|"streams"|"visit"|"draws"/);
  await page.getByTestId('vault-1').click();
  await expect(page.getByTestId('swap-choice')).toBeVisible();
  await expect(tv.getByTestId('tv-casino').locator('[data-look="empty"]')).toHaveCount(1);
  await tv.screenshot({ path: info.outputPath('tv-swap.png') });
  await page.screenshot({ path: info.outputPath('phone-swap.png'), fullPage: true });
  await fits(page, ['keep-vault', 'change-vault']);
  expect(heard.flat().join('\n')).not.toContain('"prize":true');

  await crash(game);
  await page.getByTestId('keep-vault').click();
  await expect(page.getByTestId('again-choice')).toContainText('Your team has 4 stars');
  await tv.screenshot({ path: info.outputPath('tv-again.png') });
  await page.screenshot({ path: info.outputPath('phone-again.png'), fullPage: true });
  await fits(page, ['stop-stars', 'risk-star']);
  await page.getByTestId('risk-star').click();
  await page.getByTestId('vault-2').click();
  await expect(tv.getByTestId('moment')).toHaveAttribute('data-event', 'starWager');
  await tv.screenshot({ path: info.outputPath('tv-star-result.png') });
  await expect(page.getByTestId('vault-choice')).toBeHidden();
  await game.finishTurn(name);
});

test('stars: the opened vault can have the star in it, which loses at once', async ({ game }, info) => {
  const tv = await open(game, 'casino-reveal');
  const { page, name } = await goIn(game);
  await page.getByTestId('three-vaults').click({ timeout: 15_000 });
  await page.getByTestId('vault-1').click();
  const lost = tv.getByTestId('moment').filter({ hasText: 'Vault 2 had the stars!' });
  await expect(lost).toBeVisible();
  await tv.screenshot({ path: info.outputPath('tv-reveal-loss.png') });
  await expect(page.getByTestId('swap-choice')).toBeHidden();
  await game.finishTurn(name);
});

test('credit: at once or later, the risk before the game, and a balance below zero', async ({ game }, info) => {
  const tv = await open(game, 'casino-credit', ['Ana', 'Ben', 'Cy', 'Dot', 'Eve', 'Fay']);
  const name = await game.active();
  const page = game.phone(name);
  await expect(page.getByTestId('credit-choice')).toBeVisible();
  await expect(tv.getByTestId('tv-casino')).toContainText('The team owes 4 coins');
  await expect(tv.locator('[data-testid^="coins-"]').filter({ hasText: '−4 coins' }).first()).toBeVisible();
  await tv.screenshot({ path: info.outputPath('tv-credit.png') });
  await page.screenshot({ path: info.outputPath('phone-credit.png'), fullPage: true });
  await fits(page, ['stake-5', 'credit-4', 'credit-later']);
  await page.getByTestId('credit-later').click();
  await page.getByTestId('roll').click();
  await expect(page.getByTestId('casino-terms')).toHaveText('One bet on credit, of 1 to 5 coins. Losing it means owing more.');
  await (await game.road(page, 'p29')).click();
  await expect(page.getByTestId('credit-choice')).toBeVisible();
  await expect(page.getByTestId('credit-later')).toBeHidden();
  await page.getByTestId('stake-2').click();
  await expect(page.getByTestId('credit-2')).toContainText('Up to 0, or down to −6');
  await page.getByTestId('credit-2').click();
  await expect(page.getByTestId('credit-choice')).toBeHidden();
  await game.finishTurn(name);
  // The second team owes 9, so it can bet a single coin.
  const second = game.phone(await game.active());
  await expect(second.getByTestId('credit-choice')).toBeVisible();
  await expect(second.getByTestId('stake-2')).toBeHidden();
});

test('Safety Net: decided privately with the bet, and half comes back at once', async ({ game }, info) => {
  const tv = await open(game, 'safety-net');
  const { page, name } = await goIn(game);
  const { mate, rivals } = await split(game, name);
  const rival = game.phone(rivals[0]);
  await expect(page.getByTestId('use-net')).not.toBeChecked();
  await expect(page.getByTestId('bet-15')).toContainText('or down to 25');
  await page.getByTestId('use-net').check();
  await expect(page.getByTestId('bet-15')).toContainText('or down to 32');
  await page.screenshot({ path: info.outputPath('phone-net.png'), fullPage: true });
  await fits(page, ['use-net', 'bet-5', 'bet-40']);
  // Everyone else sees an ordinary bet.
  await expect(tv.getByTestId('tv-casino')).toHaveAttribute('data-kind', 'wager');
  await expect(tv.getByTestId('tv')).not.toContainText('Safety Net');
  await expect(rival.getByTestId('waiting')).toHaveText(`${name} is betting at the casino.`);
  for (const other of [mate, ...rivals]) await expect(game.phone(other).getByTestId('use-net')).toBeHidden();
  // It stays ticked while the player is asked again about betting everything.
  await page.getByTestId('bet-40').click();
  await expect(page.getByTestId('all-in').getByTestId('use-net')).toBeChecked();
  await expect(page.getByTestId('bet-all')).toContainText('or down to 20');
  await page.getByTestId('not-all').click();
  await page.getByTestId('bet-15').click();
  await expect(tv.getByTestId('moment')).toHaveAttribute('data-event', 'refund');
  await tv.screenshot({ path: info.outputPath('tv-refund.png') });
  // 40 − 15 + 7.
  await expect(page.getByTestId('casino-coins')).toHaveText('32 coins');
  await expect(page.getByTestId('use-net')).toBeHidden();
  await page.getByTestId('leave-casino').click();
  await game.finishTurn(name);
  // The next team's net is in the other bag, so it has to be passed over first.
  const second = await goIn(game);
  const helper = (await split(game, second.name)).mate;
  await expect(second.page.getByTestId('net-elsewhere')).toContainText(`ask ${helper} to pass it over`);
  await expect(second.page.getByTestId('use-net')).toBeHidden();
  await game.phone(helper).getByTestId(/^send-/).first().click();
  await expect(second.page.getByTestId('use-net')).toBeVisible();
});

test('betting everything asks twice whenever the player could leave instead', async ({ game }) => {
  await open(game, 'safety-net');
  const { page } = await goIn(game);
  // With these dice both bets lose: 40, back to 20, then 5 left.
  await page.getByTestId('use-net').check();
  await page.getByTestId('bet-40').click();
  await page.getByTestId('bet-all').click();
  await expect(page.getByTestId('casino-coins')).toHaveText('20 coins', { timeout: 15_000 });
  await page.getByTestId('bet-15').click();
  await expect(page.getByTestId('casino-coins')).toHaveText('5 coins', { timeout: 15_000 });
  await expect(page.getByTestId('wager-choice').getByRole('button')).toHaveText([/^All in: 5/, 'Leave with 5 coins']);
  await page.getByTestId('bet-5').click();
  await expect(page.getByTestId('all-in')).toBeVisible();
  await page.getByTestId('not-all').click();
  await page.getByTestId('leave-casino').click();
  await expect(page.getByTestId('wager-choice')).toBeHidden();
});

test('a missing player: the bet waits, the host lets the teammate make this one, and only this one', async ({ game }, info) => {
  const tv = await open(game, 'casino');
  const { page, name } = await goIn(game);
  const { mate } = await split(game, name);
  await expect(page.getByTestId('wager-choice')).toBeVisible();
  await game.phones.find((p) => p.name === name)!.ctx.setOffline(true);
  await page.close();
  const help = tv.getByTestId('let-teammate');
  await expect(help).toBeVisible({ timeout: 20_000 });
  await tv.screenshot({ path: info.outputPath('tv-casino-missing.png') });
  await expect(game.phone(mate).getByTestId('wager-choice')).toBeHidden();
  await help.click();
  await game.phone(mate).getByTestId('bet-5').click();
  await expect(game.phone(mate).getByTestId('wager-choice')).toBeHidden();
  await expect(help).toBeVisible({ timeout: 20_000 });
});

test('a free ticket is played at once, and says it is simulated', async ({ game }, info) => {
  game.reducedMotion = 'no-preference';
  const tv = await open(game, 'free-ticket');
  const ticket = tv.getByTestId('moment').and(tv.locator('[data-event="ticket"]'));
  await expect(ticket).toContainText('free casino ticket wins 5 coins!');
  await expect(ticket).toContainText('Simulated result');
  await tv.screenshot({ path: info.outputPath('tv-ticket.png') });
});
