import { expect, type Browser, type BrowserContext, type Page, type APIRequestContext } from '@playwright/test';
import type { MatchSettings } from '../src/shared/config';

export const HOST_KEY = 'e2e-host';

/** The move-animation hold (`RULES.diceAnimMs` and friends) off: tests snap animations anyway (reduced motion). */
export const NO_ANIM = { diceAnimMs: 0, hopAnimMs: 0, landingAnimMs: 0, starMoveAnimMs: 0 };

/**
 * Starts a fresh test room. Unless a test passes its own animation timings in `rules`, the hold is off
 * (`NO_ANIM`), so a turn can end as soon as the roll lands. Settings default to the game's own.
 */
export async function resetRoom(
  request: APIRequestContext,
  body: { roomCode: string; seed?: number; script?: number[]; settings?: Partial<MatchSettings>; rules?: Record<string, unknown> },
) {
  const res = await request.post('/__test/reset', { data: { ...body, rules: { ...NO_ANIM, ...body.rules } } });
  expect(res.ok()).toBeTruthy();
}

export async function openHost(browser: Browser): Promise<{ ctx: BrowserContext; host: Page }> {
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  const host = await ctx.newPage();
  await host.goto(`/host?key=${HOST_KEY}`);
  await expect(host.getByTestId('conn-status')).toHaveText('Connected');
  return { ctx, host };
}

export interface Phone {
  ctx: BrowserContext;
  page: Page;
  name: string;
}

/** Each phone gets its own browser context, so storage and sockets are isolated like separate devices. */
export async function joinPhones(browser: Browser, room: string, names: string[]): Promise<Phone[]> {
  const phones: Phone[] = [];
  for (const name of names) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    const page = await ctx.newPage();
    await page.goto(`/join/${room}`);
    await page.getByTestId('name-input').fill(name);
    await page.getByTestId('join-button').click();
    await expect(page.getByTestId('me-name')).toHaveText(name);
    phones.push({ ctx, page, name });
  }
  return phones;
}

/**
 * Starts the match, then drives the turn-order roll-off for every phone and has the host skip the
 * reveal's hold to start round 1. Reorders `phones` **in place** to match the resulting turn order
 * (read off the reveal screen's own list, in DOM order), so a caller that assumed turn order matched
 * joining order (e.g. `for (const phone of phones) ...`) keeps working without further changes -
 * capture any per-player references (like `phones.find(p => p.name === 'X')`) before calling this,
 * not by array position, since this reorders the array.
 */
export async function startMatch(host: Page, phones: Phone[]) {
  await host.getByTestId('auto-assign').click();
  await expect(host.getByTestId('start-match')).toBeEnabled();
  await host.getByTestId('start-match').click();
  await expect(host.getByTestId('board')).toBeVisible();
  for (const phone of phones) await phone.page.getByTestId('roll-order').click();
  await expect(host.getByTestId('start-round')).toBeVisible();
  const orderEls = host.locator('[data-testid^="turn-order-"]');
  const order: string[] = [];
  for (let i = 0; i < (await orderEls.count()); i++) {
    order.push((await orderEls.nth(i).getAttribute('data-testid'))!.replace('turn-order-', ''));
  }
  phones.sort((a, b) => order.indexOf(a.name) - order.indexOf(b.name));
  await host.getByTestId('start-round').click();
  await expect(host.getByTestId('board')).toBeVisible();
  await expect(host.getByTestId('active-player')).toBeVisible();
}

export async function phase(page: Page) {
  return page.getByTestId('phase').getAttribute('data-phase');
}

/**
 * Waits until the host shows `name` as the active player, then rolls from that phone and ends the turn.
 * If the move stops for a star decision, returns there instead so the caller can decide.
 */
export async function rollFor(host: Page, phone: Phone) {
  await expect(host.getByTestId('active-player')).toHaveText(`${phone.name} to roll`);
  await phone.page.getByTestId('roll').click();
  await expect(phone.page.getByTestId('roll')).toBeHidden();
  const endTurn = phone.page.getByTestId('end-turn');
  await expect(endTurn.or(phone.page.getByTestId('buy-star'))).toBeVisible();
  if (await endTurn.isVisible()) await endTurnFor(host, phone);
}

/** The name of whoever the TV says is up to roll (turn order changes from round to round). */
export async function activeToRoll(host: Page): Promise<string> {
  const heading = host.getByTestId('active-player');
  await expect(heading).toHaveText(/ to roll$/);
  return (await heading.textContent())!.replace(/ to roll$/, '');
}

/** Plays every board turn of the current round, in whatever order the TV shows, passing on any star. */
export async function playBoardRound(host: Page, phones: Phone[]) {
  for (let i = 0; i < phones.length; i++) {
    const name = await activeToRoll(host);
    const phone = phones.find((p) => p.name === name)!;
    await phone.page.getByTestId('roll').click();
    await expect(phone.page.getByTestId('roll')).toBeHidden();
    const endTurn = phone.page.getByTestId('end-turn');
    await expect(endTurn.or(phone.page.getByTestId('pass-star'))).toBeVisible();
    if (await phone.page.getByTestId('pass-star').isVisible()) await phone.page.getByTestId('pass-star').click();
    await expect(endTurn).toBeVisible();
    await endTurn.click();
    await expect(endTurn).toBeHidden();
  }
}

/** Ends the phone's turn once the host shows it waiting to end. */
export async function endTurnFor(host: Page, phone: Phone) {
  await expect(host.getByTestId('active-player')).toHaveText(`${phone.name} to end turn`);
  await phone.page.getByTestId('end-turn').click();
  await expect(phone.page.getByTestId('end-turn')).toBeHidden();
}

/** Readies everyone, starts, submits guesses (null = no answer), and waits for results. */
export async function playNumberGuess(host: Page, phones: Phone[], guesses: (number | null)[], close = false) {
  await expect(host.getByTestId('start-minigame')).toBeVisible();
  for (const p of phones) {
    await p.page.getByTestId('ready').click();
    await expect(p.page.getByTestId('waiting-start')).toBeVisible();
  }
  await expect(host.getByTestId('ready-count')).toHaveText(`Ready: ${phones.length} of ${phones.length}`);
  await host.getByTestId('start-minigame').click();
  for (const [i, p] of phones.entries()) {
    const g = guesses[i];
    if (g === null) continue;
    await p.page.getByTestId(`guess-${g}`).click();
    await p.page.getByTestId('submit-guess').click();
  }
  if (close) await host.getByTestId('close-submissions').click();
  await expect(host.getByTestId('target')).toBeVisible();
  for (const p of phones) await expect(p.page.getByTestId('minigame-result')).toBeVisible();
}

/** Readies everyone, starts, taps a few times once the countdown ends, and waits for results. */
export async function playTapFrenzy(host: Page, phones: Phone[], tapsEach = 5) {
  await expect(host.getByTestId('start-minigame')).toBeVisible();
  for (const p of phones) {
    await p.page.getByTestId('ready').click();
    await expect(p.page.getByTestId('waiting-start')).toBeVisible();
  }
  await expect(host.getByTestId('ready-count')).toHaveText(`Ready: ${phones.length} of ${phones.length}`);
  await host.getByTestId('start-minigame').click();
  // Wait out the countdown: the tap target only appears once the live window opens.
  for (const p of phones) await expect(p.page.getByTestId('tap-target')).toBeVisible({ timeout: 15_000 });
  for (const p of phones) {
    for (let i = 0; i < tapsEach; i++) {
      // The target disables itself (then the whole phone view changes) once the live window closes.
      // A short window plus many phones can race this between the check and the click landing, so treat
      // any failed click here as "window's closed, stop tapping this phone" rather than a real test failure.
      try {
        await p.page.getByTestId('tap-target').click({ timeout: 300 });
      } catch {
        break;
      }
    }
  }
  await expect(host.getByTestId('tap-results')).toBeVisible({ timeout: 20_000 });
  for (const p of phones) await expect(p.page.getByTestId('minigame-result')).toBeVisible();
}

/** Plays whichever minigame the current round has: reads the game id off the host's instructions panel. */
export async function playMinigameForRound(host: Page, phones: Phone[], guesses: (number | null)[]) {
  const gameId = await host.getByTestId('phase-panel').getAttribute('data-minigame');
  if (gameId === 'tap-frenzy') return playTapFrenzy(host, phones);
  return playNumberGuess(host, phones, guesses);
}

export async function teamNumbers(host: Page, team: string) {
  return {
    coins: Number(await host.getByTestId(`coins-${team}`).textContent()),
    stars: Number(await host.getByTestId(`stars-${team}`).textContent()),
  };
}
