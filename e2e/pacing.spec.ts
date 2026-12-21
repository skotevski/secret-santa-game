import { expect, test } from '@playwright/test';
import { joinPhones, openHost, resetRoom, startMatch } from './helpers';

test('auto end turn ends a turn on its own, with no tap', async ({ browser, request }) => {
  // Roll-off first (distinct, descending so it reproduces joining order: Ana, Ben, Cai), then every
  // other draw is 1 (the fallback repeats the array's own last value, unchanged from before).
  await resetRoom(request, { roomCode: 'PACE', script: [3, 2, 1, 1], settings: { autoEndTurnSec: 5 } });
  const { host } = await openHost(browser);
  const phones = await joinPhones(browser, 'PACE', ['Ana', 'Ben', 'Cai']);
  const [ana, ben] = phones;
  await startMatch(host, phones);

  await expect(host.getByTestId('active-player')).toHaveText('Ana to roll');
  await ana.page.getByTestId('roll').click();
  await expect(host.getByTestId('active-player')).toHaveText('Ana to end turn');

  // The phone's own End turn button counts down…
  await expect(ana.page.getByTestId('end-turn')).toHaveText(/End turn \(\d\)/);
  // …and the shared screen shows the same countdown next to the heading.
  await expect(host.getByTestId('countdown')).toBeVisible();

  // Nobody taps End turn: the server ends it on its own once the 5s setting elapses.
  await expect(host.getByTestId('active-player')).toHaveText('Ben to roll', { timeout: 8_000 });
  await expect(ana.page.getByTestId('end-turn')).toBeHidden();
  await expect(host.getByTestId('log')).toContainText("Ana's turn ended automatically");
});
