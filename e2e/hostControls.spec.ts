import { expect, test } from '@playwright/test';
import { joinPhones, openHost, playBoardRound, resetRoom, startMatch } from './helpers';

/** Review H1, H2 and H4: the host's top bar works over every phase card, Remove asks first, countdowns freeze. */
test('the host can pause and manage players during minigames, Remove asks first, and paused countdowns freeze', async ({
  browser,
  request,
}) => {
  // A long Tap Frenzy countdown leaves time to pause inside it; every timer is off so nothing moves on its own.
  await resetRoom(request, {
    roomCode: 'HCTL',
    seed: 5,
    settings: { autoEndTurnSec: null, rollTimerSec: null },
    rules: { tapFrenzyCountdownMs: 8_000, tapFrenzyDurationMs: 1_500 },
  });
  const { host } = await openHost(browser);
  const phones = await joinPhones(browser, 'HCTL', ['Ana', 'Ben', 'Cai', 'Dan']);
  const dan = phones.pop()!;

  // H2 in the lobby: Remove asks first; Cancel keeps the player, "Yes, remove" removes them.
  await host.getByTestId('lobby-remove-Dan').click();
  await expect(host.getByTestId('confirm-remove-Dan')).toContainText('Remove Dan?');
  await host.getByTestId('confirm-remove-no-Dan').click();
  await expect(host.getByTestId('roster-Dan')).toBeVisible();
  await host.getByTestId('lobby-remove-Dan').click();
  await host.getByTestId('confirm-remove-yes-Dan').click();
  await expect(host.getByTestId('roster-Dan')).toHaveCount(0);
  await expect(dan.page.getByTestId('ended')).toContainText('Removed');

  await startMatch(host, phones);
  await playBoardRound(host, phones);

  // H1: the minigame instructions card is up, and Pause and Players are still clickable above it.
  await expect(host.getByTestId('start-minigame')).toBeVisible();
  await host.getByTestId('pause-toggle').click();
  await expect(host.getByTestId('pause-toggle')).toHaveText('Resume');
  await expect(phones[0].page.getByTestId('paused')).toHaveText('Paused by the host');
  await host.getByTestId('pause-toggle').click();
  await expect(phones[0].page.getByTestId('paused')).toHaveCount(0);

  // H2 mid-match: the Players menu opens over the card, and Remove asks before doing anything.
  await host.getByTestId('manage-players-toggle').click();
  await host.getByTestId('remove-player-Cai').click();
  await expect(host.getByTestId('confirm-remove-Cai')).toContainText('Remove Cai?');
  await host.getByTestId('confirm-remove-no-Cai').click();
  await expect(host.getByTestId('manage-player-Cai')).toBeVisible();
  await host.getByTestId('manage-players-toggle').click();

  // Round 1's Number Guess: nobody answers.
  for (const p of phones) await p.page.getByTestId('ready').click();
  await host.getByTestId('start-minigame').click();
  await host.getByTestId('pause-toggle').click(); // also clickable during submissions
  await host.getByTestId('pause-toggle').click();
  await host.getByTestId('close-submissions').click();
  await expect(host.getByTestId('continue')).toBeVisible();
  await host.getByTestId('pause-toggle').click(); // and over the results
  await host.getByTestId('pause-toggle').click();
  await expect(host.getByTestId('pause-toggle')).toHaveText('Pause');
  await host.getByTestId('continue').click();

  // Round 2's Tap Frenzy: pause during its countdown.
  await playBoardRound(host, phones);
  await expect(host.getByTestId('phase-panel')).toHaveAttribute('data-minigame', 'tap-frenzy');
  for (const p of phones) await p.page.getByTestId('ready').click();
  await host.getByTestId('start-minigame').click();
  const tvCount = host.getByTestId('tap-countdown');
  const phoneCount = phones[0].page.getByTestId('tap-countdown');
  await expect(tvCount).toBeVisible();
  await host.getByTestId('pause-toggle').click();
  await expect(phones[0].page.getByTestId('paused')).toBeVisible();
  // H4: while paused, the countdown stays where it was, on the TV and on the phones.
  const tvFrozen = await tvCount.textContent();
  const phoneFrozen = await phoneCount.textContent();
  await host.waitForTimeout(2_500);
  await expect(tvCount).toHaveText(tvFrozen!);
  await expect(phoneCount).toHaveText(phoneFrozen!);
  expect(Number(tvFrozen)).toBeGreaterThan(2);
  // Resuming carries on from the same value, then the live window opens and the round finishes.
  await host.getByTestId('pause-toggle').click();
  await expect(tvCount).toHaveText(String(Number(tvFrozen) - 1), { timeout: 3_000 });
  for (const p of phones) await expect(p.page.getByTestId('tap-target')).toBeVisible({ timeout: 15_000 });
  await expect(host.getByTestId('tap-results')).toBeVisible({ timeout: 15_000 });
});
