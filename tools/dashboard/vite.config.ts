import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { dashboardApi } from './api.ts';

// A worktree has its own port (DASHBOARD_PORT, else its .worktree.json, else 5180).
function dashboardPort(): number {
  const env = Number(process.env.DASHBOARD_PORT);
  if (Number.isInteger(env) && env > 0) return env;
  try {
    const info = JSON.parse(readFileSync(fileURLToPath(new URL('../../.worktree.json', import.meta.url)), 'utf8')) as { dashboardPort?: number };
    if (Number.isInteger(info.dashboardPort)) return info.dashboardPort as number;
  } catch {
    /* the main checkout has none */
  }
  return 5180;
}

// The local dashboard (`npm run dashboard`): its own root, port and plugin, so the game's vite.config.ts and its
// build never see it. The page reads the pure sim modules (config, scale, levels) from the repo root.
export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  // Don't wipe the terminal of a session that has other servers going.
  clearScreen: false,
  // This machine only: the API runs node processes.
  server: { host: 'localhost', port: dashboardPort(), strictPort: true, fs: { allow: [fileURLToPath(new URL('../..', import.meta.url))] } },
  plugins: [dashboardApi()],
});
