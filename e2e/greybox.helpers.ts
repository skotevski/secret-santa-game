import { expect, type Browser, type BrowserContext, type Page, type TestInfo } from '@playwright/test';
import { spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { rmSync } from 'node:fs';
import { HOST_KEY } from './helpers';

// Clear of the original game's test server, and different for each worker.
const FIRST_PORT = Number(process.env.E2E_PORT ?? 4173) + 10;

export interface GreyboxPhone {
  name: string;
  page: Page;
  ctx: BrowserContext;
}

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
    this.process = spawn('node', ['dist/server.js', '--greybox', '--port', String(this.port), '--address', '127.0.0.1'], {
      env: { ...process.env, HOST_KEY, DATA_DIR: this.dataDir },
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

  /** The player the TV is waiting on. */
  async active(): Promise<string> {
    const headline = this.tv.getByTestId('headline');
    await expect(headline).toHaveText(/ to roll$/);
    return (await headline.textContent())!.replace(/ to roll$/, '');
  }

  /** Plays one turn, passing on the star unless told to stop there. Returns whether it reached the star. */
  async turn(stopAtStar = false): Promise<boolean> {
    const page = this.phone(await this.active());
    await page.getByTestId('roll').click();
    const end = page.getByTestId('end-turn');
    const star = page.getByTestId('star-choice');
    await expect(end.or(star)).toBeVisible();
    const reached = await star.isVisible();
    if (reached && stopAtStar) return true;
    if (reached) await page.getByTestId('pass').click();
    await end.click();
    await expect(end).toBeHidden();
    return reached;
  }
}
