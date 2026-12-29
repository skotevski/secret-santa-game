import type { Page } from '@playwright/test';
import { expect } from '@playwright/test';
import { crash, fits, listen, openScenario as open, split, test, type Greybox } from './greybox.helpers';

/** Spectator bets on real pages, each opened in a prepared test situation. */

const SIX = ['Ana', 'Ben', 'Cy', 'Dot', 'Eve', 'Fay'];
const TEN = [...SIX, 'Gus', 'Hal', 'Ivy', 'Jo'];
const LONG = { timeout: 25_000 };

const moment = async (tv: Page, event: string) => expect(tv.getByTestId('moment')).toHaveAttribute('data-event', event, LONG);
/** Nobody has bet yet, and time has only just started. */
const opens = async (tv: Page) => expect(tv.getByTestId('tv-betting')).toBeVisible(LONG);

/** The first player rolls onto the space one step away, and settles everything there is to settle before anyone can bet. */
async function toBets(game: Greybox): Promise<{ name: string; mate: string; rivals: string[] }> {
  const name = await game.active();
  await game.phone(name).getByTestId('roll').click();
  for (;;) {
    const waiting = ['route', 'rival', 'raise', 'stake', 'solo'].flatMap((kind) => game.phones.map(({ page }) => ({ page, kind })));
    const find = async () => {
      for (const x of waiting) if (await x.page.getByTestId(`${x.kind}-choice`).isVisible()) return x;
      return null;
    };
    await expect.poll(async () => (await game.tv.getByTestId('tv-betting').isVisible()) || !!(await find()), LONG).toBe(true);
    const at = await find();
    if (!at) break;
    if (at.kind === 'route') {
      await (await game.road(at.page, 'p50')).click();
      await expect(at.page.getByTestId('route-choice')).toBeHidden(LONG);
      continue;
    }
    const button = { rival: 'spin-rival', raise: 'no-raise', solo: 'solo-standard' }[at.kind];
    await (button ? at.page.getByTestId(button) : at.page.getByTestId('stake-choice').getByRole('button').first()).click();
    await expect(at.page.getByTestId(`${at.kind}-choice`)).toBeHidden(LONG);
  }
  return { name, ...(await split(game, name)) };
}
/** Everyone who may bet now. */
async function bettors(game: Greybox): Promise<string[]> {
  const found: string[] = [];
  await expect.poll(async () => {
    found.length = 0;
    for (const p of game.phones) if (await p.page.getByTestId('bet-controls').isVisible()) found.push(p.name);
    return found.length;
  }, LONG).toBeGreaterThan(0);
  return found;
}
/** Fits on the TV without touching the line at the bottom. */
async function fitsTv(tv: Page, id: string): Promise<void> {
  const [card, line] = await Promise.all([id, 'headline'].map(async (x) => (await tv.getByTestId(x).boundingBox())!));
  expect(card.y).toBeGreaterThanOrEqual(0);
  expect(card.y + card.height).toBeLessThanOrEqual(line.y);
  expect(await tv.evaluate(() => document.documentElement.scrollHeight - window.innerHeight)).toBeLessThanOrEqual(0);
}

test('a Solo challenge between two pairs: opposite bets, changes, a crash, the reveal and the payout', async ({ game }, info) => {
  test.setTimeout(120_000);
  const tv = await open(game, 'solo');
  const { name, mate, rivals } = await toBets(game);
  const [a, b] = rivals.map((x) => game.phone(x));
  const heard = [listen(tv), listen(game.phone(name)), listen(game.phone(mate))];
  await expect(tv.getByTestId('rate-0')).toContainText(`${name} wins`);
  await expect(tv.getByTestId('rate-0')).toContainText('1.67×');
  await expect(tv.getByTestId('rate-1')).toContainText('2.50×');
  await expect(a.getByTestId('bet-controls')).toBeVisible(LONG);
  await a.screenshot({ path: info.outputPath('phone-open.png') });
  await tv.screenshot({ path: info.outputPath('tv-open.png') });
  await expect(a.getByTestId('bet-funds')).toHaveText('20 coins free');
  await a.getByTestId('bet-0-6').click();
  await expect(a.getByTestId('bet-accepted')).toHaveText(`6 coins on “${name} wins”: 10 back, a profit of 4.`);
  await expect(a.getByTestId('bet-0-6')).toHaveAttribute('aria-pressed', 'true');
  // The teammate sees fewer coins and nothing else.
  await expect(b.getByTestId('bet-funds')).toHaveText('14 coins free, 6 reserved by your team');
  await expect(b.getByTestId('bet-controls')).not.toContainText('6 coins on');
  await b.getByTestId('bet-1-4').click();
  await expect(b.getByTestId('bet-accepted')).toContainText('4 coins on “');
  await a.screenshot({ path: info.outputPath('phone-accepted.png') });
  for (const [who, text] of [[name, 'You’re in this one!'], [mate, 'Your team is in this one']] as const) {
    await expect(game.phone(who).getByTestId('bet-info')).toContainText(text);
    await expect(game.phone(who).getByTestId('bet-info').getByRole('button')).toHaveCount(0);
  }
  await game.phone(mate).screenshot({ path: info.outputPath('phone-mate.png') });

  // Everything is still there after a crash, and can still be changed.
  await crash(game);
  await expect(a.getByTestId('bet-accepted')).toContainText('10 back, a profit of 4.', LONG);
  await a.getByTestId('bet-0-2').click();
  await expect(a.getByTestId('bet-accepted')).toContainText('3 back, a profit of 1.');
  await b.getByTestId('cancel-bet').click();
  await expect(b.getByTestId('bet-accepted')).toBeHidden();
  await expect(b.getByTestId('bet-funds')).toHaveText('18 coins free, 2 reserved by your team');
  await b.getByTestId('bet-1-6').click();
  await expect(b.getByTestId('bet-accepted')).toContainText('15 back, a profit of 9.');
  for (const texts of heard) for (const text of texts) expect(text).not.toMatch(/"outcome":|"reserved":/);

  await moment(tv, 'bets');
  await expect(tv.getByTestId('bets').getByRole('listitem')).toHaveCount(2);
  await expect(a.getByTestId('bet-result')).toHaveText('Bets are closed. Yours is in!');
  await tv.screenshot({ path: info.outputPath('tv-bets.png') });
  await moment(tv, 'outcome');
  await moment(tv, 'betsSettled');
  await expect(tv.getByTestId('bet-totals')).toContainText('−5');
  await expect(a.getByTestId('bet-result')).toHaveText('You won 1 coin!');
  await expect(b.getByTestId('bet-result')).toHaveText('You lost 6 coins');
  await tv.screenshot({ path: info.outputPath('tv-settled.png') });
  await a.screenshot({ path: info.outputPath('phone-settled.png') });
  await expect(game.phone(name).getByTestId('end-turn')).toBeVisible(LONG);
  await expect(a.getByTestId('my-stats')).toContainText('15 coins');
  await expect(game.phone(name).getByTestId('my-stats')).toContainText('30 coins');
});

test('a Duel of three teams on the smallest phone: controls fit, the last three seconds warn, and no bet is fine', async ({ game }, info) => {
  test.setTimeout(90_000);
  const tv = await open(game, 'duel', SIX);
  await toBets(game);
  const people = await bettors(game);
  expect(people).toHaveLength(2);
  const page = game.phone(people[0]);
  await tv.screenshot({ path: info.outputPath('tv-duel.png') });
  await fitsTv(tv, 'tv-betting');
  await expect(tv.getByTestId('versus')).toBeVisible();
  await fits(page, ['bet-0-2', 'bet-1-6', 'bet-funds']);
  // Every choice is on screen without scrolling.
  for (const id of ['bet-0-2', 'bet-0-6', 'bet-1-6']) {
    const box = (await page.getByTestId(id).boundingBox())!;
    expect(box.y + box.height, id).toBeLessThanOrEqual(page.viewportSize()!.height);
    expect(box.height, id).toBeGreaterThanOrEqual(44);
  }
  await page.screenshot({ path: info.outputPath('phone-duel.png') });
  await expect(tv.getByTestId('tv-betting')).toContainText('Last seconds to bet!', LONG);
  await expect(page.getByTestId('bet-clock')).toHaveText(/^Closing in [123]$/);
  await tv.screenshot({ path: info.outputPath('tv-last.png') });
  // Nobody bet, so there is nothing to show and the result comes at once.
  await moment(tv, 'outcome');
  await expect(tv.getByTestId('tv-betting')).toBeHidden();
});

test('a Star Challenge waits for bets, and the turn goes on after it', async ({ game }, info) => {
  test.setTimeout(120_000);
  const tv = await open(game, 'bet-star', SIX);
  const name = await game.active();
  const page = game.phone(name);
  await page.getByTestId('use-29').click();
  await page.locator('.gb-target').first().click();
  const confirm = page.getByTestId('confirm-use');
  if (await confirm.isVisible()) await confirm.click();
  await opens(tv);
  await expect(tv.getByTestId('playing-for')).toHaveText('A star');
  await expect(tv.getByTestId('headline')).toContainText('Star Challenge');
  const [who] = await bettors(game);
  await game.phone(who).getByTestId('bet-0-4').click();
  await expect(game.phone(who).getByTestId('bet-accepted')).toContainText('8 back, a profit of 4.');
  await tv.screenshot({ path: info.outputPath('tv-star.png') });
  await moment(tv, 'bets');
  await moment(tv, 'betsSettled');
  await expect(game.phone(who).getByTestId('bet-result')).toHaveText('You won 4 coins!');
  // It was used before the roll, so the turn goes on.
  await expect(page.getByTestId('roll')).toBeVisible(LONG);
});

test('a Duel between the only two teams doesn’t wait for anybody', async ({ game }) => {
  await open(game, 'duel');
  const heard = listen(game.tv);
  await game.tv.reload();
  await game.finishTurn(await game.active());
  expect(heard.length).toBeGreaterThan(3);
  for (const text of heard) expect(text).not.toContain('"phase":"betting"');
});

test('a player in the contest drops out: time stands still until the host goes on', async ({ game }, info) => {
  test.setTimeout(120_000);
  const tv = await open(game, 'solo');
  const { name, rivals } = await toBets(game);
  const [a, b] = rivals.map((x) => game.phone(x));
  await a.getByTestId('bet-0-4').click();
  await expect(a.getByTestId('bet-accepted')).toBeVisible();
  // A spectator who leaves holds nobody up.
  await b.close();
  await expect(tv.getByTestId('missing')).toBeHidden();
  await game.phone(name).close();
  await expect(tv.getByTestId('missing')).toContainText(`${name} is disconnected`);
  await expect(tv.getByTestId('tv-betting')).toHaveAttribute('data-held', 'true');
  await expect(a.getByTestId('bet-held')).toContainText(`Waiting for ${name}`);
  await expect(a.getByTestId('bet-1-4')).toBeDisabled();
  await expect(a.getByTestId('cancel-bet')).toBeDisabled();
  await tv.screenshot({ path: info.outputPath('tv-held.png') });
  await a.screenshot({ path: info.outputPath('phone-held.png') });
  const left = await tv.getByTestId('bet-secs').innerText();
  await tv.waitForTimeout(2500);
  expect(await tv.getByTestId('bet-secs').innerText()).toBe(left);
  await tv.getByTestId('play-without').click();
  await expect(a.getByTestId('bet-clock')).toBeVisible();
  // The host can still pause it.
  await tv.getByTestId('pause').click();
  await expect(tv.getByTestId('paused')).toContainText('bets are open');
  await expect(a.getByTestId('bet-accepted')).toBeVisible();
  await expect(a.getByTestId('bet-1-4')).toBeDisabled();
  await tv.getByTestId('resume').click();
  await moment(tv, 'betsSettled');
  await expect(a.getByTestId('bet-result')).toHaveText('You won 3 coins!');
});

test('both players of a Duel drop out, one after the other: the host decides about each', async ({ game }, info) => {
  test.setTimeout(120_000);
  const tv = await open(game, 'duel', SIX);
  await toBets(game);
  const watching = await bettors(game);
  const plays: string[] = [];
  for (const { name, page } of game.phones) if (!watching.includes(name) && (await page.getByText('You’re in this one!').isVisible())) plays.push(name);
  expect(plays).toHaveLength(2);
  const [first, second] = plays;
  const spectator = game.phone(watching[0]);
  const missing = tv.getByTestId('missing');

  await game.phone(first).close();
  await expect(missing).toContainText(`${first} is disconnected. Time to bet stands still until ${first} is back`);
  await tv.getByTestId('play-without').click();
  await expect(missing).toBeHidden();
  await expect(tv.getByTestId('tv-betting')).toHaveAttribute('data-held', 'false');

  // Only the one who is new, although both are away.
  await game.phone(second).close();
  await expect(missing).toContainText(`${second} is disconnected. Time to bet stands still until ${second} is back`);
  await expect(tv.getByTestId('bettors')).toHaveText(`Time stands still until ${second} is back.`);
  await expect(spectator.getByTestId('bet-held')).toContainText(`Waiting for ${second}. `);
  await tv.screenshot({ path: info.outputPath('tv-held-second.png') });
  const left = await tv.getByTestId('bet-secs').innerText();
  await tv.waitForTimeout(2500);
  expect(await tv.getByTestId('bet-secs').innerText()).toBe(left);
  await tv.getByTestId('play-without').click();
  await expect(spectator.getByTestId('bet-clock')).toBeVisible();
  await moment(tv, 'outcome');
});

test('few coins shared by two, and no coins at all', async ({ game }, info) => {
  test.setTimeout(120_000);
  const tv = await open(game, 'bet-funds', SIX);
  await toBets(game);
  const people = await bettors(game);
  expect(people).toHaveLength(4);
  const by = async (text: string) => {
    const found = [];
    for (const n of people) if ((await game.phone(n).getByTestId('bet-funds').innerText()) === text) found.push(game.phone(n));
    return found;
  };
  const [poor, mate] = await by('3 coins free');
  for (const page of await by('0 coins free')) {
    await expect(page.getByTestId('bet-broke')).toHaveText('Your team has no coins to bet with.');
    await page.screenshot({ path: info.outputPath('phone-broke.png') });
  }
  await poor.getByTestId('bet-0-2').click();
  await expect(mate.getByTestId('bet-funds')).toHaveText('1 coin free, 2 reserved by your team');
  await expect(mate.getByTestId('bet-1-1')).toBeVisible();
  await expect(mate.getByTestId('bet-1-2')).toBeHidden();
  await mate.getByTestId('bet-1-1').click();
  await expect(mate.getByTestId('bet-accepted')).toBeVisible();
  await expect(poor.getByTestId('bet-0-3')).toBeHidden();
  await poor.screenshot({ path: info.outputPath('phone-poor.png') });
  await expect(tv.getByTestId('tv-betting')).toContainText('only go by how hard it is');
});

test('rates that earlier results have moved', async ({ game }, info) => {
  const tv = await open(game, 'bet-duel', SIX);
  await toBets(game);
  await expect(tv.getByTestId('tv-betting')).toContainText('Earlier results in this match moved these rates');
  await expect(tv.getByTestId('rate-0')).not.toContainText('2.00×');
  await tv.screenshot({ path: info.outputPath('tv-odds.png') });
});

for (const size of [{ width: 1280, height: 720 }, { width: 1920, height: 1080 }])
  test(`six bets of ten players fit on a ${size.height}p TV`, async ({ game }, info) => {
    test.setTimeout(120_000);
    const tv = await open(game, 'duel', TEN);
    await tv.setViewportSize(size);
    await toBets(game);
    const people = await bettors(game);
    expect(people).toHaveLength(6);
    await fitsTv(tv, 'tv-betting');
    await tv.screenshot({ path: info.outputPath('tv-ten.png') });
    await Promise.all(people.map((n, i) => game.phone(n).getByTestId(`bet-${i % 2}-${2 + 2 * (i % 3)}`).click()));
    await moment(tv, 'bets');
    await expect(tv.getByTestId('bets').getByRole('listitem')).toHaveCount(6);
    await fitsTv(tv, 'moment');
    await tv.screenshot({ path: info.outputPath('tv-ten-bets.png') });
    await moment(tv, 'betsSettled');
    await fitsTv(tv, 'moment');
    await tv.screenshot({ path: info.outputPath('tv-ten-settled.png') });
  });
