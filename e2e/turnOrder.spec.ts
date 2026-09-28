import { expect, test } from '@playwright/test';
import { joinPhones, openHost, resetRoom } from './helpers';

test('turn-order roll-off: rolls appear live, the reveal explains the order, and the host can start early', async ({
  browser,
  request,
}) => {
  // autoAssign pairs Ana+Ben (red) and Cai+Dee (blue). Rolls: Ben (6) beats Ana (2) within red;
  // Dee (5) beats Cai (1) within blue; red's best (6) beats blue's best (5). Final order: Ben, Ana,
  // Dee, Cai - deliberately not joining order, so this also proves the board doesn't fall back to it.
  await resetRoom(request, { roomCode: 'TORD', script: [2, 6, 1, 5] });
  const { host } = await openHost(browser);
  const [ana, ben, cai, dee] = await joinPhones(browser, 'TORD', ['Ana', 'Ben', 'Cai', 'Dee']);

  await host.getByTestId('auto-assign').click();
  await host.getByTestId('start-match').click();
  await expect(host.getByTestId('board')).toBeVisible();

  // The shared screen shows the roll-off in progress; nobody has rolled yet.
  await expect(host.getByTestId('phase-panel')).toContainText('Rolling for turn order');
  await expect(host.getByTestId('order-roll-count')).toHaveText('0 of 4 rolled');
  await expect(host.getByTestId(`order-roll-${ana.name}`)).toHaveText(`${ana.name}: …`);

  // Each phone gets its own "Roll for turn order" prompt.
  await expect(ana.page.getByTestId('roll-order')).toBeVisible();
  await expect(ana.page.getByText('Roll for turn order!')).toBeVisible();

  await ana.page.getByTestId('roll-order').click();
  await expect(ana.page.getByTestId('roll-order')).toBeHidden();
  await expect(ana.page.getByTestId('turn-order-my-roll')).toHaveText('You rolled 2!');
  await expect(host.getByTestId(`order-roll-${ana.name}`)).toContainText('2');
  await expect(host.getByTestId('order-roll-count')).toHaveText('1 of 4 rolled');

  await ben.page.getByTestId('roll-order').click();
  await cai.page.getByTestId('roll-order').click();
  await expect(host.getByTestId('order-roll-count')).toHaveText('3 of 4 rolled');
  // A player who hasn't rolled yet still waits, and can't act twice either.
  await expect(dee.page.getByTestId('roll-order')).toBeVisible();

  await dee.page.getByTestId('roll-order').click();

  // Once everyone's rolled, the shared screen reveals the final order (not joining order) with each
  // player's own roll, and phones learn their place in it.
  await expect(host.getByTestId('phase-panel')).toContainText('Turn order');
  const order = host.getByTestId('turn-order-list').locator('li');
  await expect(order).toHaveCount(4);
  await expect(order.nth(0)).toContainText('Ben');
  await expect(order.nth(0)).toContainText('rolled 6');
  await expect(order.nth(1)).toContainText('Ana');
  await expect(order.nth(2)).toContainText('Dee');
  await expect(order.nth(3)).toContainText('Cai');
  await expect(ben.page.getByTestId('turn-order-place')).toHaveText('You go 1st.');
  await expect(ana.page.getByTestId('turn-order-place')).toHaveText('You go 2nd.');
  await expect(dee.page.getByTestId('turn-order-place')).toHaveText('You go 3rd.');
  await expect(cai.page.getByTestId('turn-order-place')).toHaveText('You go 4th.');

  // The host skips the reveal's hold instead of waiting it out.
  await host.getByTestId('start-round').click();
  await expect(host.getByTestId('active-player')).toHaveText('Ben to roll');
  await expect(ben.page.getByTestId('roll')).toBeVisible();
});
