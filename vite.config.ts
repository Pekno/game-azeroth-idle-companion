import { execSync } from 'node:child_process';
import { defineConfig } from 'vitest/config';
import { bakeApi } from './tools/bake-models/api.ts';
import { dungeonRoutesApi } from './tools/dungeon-routes/api.ts';
import { handPointsApi } from './tools/hand-points/api.ts';
import { GAME_VERSION } from './src/ui/changelog.ts';

/** The baked sheets (src/assets/sheets/), by their path (Windows or not). */
const isSheet = (file: string): boolean => /(?:^|[\/])assets[\/]sheets[\/]/.test(file);

/** The commit built: git's (the deploy checks out the promoted tag), else GitHub's; 'dev' without either. */
function commit(): string {
  try {
    return execSync('git rev-parse --short=7 HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
  } catch {
    return process.env.GITHUB_SHA?.slice(0, 7) ?? 'dev';
  }
}

export default defineConfig({
  // Relative asset paths: the build can be served from any static host or subfolder.
  base: './',
  // The game's version (the top entry of src/ui/changelog.ts), the commit and the day (UTC), for the login, the Game Menu and
  // the notes (src/ui/version.ts, src/env.d.ts).
  define: {
    __GAME_VERSION__: JSON.stringify(GAME_VERSION),
    __GAME_COMMIT__: JSON.stringify(commit()),
    __GAME_BUILT__: JSON.stringify(new Date().toISOString().slice(0, 10)),
  },
  // The workshop's bake, dungeon routes and hand points APIs, dev server only.
  plugins: [bakeApi(), dungeonRoutesApi(), handPointsApi()],
  // local/ holds gigabytes of exports and raw inputs: nothing there is worth watching.
  server: { watch: { ignored: ['**/local/**'] } },
  build: {
    target: 'es2022',
    // Vite inlines every file under 4 KB as a data URL, and most baked sheets are 2-5 KB: the sheets stay files.
    assetsInlineLimit: (file) => (isSheet(file) ? false : undefined),
    rollupOptions: {
      input: { main: 'index.html', prototype: 'prototype/index.html', workshop: 'workshop.html' },
      output: {
        // Hash-only names for the sheets: no accented letters (`elfe-de-la-nuit.Prêtre.f.png`) in the URLs.
        assetFileNames: (info) => (info.originalFileNames?.some(isSheet) ? 'assets/[hash][extname]' : 'assets/[name]-[hash][extname]'),
      },
    },
  },
  test: {
    include: ['tests/unit/**/*.test.ts'],
    environment: 'node',
    // The tests that validate several copies of the 14 MB world take 3 to 4 s each on a quiet machine: Vitest's 5 s default
    // fails them whenever the cores are busy (other worktrees' runs, the files loading the world in parallel).
    testTimeout: 20_000,
    // A worker a core, not a thread (Vitest's default is the threads less one: 15 on 8 cores): the suite is CPU-bound,
    // so it takes as long either way (82 s and 84 s, 2026-11-14), but with a worker a thread each long simulation ran
    // twice as slow as with one a core, and three times as slow as alone: the limits above became coin tosses (#141).
    maxWorkers: '50%',
  },
});
