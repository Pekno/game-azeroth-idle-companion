import { describe, expect, it } from 'vitest';
import { cloneContent } from './helpers/content.ts';
import { dungeonById } from '../../src/content/index.ts';
import { comingIdsOf } from '../../src/render/arena.ts';
import { creatureOf } from '../../src/content/index.ts';
import type { PatrolDef } from '../../src/content/types.ts';

/* A joining patrol is drawn as its own creatures (src/render/arena.ts: `comingIds`): each kind n times, in its own display. */

describe('the arena draws a joining patrol from its own creatures', () => {
  it('lists each kind n times, from the patrol and not from the pack', () => {
    const content = cloneContent();
    const d = dungeonById(content, 'dungeon:36');
    const ids = [...new Set(d.packs.flatMap((p) => p.mobs.map((m) => m.id)))].slice(0, 4);
    expect(ids.length).toBeGreaterThanOrEqual(2);
    const def: PatrolDef = {
      name: 'Patrol', look: d.packs[0].look, level: 20,
      mobs: ids.map((id, k) => ({ id, loot: d.packs[0].mobs[0].loot, n: k + 1 })),
      path: [{ x: 1, y: 1, f: 0 }, { x: 5, y: 5, f: 0 }], near: [],
    };
    const coming = comingIdsOf(def);
    expect(coming.length).toBe(def.mobs.reduce((s, m) => s + m.n, 0));
    for (const m of def.mobs) expect(coming.filter((x) => x === m.id).length).toBe(m.n);
    // Each one wears its own creature's display, not the pack's.
    for (const id of coming) expect(creatureOf(content, id).display).toBeTruthy();
  });
});
