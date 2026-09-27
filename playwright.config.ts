import { defineConfig, devices } from '@playwright/test';
import fs from 'node:fs';

// E2E_PORT lets several checkouts run the browser tests at the same time.
const PORT = Number(process.env.E2E_PORT ?? 4173);
// Use the preinstalled Chromium when Playwright's own download is not present.
const localChromium = '/opt/pw-browsers/chromium-1194/chrome-linux/chrome';

export default defineConfig({
  testDir: './e2e',
  timeout: 180_000,
  workers: 1,
  fullyParallel: false,
  reporter: [['list']],
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    ...devices['Desktop Chrome'],
    launchOptions: fs.existsSync(localChromium) && process.env.PW_USE_BUNDLED !== '1' ? { executablePath: localChromium } : {},
    trace: 'retain-on-failure',
    // Board hops and dice spins are display-only; skip them so tests don't wait on animations.
    reducedMotion: 'reduce',
  },
  webServer: {
    command: `npm run build && node dist/server.js --port ${PORT} --address 127.0.0.1`,
    url: `http://127.0.0.1:${PORT}/`,
    reuseExistingServer: false,
    timeout: 120_000,
    // FRESH so leftover journals from a previous e2e run never leak into a fresh test run; every
    // test resets its own room anyway via /__test/reset.
    env: { HOST_KEY: 'e2e-host', ENABLE_TEST_API: '1', DATA_DIR: '.data-e2e', FRESH: '1' },
  },
});
