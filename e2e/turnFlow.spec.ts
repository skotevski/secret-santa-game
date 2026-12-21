import { expect, test } from '@playwright/test';
import { joinPhones, openHost, resetRoom, startMatch } from './helpers';

/** Review M3, P2, P3 and M4: the phone's turn cue, the default roll timer, and waiting for the TV's animation. */
test('your turn is unmissable, and End turn waits for the TV to finish showing the move', async ({ browser, request }) => {
  // Real animation timings (the helper turns them off by default). Roll-off 3, 2, 1 keeps joining order,
  // then Ana rolls 3: a coin space, so the TV shows dice + 3 hops + a coin shower (3.56 s).
  await resetRoom(request, {
    roomCode: 'FLOW',
    script: [3, 2, 1, 3],
    settings: { autoEndTurnSec: 5 },
    rules: { diceAnimMs: 1_100, hopAnimMs: 320, landingAnimMs: 1_500, starMoveAnimMs: 1_400 },
  });
  const { host } = await openHost(browser);
  const phones = await joinPhones(browser, 'FLOW', ['Ana', 'Ben', 'Cai']);
  const ana = phones[0];
  await startMatch(host, phones);

  // M3: a full-screen YOUR TURN flash, and Roll in the lower half of the screen, within thumb reach.
  await expect(ana.page.getByTestId('turn-flash')).toHaveText('YOUR TURN!');
  await expect(phones[1].page.getByTestId('turn-flash')).toHaveCount(0);
  const roll = ana.page.getByTestId('roll');
  const box = (await roll.boundingBox())!;
  expect(box.y).toBeGreaterThan(844 / 2);
  expect(box.y + box.height).toBeLessThan(844 - 64);
  // P2: the roll timer is on by default (30 s).
  await expect(roll).toHaveText(/^Roll \((30|29|28)\)$/);

  // P3/M4: after Roll, the phone says to watch the TV; no result, no End turn, no countdown yet.
  await roll.click();
  const rolledAt = Date.now();
  await expect(ana.page.getByTestId('watch-tv')).toHaveText('Rolling… watch the TV!');
  await expect(ana.page.getByTestId('end-turn')).toHaveCount(0);
  await expect(ana.page.getByText('You rolled')).toHaveCount(0);
  await expect(host.getByTestId('active-player')).toHaveText('Ana to end turn');
  await expect(host.getByTestId('countdown')).toHaveCount(0);
  await expect(phones[1].page.getByText('Watch the TV: Ana is moving…')).toBeVisible();

  // Once the animation budget has passed, End turn appears with its full 5 s countdown, on both screens.
  const endTurn = ana.page.getByTestId('end-turn');
  await expect(endTurn).toBeVisible({ timeout: 6_000 });
  expect(Date.now() - rolledAt).toBeGreaterThan(3_000);
  await expect(endTurn).toHaveText(/^End turn \((5|4)\)$/);
  await expect(ana.page.getByText('You rolled 3 and moved to space 3.')).toBeVisible();
  await expect(host.getByTestId('countdown')).toBeVisible();
  await endTurn.click();
  await expect(host.getByTestId('active-player')).toHaveText('Ben to roll');
});
