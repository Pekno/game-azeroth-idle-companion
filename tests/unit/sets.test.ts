import { describe, expect, it } from 'vitest';
import { CONTENT, cloneContent } from './helpers/content.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { fitsOwn } from '../../src/sim/guild-farm.ts';
import { classRoles } from '../../src/sim/hero.ts';
import { armorCap, armorRank, fitSlots, roleFit } from '../../src/sim/items.ts';
import { heroSet, heroWish } from '../../src/sim/sets.ts';
import type { ClassId } from '../../src/sim/types.ts';
import { dropsOf } from '../../src/sim/wishlist.ts';

/* The Dungeon Set's complements (heroWish) on the real world. */

const MAX = CONFIG.levels.max;
const classes = Object.keys(CONTENT.classes).filter((c) => CONTENT.classes[c as ClassId]?.hero) as ClassId[];
const specs = classes.flatMap((cls) => classRoles(CONTENT, cls).map((role) => ({ cls, role })));
const setIs = (cls: ClassId, role: (typeof specs)[number]['role'], name: string) => heroSet(CONTENT, cls, role)?.name.includes(name);

describe('heroWish', () => {
  it('the feral druid: Cadaverous kept but for strict swaps, head, shoulders and wrists complemented or empty, leather only', () => {
    const rows = specs.filter((s) => s.cls === 'Druide' && setIs(s.cls, s.role, 'Cadaverous'));
    expect(rows.length).toBeGreaterThan(0);
    for (const { cls, role } of rows) {
      const w = heroWish(CONTENT, cls, role);
      expect(w.kept.length + w.dropped.length).toBe(5);
      for (const pc of w.dropped) {
        const slot = fitSlots(CONTENT.items[pc.item], CONTENT, cls, MAX)[0];
        const x = w.extras.find((e) => e.slot === slot)!;
        expect(x.fit).toBeGreaterThan(roleFit(CONTENT.items[pc.item], CONTENT, cls, role, MAX));
      }
      for (const slot of ['head', 'shoulders', 'wrist'] as const) {
        const there = w.extras.some((e) => e.slot === slot) || w.empty.includes(slot);
        const inSet = [...w.kept, ...w.dropped].some((pc) => fitSlots(CONTENT.items[pc.item], CONTENT, cls, MAX)[0] === slot);
        expect(there || inSet).toBe(true);
      }
      for (const e of w.extras) {
        const it = CONTENT.items[e.item];
        if (armorRank(it.type) >= 0 && it.slot !== 'back') expect(armorRank(it.type)).toBe(armorCap(CONTENT, cls, MAX));
      }
    }
  });

  it('the holy paladin: a replaced Lightforge piece has a strictly better extra in its slot', () => {
    const rows = specs.filter((s) => s.cls === 'Paladin' && setIs(s.cls, s.role, 'Lightforge'));
    for (const { cls, role } of rows) {
      const w = heroWish(CONTENT, cls, role);
      for (const pc of w.dropped) {
        const slot = fitSlots(CONTENT.items[pc.item], CONTENT, cls, MAX)[0];
        const x = w.extras.find((e) => e.slot === slot);
        expect(x).toBeTruthy();
        expect(x!.fit).toBeGreaterThan(roleFit(CONTENT.items[pc.item], CONTENT, cls, role, MAX));
      }
    }
  });

  it('every pick is a blue or better of a dungeon the queue offers at 60, and none twice', () => {
    for (const { cls, role } of specs) {
      const w = heroWish(CONTENT, cls, role);
      const ids = [...w.kept.map((x) => x.item), ...w.extras.map((x) => x.item)];
      expect(new Set(ids).size).toBe(ids.length);
      for (const e of w.extras) {
        expect(['blue', 'purple']).toContain(CONTENT.items[e.item].quality);
        expect(dropsOf(CONTENT, e.item).some((x) => fitsOwn(x.dungeon, MAX))).toBe(true);
        expect(e.chance).toBeGreaterThan(0);
      }
    }
  });

  it('a tie keeps the set piece', () => {
    const spec = specs.find((s) => heroWish(CONTENT, s.cls, s.role).dropped.length)!;
    const { cls, role } = spec;
    const before = heroWish(CONTENT, cls, role);
    const pc = before.dropped[0];
    const slot = fitSlots(CONTENT.items[pc.item], CONTENT, cls, MAX)[0];
    const x = before.extras.find((e) => e.slot === slot)!;
    expect(x.fit).toBeGreaterThan(roleFit(CONTENT.items[pc.item], CONTENT, cls, role, MAX));
    // The piece takes the stats and type of the pool's best pick for its slot: the same fit, a tie, so the piece stays.
    const c = cloneContent();
    c.items[pc.item].stats = structuredClone(c.items[x.item].stats);
    c.items[pc.item].type = c.items[x.item].type;
    const w = heroWish(c, cls, role);
    expect(w.kept.some((k) => k.item === pc.item)).toBe(true);
    expect(w.dropped.some((k) => k.item === pc.item)).toBe(false);
  });
});

describe('the table', () => {
  it('prints one row per class x role', () => {
    const name = (id: string) => CONTENT.items[id]?.name ?? id;
    const rows = specs.map(({ cls, role }) => {
      const w = heroWish(CONTENT, cls, role);
      const total = w.kept.length + w.dropped.length;
      const ex = w.extras.map((e) => `${e.slot}: ${name(e.item)} (fit ${e.fit.toFixed(2)}, ${(e.chance * 100).toFixed(1)} %)`).join('; ');
      return `${cls}/${role} | ${w.set?.name ?? '-'} ${w.kept.length}/${total} | ${ex} | empty: ${w.empty.join(',') || '-'}`;
    });
    console.info(`\n${rows.join('\n')}`);
    expect(rows.length).toBeGreaterThan(0);
  });
});
