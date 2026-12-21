import { expect, test } from '@playwright/test';
import { joinPhones, openHost, playBoardRound, resetRoom, startMatch, teamNumbers } from './helpers';

test('a short Tap Frenzy round scores teams by average taps and pays the winner', async ({ browser, request }) => {
  // A short countdown/duration keeps this test fast; the real-time framework itself doesn't care about scale.
  await resetRoom(request, {
    roomCode: 'TAPQ',
    seed: 3,
    rules: { tapFrenzyCountdownMs: 400, tapFrenzyDurationMs: 1500 },
  });
  const { host } = await openHost(browser);
  const names = ['Ann', 'Bo', 'Cy', 'Di']; // autoAssign pairs Ann+Bo (red) and Cy+Di (blue)
  const phones = await joinPhones(browser, 'TAPQ', names);
  // Capture by identity, not array position: `startMatch` reorders `phones` to match the rolled turn
  // order, and Bo and Di never tap in this test either way (see below).
  const ann = phones.find((p) => p.name === 'Ann')!;
  const cy = phones.find((p) => p.name === 'Cy')!;
  await startMatch(host, phones);

  // Play round 1's board turns (Number Guess is round 1; this test only cares about round 2's Tap Frenzy).
  await playBoardRound(host, phones);
  // Round 1's minigame: nobody answers, just move on (this test is about Tap Frenzy, not Number Guess).
  await expect(host.getByTestId('start-minigame')).toBeVisible();
  for (const p of phones) await p.page.getByTestId('ready').click();
  await host.getByTestId('start-minigame').click();
  await host.getByTestId('close-submissions').click();
  await expect(host.getByTestId('continue')).toBeVisible();
  const redBefore = await teamNumbers(host, 'red');
  await host.getByTestId('continue').click();

  // Play round 2's board turns (in the reversed order).
  await playBoardRound(host, phones);

  // Confirm round 2 really is Tap Frenzy before playing it as one.
  await expect(host.getByTestId('start-minigame')).toBeVisible();
  await expect(host.getByTestId('phase-panel')).toHaveAttribute('data-minigame', 'tap-frenzy');
  for (const p of phones) {
    await p.page.getByTestId('ready').click();
    await expect(p.page.getByTestId('waiting-start')).toBeVisible();
  }
  await expect(host.getByTestId('ready-count')).toHaveText(`Ready: ${phones.length} of ${phones.length}`);
  await host.getByTestId('start-minigame').click();

  // The countdown shows on the host (shared screen) too, before the live window opens.
  await expect(host.getByTestId('tap-countdown')).toBeVisible();

  // Wait out the countdown, then tap heavily on Ann's phone only: red should win clearly (avg 5 vs 0.5).
  for (const p of phones) await expect(p.page.getByTestId('tap-target')).toBeVisible({ timeout: 15_000 });
  // The live bar race is on the shared screen as soon as the window opens (checked before tapping: the window is short).
  await expect(host.getByTestId('tap-bars')).toBeVisible();
  for (let i = 0; i < 10; i++) {
    try {
      await ann.page.getByTestId('tap-target').click({ timeout: 1000 });
    } catch {
      break;
    }
  }
  await cy.page.getByTestId('tap-target').click({ timeout: 1000 }).catch(() => {});
  // Averages count only the players who tapped: red (Ann) 10, blue (Cy) 1. Red should win clearly.


  await expect(host.getByTestId('tap-results')).toBeVisible({ timeout: 20_000 });
  await expect(host.getByTestId('tap-row-red')).toHaveClass(/winner/);
  await expect(host.getByTestId('tap-row-blue')).not.toHaveClass(/winner/);
  for (const p of phones) await expect(p.page.getByTestId('minigame-result')).toBeVisible();

  // 1st place pays 6 and 2nd place 4; the results table and the phones say so.
  await expect(host.getByTestId('result-coins-red')).toHaveText('+6');
  await expect(host.getByTestId('result-coins-blue')).toHaveText('+4');
  await expect(ann.page.getByTestId('minigame-result')).toContainText('1st place! Your team won 6 coins!');
  await expect(cy.page.getByTestId('minigame-result')).toContainText('2nd place! Your team won 4 coins!');
  // Red's coins went up by the 1st-place payout; board coin spaces could add more, never less.
  const redAfter = await teamNumbers(host, 'red');
  expect(redAfter.coins - redBefore.coins).toBeGreaterThanOrEqual(6);
});
