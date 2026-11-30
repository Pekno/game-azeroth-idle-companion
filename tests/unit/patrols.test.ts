import { describe, expect, it } from 'vitest';
import { cloneContent } from './helpers/content.ts';
import { validateContent } from '../../src/content/index.ts';
import type { DungeonDef, PatrolDef } from '../../src/content/types.ts';
import { CONFIG } from '../../src/sim/config.ts';

/* Real patrols (issue #37): the shared shape and its validation. */

const patrolFor = (d: DungeonDef): PatrolDef => {
  const pack = d.packs[0];
  const m = pack.mobs[0];
  return {
    name: 'Patroller',
    look: pack.look,
    level: pack.level,
    mobs: [{ id: m.id, loot: m.loot, n: 1 }],
    path: [
      { x: 10, y: 10, f: 0 },
      { x: 50, y: 40, f: 0 },
    ],
    near: [{ t: 'pack', ref: 0, yd: 4 }],
  };
};

const broken = (edit: (d: DungeonDef, p: PatrolDef) => void): string[] => {
  const c = cloneContent();
  const d = c.dungeons[0];
  const p = patrolFor(d);
  edit(d, p);
  d.patrols = [p];
  return validateContent(c);
};

describe('a dungeon patrol', () => {
  it('passes the validation when well formed', () => {
    expect(broken(() => {})).toEqual([]);
  });

  it('fails on a ref outside the packs, with its path', () => {
    const errs = broken((_d, p) => { p.near = [{ t: 'pack', ref: 9999, yd: 1 }]; });
    expect(errs.join('\n')).toMatch(/dungeons\[0\]\.patrols\[0\]\.near\[0\]\.ref/);
  });

  it('fails on a boss ref outside the bosses and a negative distance', () => {
    const errs = broken((d, p) => { p.near = [{ t: 'boss', ref: d.bosses.length, yd: -1 }]; }).join('\n');
    expect(errs).toMatch(/near\[0\]\.ref/);
    expect(errs).toMatch(/near\[0\]\.yd/);
  });

  it('fails on a one-point path', () => {
    expect(broken((_d, p) => { p.path = [p.path[0]]; }).join('\n')).toMatch(/dungeons\[0\]\.patrols\[0\]\.path/);
  });

  it('fails on a path point off the layout floors', () => {
    expect(broken((_d, p) => { p.path[1].f = 99; }).join('\n')).toMatch(/patrols\[0\]\.path\[1\]/);
  });

  it('fails on an unknown creature', () => {
    expect(broken((_d, p) => { p.mobs[0].id = 'no-such-creature'; }).join('\n')).toMatch(/patrols\[0\]\.mobs\[0\]\.id/);
  });
});

describe('the patrol reach', () => {
  it('is in yards, inside the import scan', () => {
    expect(CONFIG.dungeon.incidents.patrol.reach).toBe(10);
  });
});
