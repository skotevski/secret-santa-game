import type { Page } from '@playwright/test';
import { expect } from '@playwright/test';
import { crash, fits, listen, openScenario as open, split, test, type Greybox } from './greybox.helpers';

/** The Boss, its auction, the Trickster and Chance on real pages, each opened in a prepared test situation. */

const SIX = ['Ana', 'Ben', 'Cy', 'Dot', 'Eve', 'Fay'];
/** As long as names can be. */
const LONG_NAMES = ['Bartholomew the', 'Wilhelmina Worth', 'Maximilian Mount', 'Anastasia Montgo', 'Christopher Wood', 'Alexandrina Whit', 'Montgomery Wells', 'Guinevere Morgan', 'Theodore Mammoth', 'Josephine Wombat'].map((n) => n.slice(0, 14).trim());
const LONG = { timeout: 25_000 };

const moment = async (tv: Page, event: string) => expect(tv.getByTestId('moment')).toHaveAttribute('data-event', event, LONG);

/** The first player rolls onto the space one step away. */
async function land(game: Greybox): Promise<string> {
  const name = await game.active();
  await game.phone(name).getByTestId('roll').click();
  return name;
}
/** Turns movement on, once nobody has to watch the team wheel any more. */
async function animate(game: Greybox): Promise<void> {
  for (const page of [game.tv, ...game.phones.map((p) => p.page)]) await page.emulateMedia({ reducedMotion: 'no-preference' });
}
/** Takes card 1 from the Boss and keeps it. */
async function takeFirst(game: Greybox): Promise<string> {
  const name = await land(game);
  await game.phone(name).getByTestId('pick-0').click(LONG);
  await game.phone(name).getByTestId('keep-card').click(LONG);
  return name;
}
async function fitsTv(tv: Page, id: string): Promise<void> {
  const [card, line] = await Promise.all([id, 'headline'].map(async (x) => (await tv.getByTestId(x).boundingBox())!));
  expect(card.y).toBeGreaterThanOrEqual(0);
  expect(card.x).toBeGreaterThanOrEqual(0);
  expect(card.y + card.height).toBeLessThanOrEqual(line.y);
  // Next to the scores, not over them.
  expect(card.x + card.width).toBeLessThanOrEqual((await tv.getByTestId('scores').boundingBox())!.x);
  expect(await tv.evaluate(() => document.documentElement.scrollHeight - window.innerHeight)).toBeLessThanOrEqual(0);
}
/** Whoever is asked to stop a reel now. */
async function stopper(game: Greybox): Promise<string> {
  let name = '';
  await expect.poll(async () => {
    for (const p of game.phones) if (await p.page.getByTestId('stop-reel').isVisible()) name = p.name;
    return name;
  }, LONG).not.toBe('');
  return name;
}

test('the Boss: a hidden hand, the free star opens, a crash, and nobody hears about the other cards', async ({ game }, info) => {
  const tv = await open(game, 'boss-peek');
  const name = await game.active();
  const page = game.phone(name);
  await page.reload();
  const heard = [listen(page), listen(tv)];
  await tv.reload();
  await page.getByTestId('roll').click();
  await expect(page.getByTestId('boss-choice')).toBeVisible(LONG);
  await fits(page, ['pick-0', 'pick-2']);
  await page.screenshot({ path: info.outputPath('phone-hand.png') });
  await tv.screenshot({ path: info.outputPath('tv-hand.png') });
  await page.getByTestId('pick-0').click();
  await expect(page.getByTestId('boss-shown')).toContainText('Lucky Escape', LONG);
  await expect(tv.getByTestId('tv-boss')).toContainText('Only punishments are left!');
  await fits(page, ['keep-card']);
  await page.screenshot({ path: info.outputPath('phone-switch.png') });
  await tv.screenshot({ path: info.outputPath('tv-switch.png') });
  await crash(game);
  await expect(page.getByTestId('boss-shown')).toContainText('Lucky Escape', LONG);
  for (const frames of heard) expect(frames.join('')).not.toContain('"faces"');
  await page.getByTestId('keep-card').click();
  await moment(tv, 'bossCard');
  await expect(tv.locator('.gb-boss-card.open')).toHaveCount(await tv.locator('.gb-boss-card').count());
  await tv.screenshot({ path: info.outputPath('tv-open.png') });
});

test('a Price Surge doubles the star, says how long, and ends when someone buys it', async ({ game }, info) => {
  const tv = await open(game, 'boss-surge');
  const first = await takeFirst(game);
  await moment(tv, 'surge');
  await tv.screenshot({ path: info.outputPath('tv-surge.png') });
  await expect(tv.getByTestId('price')).toHaveText('30', LONG);
  await expect(tv.getByTestId('surge')).toContainText('4 more rounds or a sale, then 15');
  await game.phone(first).getByTestId('end-turn').click(LONG);
  const buyer = await game.active();
  expect(buyer).not.toBe(first);
  await game.phone(buyer).getByTestId('roll').click();
  await expect(game.phone(buyer).getByTestId('buy')).toHaveText('Buy for 30', LONG);
  await game.phone(buyer).screenshot({ path: info.outputPath('phone-buy.png') });
  await game.phone(buyer).getByTestId('buy').click();
  await expect(tv.getByTestId('price')).toHaveText('17', LONG);
  await expect(tv.getByTestId('surge')).toBeHidden();
});

test('a Bounty names its team and how long it lasts, on the TV and on phones', async ({ game }, info) => {
  const tv = await open(game, 'boss-bounty', SIX);
  const name = await takeFirst(game);
  await moment(tv, 'bounty');
  await fitsTv(tv, 'moment');
  await tv.screenshot({ path: info.outputPath('tv-bounty.png') });
  await expect(tv.getByTestId('bounty')).toContainText('2 more rounds', LONG);
  const marked = await tv.getByTestId('bounty').getAttribute('data-marked');
  await expect(tv.getByTestId(`marked-${marked}`)).toBeVisible();
  await expect(game.phone(name).getByTestId('phone-bounty')).toContainText('2 more rounds', LONG);
  await game.phone(name).getByTestId('end-turn').click(LONG);
  await game.active();
  await expect(tv.getByTestId('bounty')).toContainText('5 more turns');
});

test('a Boss Auction: teammates share a bid, nobody else hears of it, and all are opened at once', async ({ game }, info) => {
  const tv = await open(game, 'auction-coins');
  const { mate, rivals } = await split(game, await game.active());
  // Everything that a rival's phone and the TV are sent.
  const heard = [game.phone(rivals[0]), tv].map(listen);
  await Promise.all([game.phone(rivals[0]), tv].map((page) => page.reload()));
  const name = await takeFirst(game);
  const [a, b, c, d] = [name, mate, ...rivals].map((n) => game.phone(n));
  await expect(a.getByTestId('auction-controls')).toBeVisible(LONG);
  await fits(a, ['bid-clock', 'my-bid', 'bid-0', 'bid-all', 'bid-less', 'bid-more']);
  await tv.screenshot({ path: info.outputPath('tv-auction.png') });
  const before = await tv.getByTestId('tv-auction').getByTestId('bidders').innerText();
  /** How often each has been sent the state of the match so far. */
  const updates = () => heard.map((frames) => frames.filter((f) => f.includes('"phase"')).length);
  const quiet = updates();
  expect(Math.min(...quiet)).toBeGreaterThan(0);
  await a.getByTestId('bid-5').click();
  await expect(b.getByTestId('my-bid')).toHaveText(`Your team bids 5 coins. ${name} set it.`);
  await b.getByTestId('bid-more').click();
  await expect(a.getByTestId('my-bid')).toHaveText(`Your team bids 6 coins. ${mate} set it.`);
  await a.screenshot({ path: info.outputPath('phone-bid.png') });
  await expect(c.getByTestId('my-bid')).toHaveText('No bid yet, which counts as 0.');
  await expect(tv.getByTestId('bidders')).toHaveText(before);
  // Not a single message, so neither its time nor its size can give a bid away.
  expect(updates()).toEqual(quiet);
  await d.getByTestId('bid-2').click();
  await expect(a.getByTestId('bid-clock')).toContainText('Closing in', LONG);
  await tv.screenshot({ path: info.outputPath('tv-auction-last.png') });
  await moment(tv, 'bids');
  await expect(tv.getByTestId('bid').getByRole('listitem')).toHaveCount(2);
  await expect(tv.getByTestId('bid')).toContainText('2 · lowest');
  await tv.screenshot({ path: info.outputPath('tv-bids.png') });
  await moment(tv, 'penalty');
  await expect(tv.getByTestId('moment')).toContainText('Lose 15 coins');
  await tv.screenshot({ path: info.outputPath('tv-penalty.png') });
});

test('nobody bids: everyone is tied, and tosses that settle nothing are shown', async ({ game }, info) => {
  test.setTimeout(90_000);
  const tv = await open(game, 'auction-ties', SIX);
  await takeFirst(game);
  await expect(tv.getByTestId('tv-auction')).toBeVisible(LONG);
  await moment(tv, 'tosses');
  await expect(tv.getByTestId('tosses')).toContainText('All the same. Again!');
  await fitsTv(tv, 'moment');
  await tv.screenshot({ path: info.outputPath('tv-tosses.png') });
  await moment(tv, 'penalty');
});

test('a whole team drops out of an auction: time stands still until the host goes on, and one phone holds nobody up', async ({ game }, info) => {
  test.setTimeout(90_000);
  const tv = await open(game, 'auction-coins');
  const name = await takeFirst(game);
  const { mate, rivals } = await split(game, name);
  const [a, b, c] = [name, mate, rivals[0]].map((n) => game.phone(n));
  await a.getByTestId('bid-3').click(LONG);
  await expect(a.getByTestId('my-bid')).toHaveAttribute('data-bid', '3');
  await a.close();
  await expect(tv.getByTestId('tv-auction')).toHaveAttribute('data-held', 'false');
  await b.close();
  await expect(tv.getByTestId('tv-auction')).toHaveAttribute('data-held', 'true', LONG);
  await expect(tv.getByTestId('missing')).toContainText('Time to bid stands still');
  await expect(c.getByTestId('bid-held')).toBeVisible();
  await expect(c.getByTestId('bid-2')).toBeDisabled();
  await fitsTv(tv, 'tv-auction');
  await tv.screenshot({ path: info.outputPath('tv-held.png') });
  await tv.getByTestId('play-without').click();
  await c.getByTestId('bid-2').click(LONG);
  await moment(tv, 'bids');
  await expect(tv.getByTestId('bid')).toContainText('3');
  await expect(tv.getByTestId('bid')).toContainText('2 · lowest');
});

test('the Trickster with nothing up its sleeve, and its wheel with movement', async ({ game }, info) => {
  const tv = await open(game, 'trick-nothing');
  await animate(game);
  const name = await game.active();
  await game.phone(name).getByTestId('roll').click();
  const way = game.phone(name).getByTestId('route-choice');
  await expect(way).toBeVisible(LONG);
  await (await game.road(game.phone(name), 'p76')).click();
  await moment(tv, 'trickster');
  // The wheel doesn't give away where it will stop, on any screen.
  await expect(tv.getByTestId('moment').getByRole('heading')).toHaveText('The Trickster spins the wheel…');
  await expect(game.phone(name).getByTestId('waiting')).toHaveText('The Trickster spins the wheel…');
  await tv.screenshot({ path: info.outputPath('tv-wheel.png') });
  await expect(tv.getByTestId('moment')).toContainText('slinks away', LONG);
  await tv.screenshot({ path: info.outputPath('tv-empty.png') });
  await expect(game.phone(name).getByTestId('end-turn')).toBeVisible(LONG);
});

for (const motion of ['reduce', 'no-preference'] as const)
  test(`Chance: a press stops each reel on the entry that the phone shows (motion: ${motion})`, async ({ game }, info) => {
    const tv = await open(game, 'chance', SIX);
    if (motion === 'no-preference') await animate(game);
    const name = await game.active();
    await game.phone(name).getByTestId('roll').click();
    /** Waits in the page until this entry shows, presses, and says what showed. */
    const press = async (page: Page, wanted: string | null) =>
      page.evaluate(
        (value) =>
          new Promise<string>((done) => {
            const look = () => {
              const reel = document.querySelector<HTMLElement>('.gb-reel.running')!;
              if (value !== null && reel.dataset.value !== value) return void requestAnimationFrame(look);
              document.querySelector('[data-testid="stop-reel"]')!.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
              done(reel.dataset.value!);
            };
            look();
          }),
        wanted,
      );
    const page = game.phone(name);
    await expect(page.getByTestId('stop-reel')).toBeVisible(LONG);
    await fits(page, ['stop-reel']);
    await page.screenshot({ path: info.outputPath('phone-reel.png') });
    // The team is up to the player: here the last one of all.
    const team = await press(page, '2');
    expect(team).toBe('2');
    await expect(tv.getByTestId('reel-from')).toHaveAttribute('data-value', team);
    await expect(page.locator('[data-testid="reel-choice"][data-reel="exchange"]')).toBeVisible(LONG);
    await tv.screenshot({ path: info.outputPath('tv-reel.png') });
    if (motion === 'reduce') {
      // A crash in the middle of a reel brings the same one back.
      await crash(game);
      await expect(page.locator('[data-testid="reel-choice"][data-reel="exchange"]')).toBeVisible(LONG);
    }
    const exchange = await press(page, '0');
    expect(exchange).toBe('0');
    await expect(tv.getByTestId('reel-exchange')).toHaveAttribute('data-value', exchange);
    // Anyone on that team may say who stops the last one.
    let member: Page | undefined;
    await expect.poll(async () => {
      for (const p of game.phones) if (await p.page.getByTestId('nominate-choice').isVisible()) member = p.page;
      return !!member;
    }, LONG).toBe(true);
    await fits(member!, ['nominate-choice']);
    await member!.screenshot({ path: info.outputPath('phone-nominate.png') });
    await tv.screenshot({ path: info.outputPath('tv-nominate.png') });
    await member!.getByTestId('nominate-choice').getByRole('button').last().click();
    const last = await stopper(game);
    await expect(tv.getByTestId('headline')).toHaveText(`${last}: stop the reel!`);
    if (motion === 'no-preference') {
      // A pause moves the reel, and presses on the phone go on counting for what it shows.
      for (let i = 0; i < 2; i++) {
        await tv.getByTestId('pause').click();
        await expect(game.phone(last).getByTestId('paused')).toBeVisible();
        await tv.getByTestId('resume').click();
        await expect(game.phone(last).getByTestId('paused')).toHaveCount(0);
      }
    }
    const to = await press(game.phone(last), '0');
    expect(to).toBe('0');
    await expect(tv.getByTestId('reel-to')).toHaveAttribute('data-value', to);
    await tv.screenshot({ path: info.outputPath('tv-reels-done.png') });
    await expect(page.getByTestId('end-turn')).toBeVisible(LONG);
  });

for (const size of [{ width: 1280, height: 720 }, { width: 1920, height: 1080 }]) {
  test(`ten long names: the auction, its bids and tosses fit on a ${size.height}p TV`, async ({ game }, info) => {
    test.setTimeout(120_000);
    const tv = await open(game, 'auction-ties', LONG_NAMES);
    await tv.setViewportSize(size);
    await takeFirst(game);
    await moment(tv, 'bossCard');
    await fitsTv(tv, 'moment');
    await tv.screenshot({ path: info.outputPath('tv-ten-cards.png') });
    await expect(tv.getByTestId('tv-auction')).toBeVisible(LONG);
    await fitsTv(tv, 'tv-auction');
    await moment(tv, 'bids');
    await fitsTv(tv, 'moment');
    await tv.screenshot({ path: info.outputPath('tv-ten-bids.png') });
    await moment(tv, 'tosses');
    await fitsTv(tv, 'moment');
    await tv.screenshot({ path: info.outputPath('tv-ten-tosses.png') });
  });

  test(`ten long names: the reels, Survival and lasting effects fit on a ${size.height}p TV`, async ({ game }, info) => {
    test.setTimeout(180_000);
    const tv = await open(game, 'chance-rare', LONG_NAMES);
    await tv.setViewportSize(size);
    const page = game.phone(await land(game));
    await page.getByTestId('stop-reel').click(LONG);
    await expect(page.locator('[data-testid="reel-choice"][data-reel="exchange"]')).toBeVisible(LONG);
    await fits(page, ['stop-reel']);
    await fitsTv(tv, 'tv-chance');
    await tv.screenshot({ path: info.outputPath('tv-ten-reels.png') });
    /** Everyone leaves, and comes back to another situation. */
    const reopen = async (scenario: string) => {
      for (const p of game.phones) await p.ctx.close();
      game.phones = [];
      await game.tv.close();
      const next = await open(game, scenario, LONG_NAMES);
      await next.setViewportSize(size);
      return next;
    };
    const again = await reopen('boss-survival');
    await takeFirst(game);
    await moment(again, 'survival');
    await fitsTv(again, 'moment');
    await again.screenshot({ path: info.outputPath('tv-ten-survival.png') });
    // A surge, a bounty and double Blue and Red at once still leave room for every team.
    const lasting = await reopen('lasting');
    await expect(lasting.getByTestId('surge')).toContainText('2 more turns');
    await expect(lasting.getByTestId('bounty')).toContainText('1 more turn');
    await expect(lasting.getByTestId('doubled')).toBeVisible();
    await lasting.screenshot({ path: info.outputPath('tv-ten-lasting.png') });
    expect(await lasting.getByTestId('scores').evaluate((el) => Math.max(el.scrollHeight - el.clientHeight, el.scrollWidth - el.clientWidth))).toBeLessThanOrEqual(0);
  });
}
