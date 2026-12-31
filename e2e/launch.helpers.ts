import { expect, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { cpSync, existsSync, mkdirSync, mkdtempSync, symlinkSync } from 'node:fs';
import path from 'node:path';

export const PHONE = { width: 320, height: 568 };
const repo = process.cwd();

/** A copy of the project to run a test program in, so nothing is left behind here. `games`: whether it has the real minigames. */
export function projectCopy(name: string, games: boolean): string {
  mkdirSync(path.join(repo, '.generated'), { recursive: true });
  const root = mkdtempSync(path.join(repo, `.generated/${name}-`));
  for (const file of ['src', 'scripts', 'index.html', 'package.json', 'tsconfig.json', 'vite.config.ts', 'public'].filter((f) => existsSync(path.join(repo, f)))) cpSync(path.join(repo, file), path.join(root, file), { recursive: true, filter: (from) => games || !from.includes('src/minigames/') });
  symlinkSync(path.join(repo, 'node_modules'), path.join(root, 'node_modules'));
  return root;
}
export const newGame = (root: string, id: string, title: string) => execFileSync('npx', ['tsx', 'scripts/game-new.ts', id, title], { cwd: root });

/** A test program started as the host would, and the browsers of its TV and phones. */
export class Launch {
  private process!: ChildProcess;
  private contexts: BrowserContext[] = [];
  out = '';
  tv!: Page;
  constructor(private readonly browser: Browser, readonly port: number, private readonly root: () => string, private readonly script = 'scripts/game-play.ts') {}

  async start(...args: string[]): Promise<this> {
    this.out = '';
    this.process = spawn(process.execPath, ['--import', 'tsx', this.script, ...args, '--port', String(this.port), '--address', '127.0.0.1'], { cwd: this.root() });
    for (const stream of [this.process.stdout!, this.process.stderr!]) stream.on('data', (text) => (this.out += text));
    await expect.poll(() => this.out, { timeout: 60_000 }).toContain('Saved in:');
    return this;
  }
  get tvUrl() {
    return this.out.match(/http:\/\/localhost:\S+/)![0];
  }
  async stop(signal: NodeJS.Signals = 'SIGINT'): Promise<void> {
    if (this.process.exitCode !== null || this.process.signalCode) return;
    this.process.kill(signal);
    await once(this.process, 'exit');
    await expect.poll(() => fetch(`http://127.0.0.1:${this.port}`).then(() => 'up', () => 'down')).toBe('down');
  }
  async page(url: string, viewport: { width: number; height: number }): Promise<Page> {
    const ctx = await this.browser.newContext({ viewport, reducedMotion: 'reduce', hasTouch: viewport.width < 500 });
    this.contexts.push(ctx);
    const page = await ctx.newPage();
    if (url) await page.goto(url);
    return page;
  }
  async openTv(viewport = { width: 1280, height: 720 }): Promise<Page> {
    this.tv = await this.page(this.tvUrl, viewport);
    await expect(this.tv.getByTestId('conn-status')).toHaveText('Connected');
    return this.tv;
  }
  /** Scans the code, takes a seat and joins. */
  async person(name: string, seat: number, viewport = PHONE): Promise<Page> {
    const page = await this.page((await this.tv.getByTestId('join-url').textContent())!.trim(), viewport);
    await page.getByTestId('name-input').fill(name);
    await page.getByTestId(`pick-seat-${seat}`).click();
    await page.getByTestId('name-save').click();
    await expect(this.tv.getByTestId(`seat-${seat}`)).toContainText(name);
    return page;
  }
  async close(): Promise<void> {
    for (const ctx of this.contexts) await ctx.close();
    await this.stop();
  }
}
