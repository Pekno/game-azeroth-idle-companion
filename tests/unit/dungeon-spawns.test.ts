import { describe, expect, it } from 'vitest';
import type { InstanceMaps } from '../../tools/dungeon-maps/floors.ts';
import { projectSpawns, type CreatureInfo } from '../../tools/dungeon-routes/spawns.ts';
import { dotsNear, entriesAt, entrySets, tipLines, usesOf, type MobDot } from '../../src/workshop/dungeon-dots.ts';
import { CONTENT } from './helpers/content.ts';

/*
 * The Dungeons tab's monster dots: the projection of the dump's spawns on a layout (tools/dungeon-routes/spawns.ts, as the
 * importer's `spot()` places a point) and the tab's pure part (src/workshop/dungeon-dots.ts).
 */

// Two floors side by side in x: the first covers x 0..100, the second x 100..200, both y 0..100.
const maps: InstanceMaps = {
  floors: [
    { uiMap: 11, name: 'Up', n: 1, region: [0, 0, -50, 100, 100, 50], rows: [{ group: 0, region: [0, 0, -50, 100, 100, 50] }] },
    { uiMap: 12, name: 'Down', n: 2, region: [100, 0, -50, 200, 100, 50], rows: [{ group: 0, region: [100, 0, -50, 200, 100, 50] }] },
  ],
  groups: [],
};
const info: Record<number, CreatureInfo> = { 1: { name: 'Rat', minLevel: 5, maxLevel: 6, rank: 0 }, 2: { name: 'Chief', minLevel: 9, maxLevel: 9, rank: 3 } };
const creature = (e: number) => info[e];

describe('the monsters’ projection', () => {
  const spawns = [
    { guid: 1, entry: 1, x: 100, y: 100, z: 0 }, // the first floor's top left corner
    { guid: 2, entry: 2, x: 50, y: 50, z: 0 }, // its middle
    { guid: 3, entry: 1, x: 150, y: 0, z: 0 }, // the second floor, its far side (x clamped to the edge)
    { guid: 4, entry: 99, x: 50, y: 50, z: 0 }, // no such creature: dropped
  ];

  it('puts each spawn on its floor in the layout’s frame, EDGE from the border, rounded to 0.1', () => {
    const dots = projectSpawns(spawns, maps, [{ map: 11 }, { map: 12 }], creature);
    expect(dots.map((d) => [d.guid, d.f, d.x, d.y])).toEqual([[1, 0, 1, 1], [2, 0, 150, 100], [3, 1, 299, 100]]);
    expect(dots[1]).toMatchObject({ entry: 2, name: 'Chief', minLevel: 9, maxLevel: 9, rank: 3 });
  });

  it('indexes the layout’s floors, dropping a spawn on a floor the layout leaves out', () => {
    const dots = projectSpawns(spawns, maps, [{ map: 12 }], creature);
    expect(dots.map((d) => [d.guid, d.f])).toEqual([[3, 0]]);
  });

  it('puts every spawn on the wing’s own floor when the config names one, or on its floor by height', () => {
    const dots = projectSpawns(spawns, maps, [{ map: 11 }, { map: 12 }], creature, () => 1);
    expect(dots.every((d) => d.f === 1)).toBe(true);
    expect(dots).toHaveLength(3);
    const byZ = projectSpawns(spawns.map((s, i) => ({ ...s, z: i * 10 })), maps, [{ map: 11 }, { map: 12 }], creature, (p) => (p.z < 15 ? 0 : 1));
    expect(byZ.map((d) => [d.guid, d.f])).toEqual([[1, 0], [2, 0], [3, 1]]);
  });
});

describe('the dots of the tab', () => {
  const dj = CONTENT.dungeons.find((d) => d.id === 'dungeon:36')!;
  const L = dj.layout;
  const boss = dj.bosses[0];
  const pack = dj.packs[0];
  const dot = (entry: number, x: number, y: number, f = 0): MobDot => ({ guid: entry * 10 + x, entry, x, y, f, name: `n${entry}`, minLevel: 3, maxLevel: 4, rank: 0 });

  it('names which pack or boss uses an entry, with its stop number', () => {
    const e = Number(boss.id.slice(4));
    expect(usesOf(dj, L, e).join()).toMatch(/^boss at stop \d+: /);
    const p = Number(pack.mobs[0].id.slice(4));
    expect(usesOf(dj, L, p).some((u) => u.startsWith('pack at stop') && u.includes(pack.name))).toBe(true);
    expect(usesOf(dj, L, 1)).toEqual([]);
  });

  it('knows the entries of a stop and the dungeon’s boss and pack entries', () => {
    const sets = entrySets(dj);
    expect(sets.boss.has(boss.id)).toBe(true);
    expect(sets.pack.has(pack.mobs[0].id)).toBe(true);
    const node = L.route.findIndex((n) => n.t === 'boss' && n.ref === 0);
    expect([...entriesAt(dj, L, node)]).toEqual([boss.id]);
    expect(entriesAt(dj, L, 0).size).toBe(0);
  });

  it('finds the dots near a point on a floor, nearest first, and lists up to 8 then « +n more »', () => {
    const near = [dot(1, 10, 10), dot(2, 10.5, 10), dot(3, 40, 40), dot(4, 10, 10, 1)];
    expect(dotsNear(near, 0, 10 * 3, 10 * 3, 3, 4).map((d) => d.entry)).toEqual([1, 2]);
    expect(dotsNear(near, 1, 30, 30, 3, 4).map((d) => d.entry)).toEqual([4]);
    const many = Array.from({ length: 11 }, (_, i) => dot(100 + i, 10, 10));
    const lines = tipLines(dj, L, many);
    expect(lines).toHaveLength(9);
    expect(lines[8]).toBe('+3 more');
    expect(lines[0]).toBe('n100 · level 3-4 · npc:100');
  });
});
