import { expect, test } from '@playwright/test';
import { joinPhones, openHost, resetRoom } from './helpers';

test('the team wheel fills teams round-robin, and an odd player count leaves a team of one', async ({ browser, request }) => {
  // Every spin picks the first player still waiting (index 0), then the turn-order roll-off: Ana
  // rolls highest (6) so Team Red (Ana+Cai) goes first, and beats Cai (1) within the team; Ben (3,
  // alone on Team Blue) goes last.
  await resetRoom(request, { roomCode: 'WHEL', script: [0, 0, 0, 6, 3, 1] });
  const { host } = await openHost(browser);
  const [ana, ben, cai] = await joinPhones(browser, 'WHEL', ['Ana', 'Ben', 'Cai']);

  // Three players make two teams.
  await expect(host.getByTestId('lobby-team-red')).toBeVisible();
  await expect(host.getByTestId('lobby-team-blue')).toBeVisible();
  await expect(host.getByTestId('lobby-team-green')).toHaveCount(0);
  await expect(host.getByTestId('start-match')).toBeDisabled();
  await expect(ana.page.getByTestId('lobby-team')).toHaveText('Waiting for the team wheel…');

  const spin = async (result: string) => {
    await host.getByTestId('spin-wheel').click();
    await expect(host.getByTestId('spin-result')).toHaveText(result);
  };
  await spin('Ana joins Team Red!');
  await expect(ana.page.getByTestId('lobby-team')).toHaveText("You're on Team Red!");
  await spin('Ben joins Team Blue!');
  await spin('Cai joins Team Red!');
  await expect(host.getByTestId('lobby-team-red')).toContainText('Ana');
  await expect(host.getByTestId('lobby-team-red')).toContainText('Cai');
  await expect(host.getByTestId('lobby-team-blue')).toContainText('Ben');
  await expect(ana.page.getByTestId('lobby-team')).toHaveText("You're on Team Red with Cai!");
  await expect(ben.page.getByTestId('lobby-team')).toHaveText("You're on Team Blue!");
  await expect(host.getByTestId('spin-wheel')).toBeDisabled();

  await host.getByTestId('start-match').click();
  await expect(host.getByTestId('board')).toBeVisible();
  await expect(host.locator('[data-testid^="team-"]')).toHaveCount(2);

  // Turn-order roll-off: everyone rolls, then the host skips the reveal to start round 1.
  await ana.page.getByTestId('roll-order').click();
  await ben.page.getByTestId('roll-order').click();
  await cai.page.getByTestId('roll-order').click();
  await expect(host.getByTestId('start-round')).toBeVisible();
  await host.getByTestId('start-round').click();

  await expect(host.getByTestId('active-player')).toHaveText('Ana to roll');
  await expect(cai.page.getByText('Team Red with Ana')).toBeVisible();
});
