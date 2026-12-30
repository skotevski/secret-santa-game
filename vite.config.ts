import react from '@vitejs/plugin-react';
import { tsImport } from 'tsx/esm/api';
import { defineConfig } from 'vitest/config';

// Loaded this way because Vite's own loader will soon want file extensions in every import they reach.
const { writeGameLists } = (await tsImport('./scripts/games.ts', import.meta.url)) as typeof import('./scripts/games');
const { onlyPublicFiles, scopedName } = (await tsImport('./scripts/gameScreens.ts', import.meta.url)) as typeof import('./scripts/gameScreens');

export default defineConfig(() => {
  // Before every build, development server and test run, so they all see the same minigames.
  writeGameLists();
  return {
    plugins: [react(), onlyPublicFiles()],
    css: { modules: { generateScopedName: scopedName } },
    build: { outDir: 'dist/public', emptyOutDir: true },
    // Playwright specs in e2e/ run via `npm run test:e2e`, not Vitest.
    test: { include: ['tests/**/*.test.ts', 'src/minigames/*/**/*.test.ts', 'src/minigame-kit/template/*.test.ts'] },
  };
});
