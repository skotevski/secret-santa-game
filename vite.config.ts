import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  build: { outDir: 'dist/public', emptyOutDir: true },
  // Playwright specs in e2e/ run via `npm run test:e2e`, not Vitest.
  test: { include: ['tests/**/*.test.ts'] },
});
