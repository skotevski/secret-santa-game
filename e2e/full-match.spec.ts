import { expect, test } from '@playwright/test';
import { activeToRoll, joinPhones, openHost, playMinigameForRound, resetRoom, startMatch } from './helpers';

/** Join-order teams of two (autoAssign) in turn order, reversed team by team: [a, b, c, d] -> [c, d, a, b]. */
function teamsReversed(order: string[]): string[] {
  const pairs: string[][] = [];
  for (const name of order) {
    const last = pairs[pairs.length - 1];
    // autoAssign pairs join order (Ana+Ben, Cai+Dee, …); `order` keeps teammates next to each other.
    const team = Math.floor(NAMES.indexOf(name) / 2);
    if (last && Math.floor(NAMES.indexOf(last[0]) / 2) === team) last.push(name);
    else pairs.push([name]);
  }
  return pairs.reverse().flat();
}

const NAMES = ['Ana', 'Ben', 'Cai', 'Dee', 'Eli', 'Fay', 'Gus', 'Hal', 'Ivy', 'Jo'];

test('ten isolated phones in five teams finish a three-round match', async ({ browser, request }) => {
  // Ten phones over three rounds (now including a real-time minigame's own countdown/live wait) is already
  // a lot of real wall-clock traffic; give this one test more room than the suite's default.
  test.setTimeout(240_000);
  // Rounds alternate Number Guess and Tap Frenzy. Tap Frenzy gets a much shorter countdown/window than the
  // real default so the extra real-time wait doesn't dominate this already-long test; the helper tolerates
  // phones not finishing all their taps before the window closes. Auto end turn is off: with ten phones taking
  // turns one at a time, a slow run could otherwise have the timer end a turn out from under a Playwright step.
  await resetRoom(request, {
    roomCode: 'FULL',
    seed: 7,
    settings: { autoEndTurnSec: null },
    rules: { tapFrenzyCountdownMs: 200, tapFrenzyDurationMs: 1200 },
  });
  const { host } = await openHost(browser);
  await expect(host.getByTestId('join-url')).toHaveText(`http://127.0.0.1:${process.env.E2E_PORT ?? 4173}/join/FULL`);

  const phones = await joinPhones(browser, 'FULL', NAMES);
  await startMatch(host, phones);
  await expect(host.locator('[data-testid^="team-"]')).toHaveCount(5);

  let starDecisions = 0;
  for (let round = 1; round <= 3; round++) {
    await expect(host.getByTestId('round')).toContainText(`Round ${round} of 3`);
    // Odd rounds play the roll-off order, even rounds reverse it by team.
    const expected = round % 2 === 1 ? phones.map((p) => p.name) : teamsReversed(phones.map((p) => p.name));
    for (let i = 0; i < phones.length; i++) {
      // Exactly the active phone has a Roll button; everyone else waits.
      const name = await activeToRoll(host);
      expect(name).toBe(expected[i]);
      const phone = phones.find((p) => p.name === name)!;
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
    // Every round ends with a minigame; play whichever one this round has.
    await playMinigameForRound(host, phones, phones.map((_, i) => (i % 10) + 1));
    await host.getByTestId('continue').click();
  }

  await expect(host.getByTestId('standings')).toBeVisible();
  await expect(host.locator('[data-testid^="standing-"]')).toHaveCount(5);
  for (const p of phones) await expect(p.page.getByTestId('standings')).toBeVisible();
  test.info().annotations.push({ type: 'star decisions', description: String(starDecisions) });
});
