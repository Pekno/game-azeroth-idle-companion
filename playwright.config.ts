import { readFileSync } from 'node:fs';
import { defineConfig, devices } from '@playwright/test';

// The port the one game is served on: E2E_PORT, else this worktree's own (.worktree.json, npm run worktree:new), else 4173.
// Off 4173 a running server is never reused: it could be another worktree's build.
function e2ePort(): number {
  const env = Number(process.env.E2E_PORT);
  if (Number.isInteger(env) && env > 0) return env;
  try {
    const info = JSON.parse(readFileSync('.worktree.json', 'utf8')) as { e2ePort?: number };
    if (Number.isInteger(info.e2ePort)) return info.e2ePort as number;
  } catch {
    /* the main checkout has none */
  }
  return 4173;
}
const PORT = e2ePort();

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 240_000,
  expect: { timeout: 30_000 },
  fullyParallel: false,
  // On GitHub's runners a failed test is run once more: passing then, it is listed as flaky and the gate stays green (fanout.ts,
  // `flakyTests`). Never on a PC, where a red test is rerun by hand (the gate skill).
  retries: process.env.CI ? 1 : 0,
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${PORT}`,
    viewport: { width: 1280, height: 720 },
    screenshot: 'only-on-failure',
    // The actions, console and network of a failed test, without DOM snapshots or the screencast: every window is a
    // client frame of data-URL pictures re-rendered many times a second, and the full playthrough's ~2 300 actions made
    // a trace whose flush stalled the context's teardown past the test's timeout (2026-10-25).
    trace: { mode: 'retain-on-failure', snapshots: false, screenshots: false, sources: true },
  },
  webServer: {
    command: `npx vite build && npx vite preview --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI && PORT === 4173,
    timeout: 120_000,
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 720 } } }],
});
