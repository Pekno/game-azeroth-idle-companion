import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';

/** Issue #418: every dropdown of the game's windows is the client's (ui/dropdown.ts), never the browser's <select>. The workshop (src/workshop*) is a dev tool and out of scope. */
function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : e.name.endsWith('.ts') ? [join(dir, e.name)] : []));
}

test('no module of src/ui builds or reads a native <select>', () => {
  const bad = files('src/ui').filter((f) => /<select|HTMLSelectElement/.test(readFileSync(f, 'utf8')));
  expect(bad, `native <select> left in: ${bad.join(', ')}`).toEqual([]);
});
