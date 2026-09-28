import { expect, test } from '@playwright/test';
import { joinPhones, openHost, resetRoom, startMatch } from './helpers';

test('phone Board and Items tabs work, and the active player looking around moves the TV camera', async ({ browser, request }) => {
  await resetRoom(request, { roomCode: 'CAMR' });
  const { host } = await openHost(browser);
  const phones = await joinPhones(browser, 'CAMR', ['Ana', 'Ben', 'Cai']);
  // The roll-off decides the order; startMatch reorders `phones` to match, so `ana` is whoever goes first
  // and `ben` whoever goes second (the names below are placeholders for those roles).
  await startMatch(host, phones);
  const [ana, ben] = phones;
  await expect(host.getByTestId('active-player')).toHaveText(`${ana.name} to roll`);

  // The bottom tab bar appears once the match starts, on Play by default (today's phone screen unchanged).
  await expect(ana.page.getByTestId('phone-tabs')).toBeVisible();
  await expect(ana.page.getByTestId('phase')).toBeVisible();
  await expect(ana.page.getByTestId('roll')).toBeVisible();

  // --- Items tab: placeholder shell, empty for now. ---
  await ana.page.getByTestId('tab-items').click();
  await expect(ana.page.getByTestId('items-tab')).toBeVisible();
  await expect(ana.page.getByTestId('item-slot-0')).toBeVisible();
  await expect(ana.page.getByTestId('item-slot-1')).toBeVisible();
  await expect(ana.page.getByTestId('item-slot-2')).toBeVisible();
  await expect(ana.page.getByText('No items yet — find them on the board soon!')).toBeVisible();

  // --- Board tab: reuses the same island board, with pan/zoom controls and a legend. ---
  await ana.page.getByTestId('tab-board').click();
  await expect(ana.page.getByTestId('board-tab')).toBeVisible();
  await expect(ana.page.getByTestId('board-legend')).toContainText('coin space');
  await expect(ana.page.getByTestId('board-legend')).toContainText('your pawn');

  // Non-active players don't get the "look around" toggle at all.
  await ben.page.getByTestId('tab-board').click();
  await expect(ben.page.getByTestId('look-around-toggle')).toHaveCount(0);

  // Zoom in on Ana's phone so the camera she sends is visibly narrower than the full board.
  const initialWidth = Number(await host.getByTestId('board').getAttribute('data-camera-w'));
  expect(initialWidth).toBe(1600);
  await ana.page.getByTestId('board-zoom-in').click();
  await ana.page.getByTestId('board-zoom-in').click();
  await ana.page.getByTestId('board-zoom-in').click();

  // Ana starts "looking around": the TV should show her name and follow her zoomed-in camera.
  await expect(ana.page.getByTestId('look-around-toggle')).toBeVisible();
  await ana.page.getByTestId('look-around-toggle').click();
  await expect(host.getByTestId('camera-looking')).toHaveText(`${ana.name} is looking around 👀`);
  await expect(host.getByTestId('board')).toHaveAttribute('data-camera-w', /^(?!1600$)\d+$/);
  const zoomedWidth = Number(await host.getByTestId('board').getAttribute('data-camera-w'));
  expect(zoomedWidth).toBeLessThan(initialWidth);

  // Stopping (toggling off) eases the TV straight back to the full-board overview.
  await ana.page.getByTestId('look-around-toggle').click();
  await expect(host.getByTestId('camera-looking')).toHaveCount(0);
  await expect(host.getByTestId('board')).toHaveAttribute('data-camera-w', '1600');

  // Switching back to Play doesn't lose the roll button (existing test ids keep working).
  await ana.page.getByTestId('tab-play').click();
  await expect(ana.page.getByTestId('roll')).toBeVisible();
});
