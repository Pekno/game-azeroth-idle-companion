import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('the content', () => {
  it('no source file imports the raw exports in local/ (the game reads the committed JSON only)', () => {
    const files = (readdirSync('src', { recursive: true }) as string[]).filter((f) => /\.(ts|json)$/.test(f));
    for (const f of files) expect(readFileSync(join('src', f), 'utf8'), f).not.toMatch(/from\s+['"][^'"]*\blocal\//);
  });

  it('no source module imports the world or the client’s pictures: only main.ts and the workshop take their URL (the sheets’ timing too)', () => {
    const files = (readdirSync('src', { recursive: true }) as string[]).filter((f) => f.endsWith('.ts'));
    const seen: string[] = [];
    for (const f of files) {
      const src = readFileSync(join('src', f), 'utf8');
      for (const m of src.matchAll(/(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)['"]([^'"]*\b(?:world|client|timing|town)\.json[^'"]*)['"]/g)) {
        const file = f.replace(/\\/g, '/');
        seen.push(`${file} ${m[1]}`);
        expect(['main.ts', 'workshop.ts'], `${file} imports ${m[1]}`).toContain(file);
        expect(m[1], file).toMatch(/\?url$/);
      }
    }
    expect(seen.sort()).toEqual([
      'main.ts ./assets/client.json?url', 'main.ts ./assets/sheets/timing.json?url', 'main.ts ./assets/sheets/town.json?url', 'main.ts ./content/world.json?url',
      'workshop.ts ./assets/client.json?url', 'workshop.ts ./assets/sheets/timing.json?url', 'workshop.ts ./assets/sheets/town.json?url', 'workshop.ts ./content/world.json?url',
    ]);
  });

  it('only main.ts and the workshop import the sheets’ URL list (its globs would reach every importer)', () => {
    const files = (readdirSync('src', { recursive: true }) as string[]).filter((f) => f.endsWith('.ts'));
    const seen: string[] = [];
    for (const f of files) {
      const src = readFileSync(join('src', f), 'utf8');
      if (/(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)['"][^'"]*\bsheet-urls(?:\.ts)?['"]/.test(src)) seen.push(f.replace(/\\/g, '/'));
    }
    expect(seen.sort()).toEqual(['main.ts', 'workshop.ts']);
  });
});
