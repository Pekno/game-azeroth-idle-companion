import { defineConfig } from '@playwright/test';
import base from './playwright.config.ts';

// tests/e2e/lessons.spec.ts against a dev server already running (`npx vite --config vite.lessons.config.ts`, port 5184): no
// build, the source as it is on disk. For writing lessons; the gate plays the spec on the built game like any other.
export default defineConfig({ ...base, workers: 1, use: { ...base.use, baseURL: 'http://localhost:5184' }, webServer: undefined });
