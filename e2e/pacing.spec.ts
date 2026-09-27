import { expect, test } from '@playwright/test';
import { joinPhones, openHost, resetRoom, startMatch } from './helpers';

test('auto end turn ends a turn on its own, with no tap', async ({ browser, request }) => {
  await resetRoom(request, { roomCode: 'PACE', script: [1], settings: { autoEndTurnSec: 5 } });
  const { host } = await openHost(browser);
  const [ana, ben] = await joinPhones(browser, 'PACE', ['Ana', 'Ben', 'Cai']);
  await startMatch(host);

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
