import { expect, test as base, type Browser, type BrowserContext, type Locator, type Page, type TestInfo } from '@playwright/test';
import { spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { rmSync } from 'node:fs';
import { distancesTo, type SpaceId } from '../src/shared/board';
import { HOST_KEY } from './helpers';

// Clear of the original game's test server, and different for each worker.
const FIRST_PORT = Number(process.env.E2E_PORT ?? 4173) + 10;

export interface GreyboxPhone {
  name: string;
  page: Page;
  ctx: BrowserContext;
}

/** The TV's line while it waits for the player whose turn it is. */
const TURN = /^(.+?)(?: to roll(?: once more)?$|: (?=buy the star|pull the|which way|how much|bet |which vault|keep vault|how to bet|which rival|what is the Duel for|raise it, or|agree to |standard or hard|make room|pick a card|keep the card|stop the reel)| won: (?=swap places|pull a lever)| rolled \d+: | is at the (?:.* shop|market)$| picks a free item$)/;

const CASINO = ['wager', 'invite', 'vault', 'swap', 'again', 'credit'] as const;
/** These can be for a rival of whoever moves, as a bet on credit can. */
const CONTEST = ['rival', 'stake', 'raise', 'reply', 'solo', 'places', 'remote', 'room'] as const;
/** At the Boss and at Chance, where anyone may have to stop the last reel. */
const SPACES = ['boss', 'bossSwitch', 'reel', 'nominate'] as const;
type Stop = 'star' | 'lever' | 'route' | 'shop' | 'item' | 'walk' | (typeof CASINO)[number] | (typeof CONTEST)[number] | (typeof SPACES)[number];
/** The button that changes nothing, or as little as it can, for each kind of choice except a road or a bet. */
const NOTHING: Record<Exclude<Stop, 'route' | 'wager' | 'rival' | 'stake' | 'nominate'>, string> = { star: 'pass', lever: 'leave', shop: 'leave-shop', item: 'no-item', walk: 'walk', invite: 'decline-star', vault: 'vault-1', swap: 'keep-vault', again: 'stop-stars', credit: 'credit-1', raise: 'no-raise', reply: 'refuse-raise', solo: 'solo-standard', places: 'keep-places', remote: 'leave-levers', room: 'leave-prize', boss: 'pick-0', bossSwitch: 'keep-card', reel: 'stop-reel' };

/** A real greybox server in its own process, so tests can stop and restart it like the host's laptop. */
export class Greybox {
  readonly port: number;
  readonly url: string;
  private readonly dataDir: string;
  private process: ChildProcess | null = null;
  private pages: BrowserContext[] = [];
  phones: GreyboxPhone[] = [];
  /** Tests normally skip animations, as someone who asked for reduced motion would. */
  reducedMotion: 'reduce' | 'no-preference' = 'reduce';
  /** Restart with this set to open a prepared test situation. */
  scenario: string | null = null;
  tv!: Page;

  constructor(
    private readonly browser: Browser,
    info: TestInfo,
  ) {
    this.port = FIRST_PORT + info.parallelIndex;
    this.url = `http://127.0.0.1:${this.port}`;
    this.dataDir = info.outputPath('saves');
    rmSync(this.dataDir, { recursive: true, force: true });
  }

  async start(): Promise<void> {
    this.process = spawn('node', ['dist/server.js', '--greybox', '--port', String(this.port), '--address', '127.0.0.1', ...(this.scenario ? ['--scenario', this.scenario] : [])], {
      // The same dice every time. With this seed the first turn can reach the centre lever, and the sixth a star.
      env: { ...process.env, HOST_KEY, DATA_DIR: this.dataDir, GAME_SEED: '1' },
      stdio: 'ignore',
    });
    await expect(async () => expect((await fetch(this.url)).ok).toBe(true)).toPass({ timeout: 15_000 });
  }

  /** Killed without warning, as in a crash or a flat battery. */
  async kill(): Promise<void> {
    const p = this.process;
    this.process = null;
    if (!p || p.exitCode !== null) return;
    p.kill('SIGKILL');
    await once(p, 'exit');
  }

  async close(): Promise<void> {
    for (const ctx of this.pages) await ctx.close();
    await this.kill();
  }

  async openTv(viewport = { width: 1280, height: 720 }): Promise<Page> {
    const ctx = await this.browser.newContext({ viewport, reducedMotion: this.reducedMotion });
    this.pages.push(ctx);
    this.tv = await ctx.newPage();
    await this.tv.goto(`${this.url}/tv?key=${HOST_KEY}`);
    await expect(this.tv.getByTestId('conn-status')).toHaveText('Connected');
    return this.tv;
  }

  /** Each phone has its own browser context, so storage and sockets are separate like real devices. */
  async openPhone(viewport?: { width: number; height: number }): Promise<{ page: Page; ctx: BrowserContext }> {
    return this.openPhoneAt((await this.tv.getByTestId('join-url').textContent())!, viewport);
  }

  async openPhoneAt(url: string, viewport = { width: 390, height: 844 }): Promise<{ page: Page; ctx: BrowserContext }> {
    const ctx = await this.browser.newContext({ viewport, hasTouch: true, isMobile: true, reducedMotion: this.reducedMotion });
    this.pages.push(ctx);
    const page = await ctx.newPage();
    await page.goto(url);
    return { page, ctx };
  }

  async join(names: string[], viewport?: { width: number; height: number }): Promise<void> {
    for (const name of names) {
      const { page, ctx } = await this.openPhone(viewport);
      await page.getByTestId('name-input').fill(name);
      await page.getByTestId('name-save').click();
      await expect(page.getByTestId('me-name')).toHaveText(name);
      this.phones.push({ name, page, ctx });
    }
  }

  phone(name: string): Page {
    return this.phones.find((p) => p.name === name)!.page;
  }

  async spinAll(): Promise<void> {
    await this.tv.getByTestId('start-draw').click();
    for (let i = 0; i < this.phones.length; i++) {
      await this.tv.getByTestId('spin').click();
      await expect(this.tv.getByTestId('spin-result')).toContainText(' joins ');
      await expect(this.tv.locator('.gb-empty')).toHaveCount(this.phones.length - i - 1);
    }
  }

  async readyAll(): Promise<void> {
    await this.tv.getByTestId('start-intro').click();
    for (const p of this.phones) await p.page.getByTestId('ready').click();
    await expect(this.tv.getByTestId('tv')).toHaveAttribute('data-phase', 'opening');
  }

  async rollOpening(): Promise<void> {
    for (const { page } of this.phones) {
      const button = page.getByTestId('opening-roll');
      await expect(button).toBeVisible();
      const label = await button.textContent();
      await button.click();
      // A solo player has a second roll.
      if (label === 'Roll 1 of 2') {
        await expect(button).toHaveText('Roll 2 of 2');
        await button.click();
      }
    }
    await expect(this.tv.getByTestId('turn-order')).toBeVisible();
  }

  async toRoundOne(): Promise<void> {
    await this.spinAll();
    await this.readyAll();
    await this.rollOpening();
    await this.tv.getByTestId('start-rounds').click();
    await expect(this.tv.getByTestId('round')).toHaveText(/^Round 1 of/);
  }

  /** The player whose turn it is, once the TV has caught up with it. */
  async active(): Promise<string> {
    const headline = this.tv.getByTestId('headline');
    await expect(headline).toHaveText(TURN);
    return (await headline.textContent())!.match(TURN)![1];
  }

  /** The road button that leads soonest to `target`, or to the star. */
  async road(page: Page, target?: SpaceId): Promise<Locator> {
    const board = this.tv.getByTestId('board');
    const state = { quarter: Number(await board.getAttribute('data-quarter')), bridgeReversed: (await board.getAttribute('data-bridge')) === 'reversed', locked: [], effects: [] };
    const steps = distancesTo(state, target ?? (await this.tv.getByTestId('star').getAttribute('data-space'))!);
    const exits = await Promise.all([1, 2].map((n) => this.tv.getByTestId(`route-${n}`).getAttribute('data-exit')));
    return page.getByTestId(`way-${steps[exits[0]!] <= steps[exits[1]!] ? 1 : 2}`);
  }

  /**
   * Plays one turn, heading for `towards` or else the star, and passing on everything else. Stops early, and
   * returns true, when it reaches the kind of choice named by `stopAt`.
   */
  async turn({ stopAt, towards }: { stopAt?: Stop; towards?: SpaceId } = {}): Promise<boolean> {
    return this.finishTurn(await this.active(), { stopAt, towards });
  }

  /** The rest of this player's turn, from wherever it stands. */
  async finishTurn(name: string, { stopAt, towards }: { stopAt?: Stop; towards?: SpaceId } = {}): Promise<boolean> {
    const mover = this.phone(name);
    const [roll, end] = ['roll', 'end-turn'].map((id) => mover.getByTestId(id));
    const kinds: Stop[] = ['star', 'lever', 'route', 'shop', 'item', 'walk', ...CASINO, ...CONTEST, ...SPACES];
    /** The phone that is asked something now, and what. In a Duel it can be a rival's. */
    const find = async () => {
      for (const { page } of this.phones) for (const kind of page === mover ? kinds : [...CONTEST, ...SPACES, 'credit' as const]) if (await page.getByTestId(`${kind}-choice`).isVisible()) return { page, kind };
      return null;
    };
    for (;;) {
      // Six steps, an item and a new star can take longer to show than the usual five seconds, and bets take ten more. A Boss Auction takes 15 and the reveal.
      await expect.poll(async () => (await end.isVisible()) || (await roll.isVisible()) || !!(await find()), { timeout: 45_000 }).toBe(true);
      if (await end.isVisible()) {
        await end.click();
        await expect(end).toBeHidden();
        return false;
      }
      if (await roll.isVisible()) {
        await roll.click();
        await expect(roll).toBeHidden();
        continue;
      }
      const asked = await find();
      if (!asked) continue;
      const { page, kind } = asked;
      if (stopAt === kind) return true;
      const leave = page.getByTestId('leave-casino');
      const first = page.getByTestId(`${kind}-choice`).getByRole('button').first();
      const bet = async () => ((await leave.isVisible()) ? leave : first);
      const answer = kind === 'route' ? await this.road(page, towards) : kind === 'wager' ? await bet() : kind === 'rival' || kind === 'stake' || kind === 'nominate' ? first : page.getByTestId(NOTHING[kind]);
      const left = await page.getByTestId(`${kind}-choice`).elementHandle();
      await answer.click();
      // The next question can be of the same kind, so wait for this one to go.
      await page.waitForFunction((el) => !el?.isConnected, left);
    }
  }

  /** Plays on until someone reaches this kind of choice. Returns their name. */
  async playUntil(stopAt: Stop, towards?: SpaceId): Promise<string> {
    for (let i = 0; i < 78; i++) {
      if (await this.tv.getByTestId('finish-round').isVisible()) await this.tv.getByTestId('finish-round').click();
      if (await this.turn({ stopAt, towards })) return this.active();
      await expect(this.tv.getByTestId('finish-round').or(this.tv.getByTestId('headline').filter({ hasText: TURN }))).toBeVisible();
    }
    throw new Error(`nobody reached a ${stopAt} choice`);
  }
}

/** The smallest phone the game has to fit. */
export const PHONE = { width: 320, height: 568 };

/** A match in a prepared test situation, at the first turn. */
export async function openScenario(game: Greybox, scenario: string, names = ['Ana', 'Ben', 'Cy', 'Dot'], phone = PHONE): Promise<Page> {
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
export async function split(game: Greybox, name: string): Promise<{ mate: string; rivals: string[] }> {
  const mate = (await game.phone(name).locator('.gb-my-team').innerText()).match(/ with (.+)$/)![1];
  return { mate, rivals: game.phones.map((p) => p.name).filter((n) => n !== name && n !== mate) };
}

/** Stops the server like a flat battery, starts it again and lets the host carry on. */
export async function crash(game: Greybox): Promise<void> {
  await game.kill();
  await game.start();
  await expect(game.tv.getByTestId('reconnected')).toHaveText('Every phone is connected.', { timeout: 20_000 });
  await game.tv.getByTestId('resume').click();
  // The buttons on a phone move up as its banner goes. A tap before that lands where they were.
  for (const { page } of game.phones) await expect(page.getByTestId('paused')).toBeHidden();
}

/** Everything this page was ever sent, as text. */
export function listen(page: Page): string[] {
  const heard: string[] = [];
  page.on('websocket', (ws) => ws.on('framereceived', (f) => void heard.push(String(f.payload))));
  return heard;
}

/** Nothing sticks out sideways, and these are on screen or can be scrolled to in full. */
export async function fits(page: Page, ids: string[]): Promise<void> {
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

export const test = base.extend<{ game: Greybox }>({
  game: async ({ browser }, use, info) => {
    const game = new Greybox(browser, info);
    await game.start();
    await use(game);
    await game.close();
  },
});
