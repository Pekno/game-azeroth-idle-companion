import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FRAGMENT_ROOT, parseFragment, parseNotes, VAULT_REFUSAL } from '../../tools/workflow/lib.ts';

// The release fragments (release/next/<name>/…): each branch writes its own, the release script folds them into the
// changelog entry and the pull request. They are for the release script only: the game never shows them.
const folders = existsSync(FRAGMENT_ROOT) ? readdirSync(FRAGMENT_ROOT).filter((n) => statSync(join(FRAGMENT_ROOT, n)).isDirectory()) : [];

describe('release fragments', () => {
  it('holds nothing but fragment folders', () => {
    if (!existsSync(FRAGMENT_ROOT)) return;
    for (const n of readdirSync(FRAGMENT_ROOT)) expect(statSync(join(FRAGMENT_ROOT, n)).isDirectory(), `${FRAGMENT_ROOT}/${n}`).toBe(true);
  });

  for (const name of folders) {
    describe(name, () => {
      const dir = join(FRAGMENT_ROOT, name);

      it('has a changelog.md, and only the known files', () => {
        expect(existsSync(join(dir, 'changelog.md')), `${dir}/changelog.md`).toBe(true);
        expect(existsSync(join(dir, 'vault')), `${dir}/vault: ${VAULT_REFUSAL}`).toBe(false);
        const allowed = new Set(['changelog.md', 'notes.md']);
        for (const f of readdirSync(dir)) expect(allowed.has(f), `${dir}/${f}`).toBe(true);
      });

      it('has well-formed notes, if any: only the headings Summary, Decisions, Rejected, Open, Measured', () => {
        const file = join(dir, 'notes.md');
        if (existsSync(file)) expect(parseNotes(readFileSync(file, 'utf8')).errors).toEqual([]);
      });

      it('has a well-formed changelog: the allowed headings, non-empty items', () => {
        const text = readFileSync(join(dir, 'changelog.md'), 'utf8');
        expect(parseFragment(text).errors).toEqual([]);
      });

      it('names no version (the release script picks the number)', () => {
        const text = readFileSync(join(dir, 'changelog.md'), 'utf8');
        expect(text).not.toMatch(/\bv\d{2,3}\b/);
      });
    });
  }

  it('is never read by the game: nothing under src/ mentions release/next', () => {
    const files = (readdirSync('src', { recursive: true }) as string[]).filter((f) => /\.(ts|css|html)$/.test(f));
    for (const f of files) expect(readFileSync(join('src', f), 'utf8'), f).not.toMatch(/release[\\/]next/);
  });
});
