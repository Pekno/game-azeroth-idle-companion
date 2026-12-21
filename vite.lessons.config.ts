import { mergeConfig } from 'vite';
import base from './vite.config.ts';

// The dev server tests/e2e/lessons.spec.ts plays against while lessons are being written (playwright.lessons.config.ts): the
// game's own, with no hot reload, so a file saved by someone else never reloads a page a test is looking at.
export default mergeConfig(base, { server: { port: 5184, strictPort: true, hmr: false } });
