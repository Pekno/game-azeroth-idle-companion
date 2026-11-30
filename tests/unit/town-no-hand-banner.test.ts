import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/* The Town's banners are the client's, baked as pieces, never painted in code (issue #131, data-and-rights.md). */
describe('inn-scene.ts', () => {
  it('paints no banner by hand', () => {
    const src = readFileSync('src/render/inn-scene.ts', 'utf8');
    expect(src).not.toMatch(/function banner\b/);
    expect(src).not.toMatch(/\bbanner\(/);
    expect(src).not.toContain('REGISTRAR_TRIM');
  });
});
