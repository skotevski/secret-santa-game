import type { Page } from '@playwright/test';
import { expect } from '@playwright/test';
import { ITEM } from '../src/shared/items';
import { test, type Greybox } from './greybox.helpers';

/** Shops, bags and items on real pages, each opened in a prepared test situation. */

const PHONE = { width: 320, height: 568 };

async function open(game: Greybox, scenario: string, names = ['Ana', 'Ben', 'Cy', 'Dot'], phone = PHONE): Promise<Page> {
  await game.kill();
  game.scenario = scenario;
  await game.start();
  const tv = await game.openTv();
  await game.join(names, phone);
  await game.toRoundOne();
  await expect(tv.getByTestId('scenario')).toHaveText(`Test: ${scenario}`);
  return tv;
}

/** Everyone of the same team as `name`, and everyone else. */
async function split(game: Greybox, name: string): Promise<{ mate: string; rivals: string[] }> {
  const mate = (await game.phone(name).locator('.gb-my-team').innerText()).match(/ with (.+)$/)![1];
  return { mate, rivals: game.phones.map((p) => p.name).filter((n) => n !== name && n !== mate) };
}

/** Everything this page was ever sent, as text. */
function listen(page: Page): string[] {
  const heard: string[] = [];
  page.on('websocket', (ws) => ws.on('framereceived', (f) => void heard.push(String(f.payload))));
  return heard;
}

/** Nothing sticks out sideways, and these are on screen or can be scrolled to in full. */
async function fits(page: Page, ids: string[]): Promise<void> {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  // No item's text runs under its button or out of its card.
  expect(await page.locator('.gb-item, .gb-item > div').evaluateAll((all) => all.filter((el) => el.scrollWidth > el.clientWidth).length)).toBe(0);
  for (const id of ids) {
    const at = page.getByTestId(id).first();
    await at.scrollIntoViewIfNeeded();
    const box = (await at.boundingBox())!;
    expect(box.x, id).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width, id).toBeLessThanOrEqual(page.viewportSize()!.width);
    expect(await at.evaluate((el) => parseFloat(getComputedStyle(el).fontSize)), id).toBeGreaterThanOrEqual(13);
  }
  await page.evaluate(() => window.scrollTo(0, 0));
}

test('shopping: the TV shows the shop, the phone buys twice, and a crash in between keeps the visit', async ({ game }, info) => {
  const tv = await open(game, 'shops');
  const name = await game.active();
  const page = game.phone(name);
  const { mate, rivals } = await split(game, name);
  await page.getByTestId('roll').click();
  await expect(page.getByTestId('shop-choice')).toBeVisible();
  await expect(tv.getByTestId('tv-shop')).toHaveAttribute('data-shop', 'westShop');
  await expect(tv.getByTestId('headline')).toHaveText(`${name} is at the west shop`);
  await tv.screenshot({ path: info.outputPath('tv-shop.png') });
  await page.screenshot({ path: info.outputPath('phone-shop.png'), fullPage: true });
  await fits(page, ['shop-coins', 'leave-shop']);
  for (const other of [mate, ...rivals]) await expect(game.phone(other).getByTestId('waiting')).toHaveText(`${name} is at the shop.`);

  const steps = await tv.getByTestId('steps-left').innerText();
  const buy = page.locator('[data-testid^="buy-"]:enabled').first();
  await buy.click();
  await expect(tv.getByTestId('moment')).toHaveAttribute('data-event', 'buy');
  await tv.screenshot({ path: info.outputPath('tv-bought.png') });
  await expect(page.getByTestId('shop-choice')).toBeVisible();
  const coins = await page.getByTestId('shop-coins').innerText();
  expect(coins).not.toBe('40 coins');

  await game.kill();
  await game.start();
  await expect(tv.getByTestId('paused')).toContainText('at the shop', { timeout: 20_000 });
  await expect(tv.getByTestId('reconnected')).toHaveText('Every phone is connected.', { timeout: 20_000 });
  await tv.getByTestId('resume').click();
  await expect(page.getByTestId('shop-coins')).toHaveText(coins);
  expect(await tv.getByTestId('steps-left').innerText()).toBe(steps);
  await page.locator('[data-testid^="buy-"]:enabled').first().click();
  await expect(page.getByTestId('shop-coins')).not.toHaveText(coins);
  await page.getByTestId('leave-shop').click();
  await expect(tv.getByTestId('tv-shop')).toBeHidden();
  await game.finishTurn(name);
});

test('a full bag: replacing for a purchase, and a teammate who has to make room', async ({ game }, info) => {
  const tv = await open(game, 'bags');
  const name = await game.active();
  const page = game.phone(name);
  const { mate, rivals } = await split(game, name);
  const other = game.phone(mate);
  await page.screenshot({ path: info.outputPath('phone-bags.png'), fullPage: true });
  await expect(page.getByTestId('bags').locator('.gb-item')).toHaveCount(6);

  // To a full bag: only its controller can make room, and saying no changes nothing.
  await page.getByTestId(`send-${ITEM.stride}`).click();
  await expect(page.getByTestId('sending')).toContainText(`Waiting for ${mate}`);
  await expect(other.getByTestId('transfer-choice')).toBeVisible();
  await other.screenshot({ path: info.outputPath('phone-transfer.png'), fullPage: true });
  await fits(other, ['decline', `throw-${ITEM.payday}`]);
  for (const r of rivals) await expect(game.phone(r).getByTestId('waiting')).toHaveText(`${name} is about to roll.`);
  await expect(tv.getByTestId('headline')).toHaveText(`${name} to roll`);
  await other.getByTestId('decline').click();
  await expect(page.getByTestId('roll')).toBeVisible();
  await expect(page.getByTestId('bags').locator('.gb-item')).toHaveCount(6);

  await page.getByTestId(`send-${ITEM.stride}`).click();
  await other.getByTestId(`throw-${ITEM.payday}`).click();
  await expect(page.getByTestId('bags').locator('.gb-item')).toHaveCount(5);
  await page.getByTestId(`send-${ITEM.brakes}`).click();
  await page.getByTestId('withdraw').click();
  await expect(page.getByTestId('roll')).toBeVisible();
  // Straight into the free slot, from the other side.
  await other.getByTestId(`send-${ITEM.stride}`).click();
  await expect(page.getByTestId('bags').getByTestId(/^bag-/).filter({ hasText: 'You decide' }).locator('.gb-item')).toHaveCount(3);

  await page.getByTestId('roll').click();
  await page.getByTestId('walk').click();
  await expect(page.getByTestId('shop-choice')).toBeVisible();
  await page.locator('[data-testid^="buy-"]:enabled').first().click();
  await expect(page.getByTestId('make-room')).toBeVisible();
  await page.screenshot({ path: info.outputPath('phone-replace.png'), fullPage: true });
  await fits(page, ['keep-bag', `throw-${ITEM.brakes}`]);
  await page.getByTestId('keep-bag').click();
  await expect(page.getByTestId('shop-coins')).toHaveText('40 coins');
  await page.locator('[data-testid^="buy-"]:enabled').first().click();
  await page.getByTestId(`throw-${ITEM.brakes}`).click();
  await expect(page.getByTestId('shop-coins')).not.toHaveText('40 coins');
});

test('items after a roll, a free item, and nothing private on any other screen', async ({ game }, info) => {
  const tv = await open(game, 'free-items');
  const name = await game.active();
  const page = game.phone(name);
  const { mate, rivals } = await split(game, name);
  const heard = new Map([['TV', listen(tv)], ...rivals.map((r) => [r, listen(game.phone(r))] as [string, string[]])]);
  // Socket listeners only see new connections.
  await tv.reload();
  for (const r of rivals) await game.phone(r).reload();
  await expect(tv.getByTestId('headline')).toHaveText(`${name} to roll`);

  await page.getByTestId('roll').click();
  await expect(page.getByTestId('walk-choice').or(page.getByTestId('item-choice'))).toBeVisible();
  await page.screenshot({ path: info.outputPath('phone-after-roll.png'), fullPage: true });
  await tv.screenshot({ path: info.outputPath('tv-after-roll.png') });
  if (await page.getByTestId('walk-choice').isVisible()) {
    await page.getByTestId(`use-${ITEM.loadedDice}`).click();
    await page.screenshot({ path: info.outputPath('phone-loaded-dice.png'), fullPage: true });
    const three = page.getByTestId('target-face-3');
    if (await three.isVisible()) await three.click();
    else {
      await page.getByTestId('use-back').click();
      await page.getByTestId('walk').click();
    }
  }
  const item = page.getByTestId('item-choice');
  while (!(await item.isVisible())) {
    await expect(item.or(page.getByTestId('route-choice'))).toBeVisible();
    if (await page.getByTestId('route-choice').isVisible()) {
      await (await game.road(page, 'p35')).click();
      await expect(page.getByTestId('route-choice')).toBeHidden();
    }
  }
  await page.screenshot({ path: info.outputPath('phone-free-item.png'), fullPage: true });
  await fits(page, ['no-item']);
  const take = page.locator('[data-testid^="take-"]').first();
  const id = (await take.getAttribute('data-testid'))!.slice(5);
  await take.click();
  await expect(page.getByTestId('bags').getByTestId(`item-${id}`)).toBeVisible();
  await expect(game.phone(mate).getByTestId('bags').getByTestId(`item-${id}`)).toBeVisible();
  await expect(tv.getByTestId('headline')).toHaveText(`${name} is done`);

  for (const [who, frames] of heard) {
    expect(frames.length, who).toBeGreaterThan(3);
    const text = frames.join('\n');
    // Rivals have bags and choices of their own, so look for this team's: its copies and its three free items.
    expect(text, who).not.toMatch(/"kind":"item","items"/);
    for (const frame of frames.filter((f) => f.includes('"bags":[{'))) {
      const { me, public: pub } = JSON.parse(frame.replace(/^\d+/, ''))[1] as { me: { team: number; bags: { pawn: number }[] }; public: { players: { name: string; team: number }[] } };
      expect(me.team).not.toBe(pub.players.find((p) => p.name === name)!.team);
      expect(me.bags.every((b) => b.pawn >> 1 === me.team)).toBe(true);
    }
    if (who === 'TV') expect(text).not.toMatch(/"uid"|"bags"|"usable"|"secrets"/);
  }
});

test('an attack: five seconds on the target’s phone, blocked once and let through once', async ({ game }, info) => {
  const tv = await open(game, 'attacks');
  let blocked = false;
  let struck = false;
  for (let i = 0; i < 8 && !(blocked && struck); i++) {
    const name = await game.active();
    const page = game.phone(name);
    const usable = page.getByTestId('usable').locator('button');
    // Aim at a pawn with a Shield first, and then at one without.
    const letter = blocked ? 'B' : 'A';
    let used = false;
    for (let k = 0; k < (await usable.count()) && !used; k++) {
      await usable.nth(k).click();
      const target = page.locator('.gb-target', { hasText: `pawn ${letter}` }).filter({ hasNotText: (await page.locator('.gb-my-team').innerText()).split(' with ')[0].trim() }).first();
      if (await target.isVisible()) {
        await page.screenshot({ path: info.outputPath('phone-target.png'), fullPage: true });
        await target.click();
        used = true;
      } else await page.getByTestId('use-back').click();
    }
    if (used) {
      await expect(tv.getByTestId('defending')).toBeVisible();
      await tv.screenshot({ path: info.outputPath(`tv-attack-${letter}.png`) });
      const { rivals } = await split(game, name);
      let defender: Page | null = null;
      for (const r of rivals) if (await game.phone(r).getByTestId('defend-choice').isVisible()) defender = game.phone(r);
      expect(defender).not.toBeNull();
      await defender!.screenshot({ path: info.outputPath(`phone-defend-${letter}.png`), fullPage: true });
      const block = defender!.getByTestId('block');
      if (await block.isVisible()) {
        await fits(defender!, ['block', 'let-happen']);
        await block.click();
        await expect(tv.getByTestId('moment')).toHaveAttribute('data-event', 'block');
        await tv.screenshot({ path: info.outputPath('tv-blocked.png') });
        blocked = true;
      } else {
        // Nobody answers: it takes effect by itself.
        await expect(tv.getByTestId('defending')).toBeHidden({ timeout: 8000 });
        struck = true;
      }
    }
    await game.finishTurn(name);
    if (await tv.getByTestId('finish-round').isVisible()) await tv.getByTestId('finish-round').click();
  }
  expect([blocked, struck]).toEqual([true, true]);
});

test('delayed effects: a Time Capsule is buried, and older ones pay out in round 2', async ({ game }, info) => {
  const tv = await open(game, 'delayed');
  const name = await game.active();
  const page = game.phone(name);
  await expect(page.getByTestId('secret').filter({ hasText: 'Time Capsule: 15 coins in round 2.' })).toBeVisible();
  await page.getByTestId(`use-${ITEM.timeCapsule}`).click();
  await page.getByTestId('use-now').click();
  await expect(page.getByTestId('my-stats')).toContainText('15 coins');
  await expect(page.getByTestId('secret').filter({ hasText: 'in round 5.' })).toBeVisible();
  await game.finishTurn(name);
  await game.turn();
  await tv.getByTestId('finish-round').click();
  await expect(tv.getByTestId('moment')).toContainText('gets 15 coins back');
  await tv.screenshot({ path: info.outputPath('tv-payout.png') });
});

test('a missing player with a full bag: the TV says only who, and a teammate helps once the host allows it (Q372)', async ({ game }, info) => {
  const tv = await open(game, 'bags');
  const heard = listen(tv);
  await tv.reload();
  // Ana is about to roll with a full bag. Her teammate passes an item over, and Ana's phone drops out.
  const name = await game.active();
  const page = game.phone(name);
  const { mate, rivals } = await split(game, name);
  const other = game.phone(mate);
  const url = page.url();
  await other.getByTestId(`send-${ITEM.secondChance}`).click();
  await expect(page.getByTestId('transfer-choice')).toBeVisible();
  await page.goto('about:blank');
  const missing = tv.getByTestId('missing');
  await expect(missing).toContainText(`Waiting for ${name} to complete a team decision.`);
  await expect(missing).not.toContainText(/bag|item|passing/i);
  await expect(tv.getByTestId(`roll-for-${name}`)).toHaveCount(0);
  await tv.screenshot({ path: info.outputPath('tv-missing-bag.png') });
  for (const r of rivals) await expect(game.phone(r).getByTestId('waiting')).not.toContainText(/bag|item/i);

  // Allowed, then taken back by Ana, then allowed again.
  await expect(other.getByTestId('transfer-choice')).toHaveCount(0);
  await tv.getByTestId('let-teammate').click();
  await expect(other.getByTestId('transfer-choice')).toBeVisible();
  await other.screenshot({ path: info.outputPath('phone-help-transfer.png'), fullPage: true });
  await fits(other, ['decline']);
  await page.goto(url);
  await expect(page.getByTestId('transfer-choice')).toBeVisible();
  await expect(other.getByTestId('transfer-choice')).toHaveCount(0);
  await page.goto('about:blank');
  await tv.getByTestId('let-teammate').click();
  await other.getByTestId(`throw-${ITEM.stride}`).click();
  await expect(other.getByTestId('bags').locator('.gb-item')).toHaveCount(5);

  // Now the roll is what is left, and then every decision needs its own permission.
  await tv.getByTestId(`roll-for-${name}`).click();
  await expect(missing).toContainText(`will wait for ${name}`);
  await tv.getByTestId('let-teammate').click();
  await expect(other.getByTestId('walk-choice')).toBeVisible();
  await other.getByTestId('walk').click();
  await expect(tv.getByTestId('let-teammate')).toBeVisible();
  await expect(other.getByTestId('shop-choice')).toHaveCount(0);
  await tv.getByTestId('let-teammate').click();
  await expect(other.getByTestId('shop-choice')).toContainText(`Decide for ${name}`);
  await other.screenshot({ path: info.outputPath('phone-help-shop.png'), fullPage: true });
  await fits(other, ['leave-shop']);
  await other.locator('[data-testid^="buy-"]:enabled').first().click();
  await other.getByTestId(`throw-${ITEM.brakes}`).click();
  // The visit goes on, and the permission doesn't.
  await expect(tv.getByTestId('let-teammate')).toBeVisible();
  await expect(other.getByTestId('shop-choice')).toHaveCount(0);
  await tv.screenshot({ path: info.outputPath('tv-missing-shop.png') });
  await page.goto(url);
  await expect(page.getByTestId('shop-choice')).toBeVisible();
  await expect(missing).toBeHidden();
  expect(heard.length).toBeGreaterThan(5);
  expect(heard.join('\n')).not.toMatch(/"uid"|"bags":|"sending"|transfer|full bag/);
});

test('a missing sender: the TV leaves it to the player with the full bag', async ({ game }) => {
  const tv = await open(game, 'bags');
  const name = await game.active();
  const page = game.phone(name);
  const { mate } = await split(game, name);
  const url = page.url();
  await page.getByTestId(`send-${ITEM.stride}`).click();
  await expect(game.phone(mate).getByTestId('transfer-choice')).toBeVisible();
  await page.goto('about:blank');
  await expect(tv.getByTestId('conn-status')).toHaveText('Connected');
  await expect(game.phone(mate).getByTestId('transfer-choice')).toBeVisible();
  await expect(tv.getByTestId(`roll-for-${name}`)).toHaveCount(0);
  await game.phone(mate).getByTestId('decline').click();
  await expect(tv.getByTestId(`roll-for-${name}`)).toBeVisible();
  await page.goto(url);
  await expect(page.getByTestId('roll')).toBeVisible();
});

test('after the roll, a full bag makes room for the teammate’s item, which is then used', async ({ game }, info) => {
  const tv = await open(game, 'full-bags');
  const name = await game.active();
  const page = game.phone(name);
  const { mate } = await split(game, name);
  await page.getByTestId('roll').click();
  await expect(page.getByTestId('walk-choice')).toContainText('even into a full bag');
  await page.screenshot({ path: info.outputPath('phone-pass-after-roll.png'), fullPage: true });
  await game.phone(mate).getByTestId(`send-${ITEM.loadedDice}`).click();
  await page.getByTestId(`throw-${ITEM.payday}`).click();
  await page.getByTestId(`use-${ITEM.loadedDice}`).click();
  // Whatever was rolled, 5 or 6 is another number.
  await page.getByTestId('target-face-5').or(page.getByTestId('target-face-6')).first().click();
  await expect(tv.getByTestId('moment').or(tv.getByTestId('steps-left')).first()).toBeVisible();
  await expect(page.getByTestId('walk-choice')).toHaveCount(0);
  await game.finishTurn(name);
});

test('two teams trap the same lever in secret, and each pull sets off only the oldest (Q373, Q375)', async ({ game }, info) => {
  const tv = await open(game, 'traps');
  const heard = listen(tv);
  await tv.reload();
  const name = await game.active();
  const page = game.phone(name);
  const { mate, rivals } = await split(game, name);
  await page.getByTestId(`use-${ITEM.sabotage}`).click();
  await page.getByTestId('target-lever-platform').click();
  for (const own of [page, game.phone(mate)]) await expect(own.getByTestId('secret')).toContainText('Your trap waits on the');
  await expect(tv.getByTestId('headline')).toHaveText(`${name} to roll`);
  await expect(tv.getByTestId('moment')).toHaveCount(0);
  await tv.screenshot({ path: info.outputPath('tv-after-trap.png') });
  for (const r of rivals) await expect(game.phone(r).getByTestId('secret')).toHaveCount(0);
  expect(heard.join('\n')).not.toMatch(/used an item|Sabotaged|"traps":/);

  // The same team walks past and leaves it. The next one may trap it too, and can't tell that somebody already has.
  await game.finishTurn(name);
  const next = await game.active();
  const victim = game.phone(next);
  await victim.getByTestId(`use-${ITEM.sabotage}`).click();
  await expect(victim.getByTestId('target-lever-bridge')).toBeVisible();
  await victim.getByTestId('target-lever-platform').click();
  await expect(victim.getByTestId('secret')).toContainText('Your trap waits on the');
  expect(heard.join('\n')).not.toMatch(/used an item|Sabotaged|"traps":/);

  // It pulls the lever, sets off the older trap and has five seconds to use its Shield.
  expect(await game.finishTurn(next, { stopAt: 'lever' })).toBe(true);
  await victim.getByTestId('pull').click();
  await expect(tv.getByTestId('defending')).toBeVisible();
  await expect(victim.getByTestId('block')).toBeVisible();
  // One of them lets it go. Nobody else hears about that, and the teammate can still decide.
  await victim.getByTestId('let-happen').click();
  await expect(victim.getByTestId('defend-choice')).toHaveCount(0);
  await expect(tv.getByTestId('defending')).toBeVisible();
  const second = await split(game, next);
  await game.phone(second.mate).getByTestId('block').click();
  await expect(tv.getByTestId('defending')).toBeHidden();
  await expect(tv.getByTestId('board')).toHaveAttribute('data-quarter', '1');
  await expect(page.getByTestId('secret')).toHaveCount(0);
  // Its own trap still waits. The first team pulls the lever from afar in the next round, and that one goes off.
  await expect(victim.getByTestId('secret')).toContainText('Your trap waits on the');
  await game.finishTurn(next);
  await tv.getByTestId('finish-round').click();
  const later = await game.active();
  expect([name, mate]).toContain(later);
  await game.phone(later).getByTestId(`use-${ITEM.remoteLever}`).click();
  await game.phone(later).getByTestId('target-lever-platform').click();
  await game.phone(later).getByTestId('use-now').click();
  await expect(tv.getByTestId('defending')).toBeVisible();
  await expect(tv.getByTestId('defending')).toBeHidden({ timeout: 15_000 });
  await expect(tv.getByTestId('board')).toHaveAttribute('data-quarter', '2');
  await expect(victim.getByTestId('secret')).toHaveCount(0);
});

test('on the last turn a Counterfeit Coin is only for sale to a team that could still use it (Q254)', async ({ game }, info) => {
  const tv = await open(game, 'last-coin');
  for (const carried of [false, true]) {
    const name = await game.active();
    const page = game.phone(name);
    await page.getByTestId(`use-${ITEM.loadedDice}`).click();
    await page.getByTestId('target-face-6').click();
    await page.getByTestId('roll').click();
    await expect(page.getByTestId('shop-choice')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId(`offer-${ITEM.payday}`)).toHaveCount(carried ? 0 : 1);
    await expect(page.getByTestId(`offer-${ITEM.counterfeit}`)).toHaveCount(carried ? 1 : 0);
    await page.screenshot({ path: info.outputPath(`phone-last-coin-${carried ? 'payday' : 'none'}.png`), fullPage: true });
    if (carried) {
      await page.getByTestId(`buy-${ITEM.counterfeit}`).click();
      // The coins it lands on make the star affordable.
      expect(await game.finishTurn(name, { stopAt: 'star', towards: 't2' })).toBe(true);
    }
    await game.finishTurn(name, { towards: 't2' });
  }
  await expect(tv.getByTestId('finish-round')).toBeVisible();
});

test('on the last turn the shop leaves out what could never be used', async ({ game }, info) => {
  const tv = await open(game, 'last-turns');
  await expect(tv.getByTestId('round')).toHaveText('Round 1 of 1');
  for (let i = 0; i < 2; i++) {
    const name = await game.active();
    const page = game.phone(name);
    await page.getByTestId('roll').click();
    const shop = page.getByTestId('shop-choice');
    await expect(shop.or(page.getByTestId('route-choice')).or(page.getByTestId('end-turn')).first()).toBeVisible({ timeout: 15_000 });
    if (await shop.isVisible()) {
      for (const id of [ITEM.stride, ITEM.counterfeit, ITEM.insurance]) await expect(page.getByTestId(`offer-${id}`)).toHaveCount(0);
      await page.screenshot({ path: info.outputPath('phone-last-turn.png'), fullPage: true });
    }
    await game.finishTurn(name);
  }
  await expect(tv.getByTestId('finish-round')).toBeVisible();
});

for (const size of [{ width: 1280, height: 720 }, { width: 1920, height: 1080 }]) {
  test(`with ten players, attacks and shops still fit on a ${size.height}p TV`, async ({ game }, info) => {
    await game.kill();
    game.scenario = 'attacks';
    await game.start();
    const tv = await game.openTv(size);
    await game.join(['Ana', 'Ben', 'Cy', 'Dot', 'Eli', 'Fay', 'Gus', 'Hal', 'Ivy', 'Jo'], PHONE);
    await game.toRoundOne();
    const scoresFit = () => tv.getByTestId('scores').evaluate((el) => el.scrollHeight - el.clientHeight);
    // Everyone aims what they can at the first pawn offered, so effects pile up.
    for (let i = 0; i < 5; i++) {
      const name = await game.active();
      const page = game.phone(name);
      const usable = page.getByTestId('usable').locator('button');
      if (await usable.count()) {
        await usable.last().click();
        await page.locator('.gb-target').first().or(page.getByTestId('use-now')).first().click();
        await expect(tv.getByTestId('defending').or(tv.getByTestId('moment')).first()).toBeVisible();
        const [card, board] = await Promise.all([tv.locator('.gb-moment, [data-testid="defending"]').first().boundingBox(), tv.getByTestId('board').boundingBox()]);
        expect(card!.x).toBeGreaterThanOrEqual(board!.x);
        expect(card!.x + card!.width).toBeLessThanOrEqual(board!.x + board!.width);
      }
      expect(await scoresFit()).toBeLessThanOrEqual(1);
      await game.finishTurn(name);
      expect(await scoresFit()).toBeLessThanOrEqual(1);
    }
    await tv.screenshot({ path: info.outputPath(`tv-effects-${size.height}.png`) });
  });
}
