import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SCOPE, matches } from '../../tools/workflow/scope.ts';

const ROOT = resolve(import.meta.dirname, '..', '..');
const STYLES = join(ROOT, 'src', 'styles');
const MAIN = join(STYLES, 'main');

const imports = [...readFileSync(join(STYLES, 'main.css'), 'utf8').matchAll(/@import\s+(?:url\()?['"]([^'"]+)['"]/g)].map((m) => m[1]);

const walk = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]));
const slices = walk(MAIN)
  .filter((f) => f.endsWith('.css'))
  .map((f) => relative(ROOT, f).replace(/\\/g, '/'));

describe('styles: main.css and its slices', () => {
  it('imports only files that exist', () => {
    const missing = imports.filter((p) => !walk(STYLES).some((f) => relative(STYLES, f).replace(/\\/g, '/') === p.replace(/^\.\//, '')));
    expect(missing).toEqual([]);
  });

  it('imports every slice under main/ exactly once', () => {
    const resolved = imports.map((p) => `src/styles/${p.replace(/^\.\//, '')}`);
    const dupes = resolved.filter((p, i) => resolved.indexOf(p) !== i);
    expect(dupes).toEqual([]);
    expect(slices.filter((s) => !resolved.includes(s))).toEqual([]);
    expect(resolved.filter((p) => p.startsWith('src/styles/main/') && !slices.includes(p))).toEqual([]);
  });

  it('leaves no slice directly in main/', () => {
    expect(slices.filter((s) => s.split('/').length === 4)).toEqual([]);
  });

  it('gives every slice a scope rule, so the gate never runs less for it', () => {
    const unmapped = slices.filter((s) => !SCOPE.some((r) => r.paths.some((p) => matches(s, p))));
    expect(unmapped).toEqual([]);
  });
});
