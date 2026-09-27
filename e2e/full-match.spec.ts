import { expect, test } from '@playwright/test';
import { joinPhones, openHost, playNumberGuess, resetRoom, startMatch } from './helpers';

test('ten isolated phones in five teams finish a three-round match', async ({ browser, request }) => {
  // Auto end turn is off here: with ten phones taking turns one at a time, a slow CI run could
  // otherwise have the timer end a turn out from under an in-flight Playwright step.
  await resetRoom(request, { roomCode: 'FULL', seed: 7, settings: { autoEndTurnSec: null } });
  const { host } = await openHost(browser);
  await expect(host.getByTestId('join-url')).toHaveText(`http://127.0.0.1:${process.env.E2E_PORT ?? 4173}/join/FULL`);

  const names = ['Ana', 'Ben', 'Cai', 'Dee', 'Eli', 'Fay', 'Gus', 'Hal', 'Ivy', 'Jo'];
  const phones = await joinPhones(browser, 'FULL', names);
  await startMatch(host);
  await expect(host.locator('[data-testid^="team-"]')).toHaveCount(5);

  let starDecisions = 0;
  for (let round = 1; round <= 3; round++) {
    await expect(host.getByTestId('round')).toContainText(`Round ${round} of 3`);
    for (const [i, phone] of phones.entries()) {
      // Exactly the active phone has a Roll button; everyone else waits.
      await expect(host.getByTestId('active-player')).toHaveText(`${phone.name} to roll`);
      await expect(phone.page.getByTestId('roll')).toBeVisible();
      for (const other of phones) if (other !== phone) await expect(other.page.getByTestId('roll')).toHaveCount(0);

      await phone.page.getByTestId('roll').click();
      await expect(phone.page.getByTestId('roll')).toBeHidden();
      if (await phone.page.getByTestId('buy-star').isVisible()) {
        starDecisions++;
        await phone.page.getByTestId(i % 2 === 0 ? 'buy-star' : 'pass-star').click();
        await expect(phone.page.getByTestId('buy-star')).toBeHidden();
      }
      // The turn waits for the player to end it.
      await expect(host.getByTestId('active-player')).toHaveText(`${phone.name} to end turn`);
      await phone.page.getByTestId('end-turn').click();
      await expect(phone.page.getByTestId('end-turn')).toBeHidden();
    }
    // Every round ends with a minigame.
    await playNumberGuess(host, phones, phones.map((_, i) => (i % 10) + 1));
    await host.getByTestId('continue').click();
  }

  await expect(host.getByTestId('standings')).toBeVisible();
  await expect(host.locator('[data-testid^="standing-"]')).toHaveCount(5);
  for (const p of phones) await expect(p.page.getByTestId('standings')).toBeVisible();
  test.info().annotations.push({ type: 'star decisions', description: String(starDecisions) });
});
