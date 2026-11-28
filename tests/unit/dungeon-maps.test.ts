import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { assignFloors, type Floor, type Region } from '../../tools/dungeon-maps/floors.ts';
import { CONTENT } from './helpers/content.ts';

/*
 * The dungeons' and raids' floor pictures (src/assets/dungeon-maps/<UiMap>.webp, 1002×668): every floor the world's
 * layouts name has its file, (the map's fog, which needs no world, is in dungeon-map-fog.test.ts).
 */

const DIR = join('src', 'assets', 'dungeon-maps');

/** A WebP's size from its header (lossy VP8, lossless VP8L or extended VP8X). */
function webpSize(file: string): { w: number; h: number } {
  const b = readFileSync(file);
  expect(b.toString('ascii', 0, 4), file).toBe('RIFF');
  expect(b.toString('ascii', 8, 12), file).toBe('WEBP');
  const kind = b.toString('ascii', 12, 16);
  if (kind === 'VP8X') return { w: 1 + b.readUIntLE(24, 3), h: 1 + b.readUIntLE(27, 3) };
  if (kind === 'VP8L') {
    const v = b.readUInt32LE(21);
    return { w: 1 + (v & 0x3fff), h: 1 + ((v >> 14) & 0x3fff) };
  }
  return { w: b.readUInt16LE(26) & 0x3fff, h: b.readUInt16LE(28) & 0x3fff };
}

const layouts = [...CONTENT.dungeons, ...CONTENT.raids].map((d) => ({ id: d.id, floors: d.layout.floors }));

describe('the floor pictures', () => {
  it('every floor a layout names has its picture, 1002×668', () => {
    const maps = new Set(layouts.flatMap((l) => l.floors.map((f) => f.map)));
    expect(maps.size).toBeGreaterThan(20);
    for (const m of maps) {
      const file = join(DIR, `${m}.webp`);
      expect(existsSync(file), `${file} is missing`).toBe(true);
      expect(webpSize(file), file).toEqual({ w: 1002, h: 668 });
    }
  });

  it('every layout has at least one floor, every point on a floor of its own layout', () => {
    for (const l of layouts) {
      const d = [...CONTENT.dungeons, ...CONTENT.raids].find((x) => x.id === l.id)!;
      expect(l.floors.length, l.id).toBeGreaterThan(0);
      const pts = [...d.layout.route, d.layout.graveyard];
      for (const p of pts) expect(p.f >= 0 && p.f < l.floors.length, `${l.id} point on floor ${p.f}`).toBe(true);
    }
  });

  it('the Temple of Ahn’Qiraj has its three floors, The Temple Gates with Skeram', () => {
    const aq = CONTENT.raids.find((r) => r.id === 'raid:531')!;
    expect(aq.layout.floors.map((f) => f.map)).toEqual([319, 320, 321]);
  });
});

describe('a point’s floor', () => {
  const box = (x0: number, x1: number, z0 = -100, z1 = 100): Region => [x0, 0, z0, x1, 100, z1];
  const floor = (uiMap: number, groups: number[], unplaced?: boolean): Floor => ({
    uiMap,
    name: String(uiMap),
    n: uiMap,
    region: box(0, 100),
    rows: groups.map((group) => ({ group, region: box(0, 100) })),
    ...(unplaced ? { unplaced } : {}),
  });
  // Group 1 (floor A) holds everything; group 2 (floor B) the left half; group 3 (no floor) a corner inside group 2.
  const groups = [
    { id: 1, box: box(0, 100) },
    { id: 2, box: box(0, 50) },
    { id: 3, box: box(0, 10) },
  ];
  const pts = [
    { x: 80, y: 50, z: 0 }, // group 1 alone
    { x: 30, y: 50, z: 0 }, // groups 2 and 1: the smallest, 2
    { x: 5, y: 50, z: 0 }, // group 3 (no floor), inside 2
  ];

  it('takes the smallest group a floor names, past a group no floor names', () => {
    expect(assignFloors(pts, { floors: [floor(1, [1]), floor(2, [2])], groups })).toEqual([0, 1, 1]);
  });

  it('sends a group no floor names to the instance’s unplaced floor when it has one', () => {
    expect(assignFloors(pts, { floors: [floor(1, [1]), floor(2, [2]), floor(9, [], true)], groups })).toEqual([0, 1, 2]);
  });
});
