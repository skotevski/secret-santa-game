import { expect, test } from '@playwright/test';
import { endTurnFor, joinPhones, openHost, resetRoom, rollFor, startMatch, teamNumbers } from './helpers';

const NAMES = ['Ana', 'Ben', 'Cai', 'Dee']; // Ana+Ben are Red, Cai+Dee are Blue

test('refresh and disconnect during roll, purchase and minigame restore the seat without duplicate effects', async ({
  browser,
  request,
}) => {
  // Scripted draws: the turn-order roll-off (descending, so it reproduces joining order: Ana, Ben, Cai,
  // Dee - see `startMatch`'s doc comment), then round 1 rolls, round 1 target, round 2's rolls (blue goes
  // first in round 2: the order reverses by team), then the star's relocation pick.
  // Auto end turn is off: this test deliberately reloads mid-turn several times, which can take
  // longer than the default timer would allow.
  await resetRoom(request, { roomCode: 'RECO', script: [4, 3, 2, 1, 6, 1, 1, 1, 5, 1, 1, 2, 1], settings: { autoEndTurnSec: null } });
  const { host } = await openHost(browser);
  const phones = await joinPhones(browser, 'RECO', NAMES);
  const [ana, ben, cai, dee] = phones;
  await startMatch(host, phones);

  // Refresh while waiting to roll: same seat, still your turn.
  await ana.page.reload();
  await expect(ana.page.getByTestId('me-name')).toHaveText('Ana');
  await expect(ana.page.getByTestId('roll')).toBeVisible();

  // Refresh right after tapping Roll: the roll applies at most once.
  await ana.page.getByTestId('roll').click();
  await ana.page.reload();
  await expect(ana.page.getByTestId('me-name')).toHaveText('Ana');
  if (await ana.page.getByTestId('roll').isVisible()) await ana.page.getByTestId('roll').click();
  // Refresh while waiting to end the turn: End turn is still there.
  await expect(ana.page.getByTestId('end-turn')).toBeVisible();
  await ana.page.reload();
  await endTurnFor(host, ana);
  await expect(host.getByTestId('active-player')).toHaveText('Ben to roll');
  await expect(host.getByTestId('space-6')).toContainText('Ana');
  // Ana landed on the coin space at 6: startingCoins (6) + coinSpaceReward (3).
  expect(await teamNumbers(host, 'red')).toEqual({ coins: 9, stars: 0 });

  // While disconnected, actions are disabled and nothing is queued.
  await ben.page.evaluate(() => (window as any).__game.socket.disconnect());
  await expect(ben.page.getByText('Reconnecting… actions are disabled.')).toBeVisible();
  await expect(ben.page.getByTestId('roll')).toBeDisabled();
  await ben.page.evaluate(() => (window as any).__game.socket.connect());
  await expect(ben.page.getByTestId('roll')).toBeEnabled();
  await rollFor(host, ben);

  // Locking the phone (page closed) and reopening restores the seat.
  await cai.page.close();
  await expect(host.getByTestId('pawn-Cai')).toHaveAttribute('data-connected', 'false');
  cai.page = await cai.ctx.newPage();
  await cai.page.goto('/join/RECO');
  await expect(cai.page.getByTestId('me-name')).toHaveText('Cai');
  await rollFor(host, cai);
  await rollFor(host, dee);

  // Minigame: refresh after readying and after answering.
  await expect(host.getByTestId('start-minigame')).toBeVisible();
  for (const p of [ana, ben, cai, dee]) await p.page.getByTestId('ready').click();
  await ana.page.reload();
  await expect(ana.page.getByTestId('waiting-start')).toBeVisible();
  await host.getByTestId('start-minigame').click();

  await ana.page.getByTestId('guess-5').click();
  await ana.page.getByTestId('submit-guess').click();
  await expect(ana.page.getByText('You guessed 5')).toBeVisible();
  await ana.page.reload();
  await expect(ana.page.getByText('You guessed 5')).toBeVisible();
  await expect(ana.page.getByTestId('submit-guess')).toHaveCount(0);
  await expect(host.getByTestId('target')).toHaveCount(0);

  for (const [p, g] of [
    [ben, 5],
    [cai, 1],
    [dee, 4],
  ] as const) {
    await p.page.getByTestId(`guess-${g}`).click();
    await p.page.getByTestId('submit-guess').click();
  }
  await expect(host.getByTestId('target')).toHaveText('Target: 5');
  // Space 1 is plain. Red: 9 (above) + 6 (1st place: both exact). Blue: 6 + 4 (2nd place: 4 and 1 away).
  expect(await teamNumbers(host, 'red')).toEqual({ coins: 15, stars: 0 });
  expect(await teamNumbers(host, 'blue')).toEqual({ coins: 10, stars: 0 });
  await host.getByTestId('continue').click();

  // Round 2 reverses the order by team: Cai and Dee first (1 -> 2, plain).
  await rollFor(host, cai);
  await rollFor(host, dee);
  // Ana lands on the star space; refresh mid-decision, then double-tap Buy.
  await rollFor(host, ana);
  await expect(ana.page.getByTestId('buy-star')).toBeVisible();
  await ana.page.reload();
  await expect(ana.page.getByTestId('buy-star')).toBeVisible();
  await ana.page.getByTestId('buy-star').dblclick({ force: true }).catch(() => {});
  await endTurnFor(host, ana);
  await expect(host.getByTestId('active-player')).toHaveText('Ben to roll');
  // 15 - starCost (8) = 7. Buying only once, even double-clicked, proves the dedupe.
  expect(await teamNumbers(host, 'red')).toEqual({ coins: 7, stars: 1 });
  // Ana herself doesn't move when the star does: she's still standing on space 8.
  await expect(host.getByTestId('space-8')).toContainText('Ana');
});

test('host pause, skip, closing submissions, host reconnection, tab replacement and session end', async ({
  browser,
  request,
}) => {
  // Auto end turn and away skip are off: this test pauses the match and closes tabs for a while,
  // and drives the host's own Skip turn / pause controls instead of the automatic timers.
  // Roll-off first (descending, so it reproduces joining order: Ana, Ben, Cai, Dee), then every other
  // draw is 1 (the fallback repeats the array's own last value, unchanged from before).
  await resetRoom(request, { roomCode: 'HOST', script: [4, 3, 2, 1, 1], settings: { autoEndTurnSec: null, awaySkipSec: null } });
  const { ctx: hostCtx, host: firstHost } = await openHost(browser);
  let host = firstHost;
  const phones = await joinPhones(browser, 'HOST', NAMES);
  const [ana, ben, cai, dee] = phones;
  await startMatch(host, phones);

  // Pause blocks gameplay on phones.
  await host.getByTestId('pause-toggle').click();
  await expect(ana.page.getByTestId('paused')).toHaveText('Paused by the host');
  await expect(ana.page.getByTestId('roll')).toHaveCount(0);
  await host.getByTestId('pause-toggle').click();
  await expect(ana.page.getByTestId('roll')).toBeVisible();

  // A disconnected player's turn waits until the host skips it (forfeit).
  await ana.page.close();
  await expect(host.getByText('player disconnected')).toBeVisible();
  await expect(host.getByTestId('active-player')).toHaveText('Ana to roll');
  await host.getByTestId('skip-turn').click();
  await expect(host.getByTestId('active-player')).toHaveText('Ben to roll');
  await expect(host.getByTestId('space-0')).toContainText('Ana');
  ana.page = await ana.ctx.newPage();
  await ana.page.goto('/join/HOST');
  await expect(ana.page.getByText('Waiting for Ben to roll…')).toBeVisible();

  // Host screen disconnect pauses the match; reopening /host (key remembered) resumes it.
  await host.close();
  await expect(ben.page.getByTestId('paused')).toHaveText('Waiting for the shared screen to reconnect…');
  host = await hostCtx.newPage();
  await host.goto('/host');
  await expect(host.getByTestId('active-player')).toHaveText('Ben to roll');
  await expect(ben.page.getByTestId('paused')).toHaveCount(0);

  await rollFor(host, ben);
  await rollFor(host, cai);
  await rollFor(host, dee);

  // Host closes submissions with answers missing; a team where nobody answered gets nothing.
  await host.getByTestId('start-minigame').click();
  await ana.page.getByTestId('guess-1').click();
  await ana.page.getByTestId('submit-guess').click();
  await expect(host.getByTestId('submitted-count')).toHaveText('Answers in: 1 of 4');
  await host.getByTestId('close-submissions').click();
  await expect(host.getByTestId('target')).toHaveText('Target: 1');
  await expect(host.locator('.results tr.winner')).toHaveCount(1);
  await expect(host.locator('.results tr.winner')).toContainText('Red');
  // Ana forfeited (no roll, no coin change); Ben landed on space 1 (plain): 6, + 6 (1st place) = 12.
  expect(await teamNumbers(host, 'red')).toEqual({ coins: 12, stars: 0 });
  await expect(ben.page.getByTestId('submit-guess')).toHaveCount(0);

  // A second tab for the same seat takes over; the old tab says so.
  const benTab2 = await ben.ctx.newPage();
  await benTab2.goto('/join/HOST');
  await expect(benTab2.getByTestId('me-name')).toHaveText('Ben');
  await expect(ben.page.getByText('Opened on another tab')).toBeVisible();

  // Ending the room shows phones a clear session-ended screen.
  await resetRoom(request, { roomCode: 'NEXT' });
  await expect(ana.page.getByText('Session ended')).toBeVisible();
  await ana.page.reload();
  await expect(ana.page.getByText('Session ended')).toBeVisible();
});
