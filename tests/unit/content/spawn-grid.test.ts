import { describe, expect, it } from 'vitest';
import { CAMP_RADIUS, clusterSpots, MAX_CAMPS } from '../../../src/content/camps.ts';
import type { ZoneDef } from '../../../src/content/types.ts';
import { buildContent, validateContent } from '../../../src/content/index.ts';
import { poolsOf, writeGrid, type GridPoint } from '../../../tools/import-cmangos/spawn-grid.ts';
import { BASE, CONTENT, WORLD, cloneContent } from '../helpers/content.ts';

/*
 * The spawn grid (issue #497, docs/content/quest-places.md): the exact points of every zone's monsters and nodes, as the world holds them; the camps
 * (`MobDef.at`, `NodeDef.at`) the sim walks to are derived from them when the content is built. On the real world: the shape and the totals, a pooled node and a
 * point with two possible monsters read from the dump, the derived camps against the clusters of the points, the world's file with no `at`, and the validator's refusals.
 */

type Rows = NonNullable<ZoneDef['spawns']>;
const zones = CONTENT.zones;
const zone = (id: string): ZoneDef => zones.find((z) => z.id === id)!;
const rawZones = (WORLD as { zones: ZoneDef[] }).zones;
const pointsOf = (row: number[]): Array<[number, number]> => Array.from({ length: (row.length - 5) / 2 }, (_, i) => [row[5 + 2 * i], row[6 + 2 * i]]);

describe('the spawn grid of the world', () => {
  it('gives each of the 39 zones its monsters\' and nodes\' points in whole yards, and no camp is written to the file', () => {
    expect(rawZones).toHaveLength(39);
    let mobs = 0;
    let nodes = 0;
    for (const z of rawZones) {
      expect(z.spawns, z.name).toBeDefined();
      for (const m of z.mobs) expect(m.at, `${z.name} ${m.name}`).toBeUndefined();
      for (const n of z.nodes) expect(n.at, `${z.name} ${n.name}`).toBeUndefined();
      for (const r of z.spawns!.mobs) mobs += pointsOf(r).length;
      for (const r of z.spawns!.nodes) nodes += pointsOf(r).length;
      for (const r of [...z.spawns!.mobs, ...z.spawns!.nodes]) expect(r.every((n, i) => i === 2 || Number.isInteger(n)), z.name).toBe(true);
    }
    // One entry a point: a point of two possible monsters is written once (43,246 before the grid counted it for each of them).
    expect(mobs).toBe(41224);
    expect(nodes).toBe(17439);
  });

  it('keeps its rows in one order, so a rebuild is the same file byte for byte', () => {
    for (const z of rawZones) {
      for (const rows of [z.spawns!.mobs, z.spawns!.nodes]) {
        for (let i = 1; i < rows.length; i++) {
          const [a, b] = [rows[i - 1], rows[i]];
          expect(a[0] - b[0] || a[1] - b[1] || a[2] - b[2] || a[3] - b[3] || a[4] - b[4], `${z.name} row ${i}`).toBeLessThanOrEqual(0);
        }
        for (const r of rows) {
          const p = pointsOf(r);
          for (let i = 1; i < p.length; i++) expect(p[i - 1][0] - p[i][0] || p[i - 1][1] - p[i][1]).toBeLessThanOrEqual(0);
        }
      }
    }
  });

  it('writes a point where two monsters may spawn once, with both and their chances: Elwynn\'s Riverpaw Runt or Outrunner, half each', () => {
    const z = zone('zone:12');
    const set = z.spawns!.sets![0];
    expect(set.map(([who, chance]) => [z.mobs[who].id, chance])).toEqual([['npc:97@12', 0.5], ['npc:478@12', 0.5]]);
    expect(z.spawns!.mobs.some((r) => r[0] === -1)).toBe(true);
    // Both monsters stand at its points: the derived camps hold them.
    const first = z.spawns!.mobs.find((r) => r[0] === -1)!;
    const [px, py] = pointsOf(first)[0];
    for (const [who] of set) expect(z.mobs[who].at!.some(([x, y, r]) => Math.hypot(x - px, y - py) <= r + 1), z.mobs[who].name).toBe(true);
    expect(rawZones.reduce((s, q) => s + (q.spawns!.sets?.length ?? 0), 0)).toBe(102);
  });

  it('carries a pooled node with its respawn and its chain of pools: Elwynn\'s copper vein at (-10175, -700), up one at a time under a mother pool of one', () => {
    const z = zone('zone:12');
    const i = z.nodes.findIndex((n) => n.id === 'node:1731@12');
    const row = z.spawns!.nodes.find((r) => r[0] === i && pointsOf(r).some(([x, y]) => x === -10175 && y === -700))!;
    expect(row.slice(3, 5)).toEqual([300, 300]);
    const pool = z.spawns!.pools![row[1]];
    expect(pool[0]).toBe(1);
    expect(z.spawns!.pools![pool[1]]).toEqual([1, -1, 0]);
    // Most node points are pooled; the creatures' rarely.
    const pooled = (rows: number[][]) => rows.filter((r) => r[1] >= 0).reduce((s, r) => s + pointsOf(r).length, 0);
    expect(rawZones.reduce((s, q) => s + pooled(q.spawns!.nodes), 0)).toBe(16997);
    expect(rawZones.reduce((s, q) => s + pooled(q.spawns!.mobs), 0)).toBe(1481);
  });

  it('carries each pooled point\'s own chance in its pool as the dump stores it, and the pools\' chances in their mothers (none given in the dump)', () => {
    // 4,065 node points have an explicit member chance (the dump's float: a sixth is 16.6667), no monster point has one, and none is outside a pool.
    const chances = (rows: number[][]) => rows.filter((r) => r[2] > 0);
    const n = (rows: number[][]) => rows.reduce((s, r) => s + pointsOf(r).length, 0);
    expect(rawZones.reduce((s, q) => s + n(chances(q.spawns!.nodes)), 0)).toBe(4065);
    expect(rawZones.reduce((s, q) => s + n(chances(q.spawns!.mobs)), 0)).toBe(0);
    for (const q of rawZones) for (const r of [...q.spawns!.mobs, ...q.spawns!.nodes]) if (r[2] > 0) expect(r[1], q.name).toBeGreaterThanOrEqual(0);
    // The pool_pool table's 2,986 rows all give 0: the field is carried, and zero everywhere.
    expect(rawZones.flatMap((q) => q.spawns!.pools ?? []).every((p) => p[2] === 0)).toBe(true);
    const z = zone('zone:12');
    const row = z.spawns!.nodes.find((r) => r[2] > 0)!;
    expect(z.nodes[row[0]].id).toBe('node:1731@12');
    expect(row[2]).toBe(16.6667);
  });

  it('derives the camps of each monster and node as the clusters of its points (and of the sets it is one of the alternatives of)', () => {
    let placed = 0;
    for (const z of zones) {
      const sp = z.spawns!;
      const mine = (rows: number[][], i: number, sets: boolean) =>
        rows.flatMap((r) => (r[0] === i || (sets && r[0] < 0 && sp.sets![-r[0] - 1].some(([w]) => w === i)) ? pointsOf(r) : []));
      z.mobs.forEach((m, i) => {
        const pts = mine(sp.mobs, i, true);
        expect(m.at, `${z.name} ${m.name}`).toEqual(pts.length ? clusterSpots(pts, CAMP_RADIUS, MAX_CAMPS) : undefined);
        if (m.at) placed++;
      });
      z.nodes.forEach((n, i) => {
        const pts = mine(sp.nodes, i, false);
        expect(n.at, `${z.name} ${n.name}`).toEqual(pts.length ? clusterSpots(pts, CAMP_RADIUS, MAX_CAMPS) : undefined);
        if (n.at) placed++;
      });
    }
    expect(placed).toBe(2586 + 340);
  });

  it('derives them in the built content only, leaving the world it was given as it is', () => {
    const before = JSON.stringify(rawZones[0]);
    const built = buildContent(BASE, WORLD) as { zones: ZoneDef[] };
    expect(built.zones[0].mobs.some((m) => m.at)).toBe(true);
    expect(JSON.stringify(rawZones[0])).toBe(before);
  });
});

describe('writing the grid', () => {
  const book = { limit: (k: string) => ({ 'pool:1': 2, 'pool:2': 1 })[k as 'pool:1' | 'pool:2'] ?? 0, parent: (k: string) => (k === 'pool:1' ? 'pool:2' : null), chance: (k: string) => (k === 'pool:1' ? 25 : 0) };
  const pt = (x: number, who: Array<[number, number]>, pool: string | null, respawn: [number, number] = [60, 60], chance = 0): GridPoint => ({ x, y: 0, who, respawn, pool, chance });

  it('packs points that share who, pool, chance and respawn into one row, sorted, with the pools, their mothers and their chances in them', () => {
    const out = writeGrid([pt(9, [[1, 1]], 'pool:1'), pt(3, [[1, 1]], 'pool:1'), pt(5, [[0, 1]], null), pt(7, [[0, 0.25], [1, 0.75]], null)], [pt(1, [[0, 1]], 'pool:2', [10, 20])], book, 'z');
    expect(out.pools).toEqual([[2, 1, 25], [1, -1, 0]]);
    expect(out.sets).toEqual([[[0, 0.25], [1, 0.75]]]);
    expect(out.mobs).toEqual([[-1, -1, 0, 60, 60, 7, 0], [0, -1, 0, 60, 60, 5, 0], [1, 0, 0, 60, 60, 3, 0, 9, 0]]);
    expect(out.nodes).toEqual([[0, 1, 0, 10, 20, 1, 0]]);
  });

  it('keeps points of one pool with different chances in different rows, the lower chance first', () => {
    const out = writeGrid([], [pt(1, [[0, 1]], 'pool:2', [60, 60], 33.3333), pt(2, [[0, 1]], 'pool:2', [60, 60], 0), pt(3, [[0, 1]], 'pool:2', [60, 60], 33.3333)], book, 'z');
    expect(out.nodes).toEqual([[0, 0, 0, 60, 60, 2, 0], [0, 0, 33.3333, 60, 60, 1, 0, 3, 0]]);
  });

  it('refuses a cycle of mother pools and a node point with several possible nodes', () => {
    expect(() => poolsOf([pt(0, [[0, 1]], 'pool:1')], { limit: () => 0, parent: () => 'pool:1', chance: () => 0 }, 'z')).toThrow(/deeper than 8/);
    expect(() => writeGrid([], [pt(0, [[0, 0.5], [1, 0.5]], null)], book, 'z')).toThrow(/several possible nodes/);
  });
});

describe('the spawn grid\'s validation', () => {
  const broken = (edit: (s: Rows, z: ZoneDef) => void): string[] => {
    const c = cloneContent();
    const z = c.zones.find((q) => q.id === 'zone:12')!;
    edit(z.spawns!, z);
    return validateContent(c).filter((e) => e.includes('.spawns'));
  };

  it('accepts the real world', () => {
    expect(validateContent(CONTENT).filter((e) => e.includes('.spawns'))).toEqual([]);
  });

  it('names a point outside its zone, a monster or a set that does not resolve, and a number that is not whole', () => {
    const i = zones.findIndex((z) => z.id === 'zone:12');
    expect(broken((s) => void (s.mobs[0][5] = 5))).toEqual([expect.stringContaining(`zones[${i}].spawns.mobs[0]: the point (5, `)]);
    expect(broken((s, z) => void (s.mobs[0][0] = z.mobs.length))).toEqual([expect.stringContaining('mobs[0]: who ')]);
    expect(broken((s) => void (s.mobs[0][0] = -1000))).toEqual([expect.stringContaining('neither a monster of the zone')]);
    expect(broken((s, z) => void (s.nodes[0][0] = z.nodes.length))).toEqual([expect.stringContaining('nodes[0]: who ')]);
    expect(broken((s) => void (s.mobs[1][5] = 1.5))).toEqual([expect.stringContaining('mobs[1]: expected [who, pool')]);
    expect(broken((s) => void s.mobs[1].pop())).toEqual([expect.stringContaining('mobs[1]: expected [who, pool')]);
  });

  it('names a respawn that runs backwards, a chance outside (0, 1], a pool that does not resolve and a cycle of mother pools', () => {
    expect(broken((s) => void ([s.mobs[0][3], s.mobs[0][4]] = [90, 60]))).toEqual([expect.stringContaining('the respawn 90..60')]);
    expect(broken((s) => void (s.sets![0][0][1] = 0))).toEqual([expect.stringContaining('sets[0][0]: expected [index of a monster of the zone, chance in (0, 1]]')]);
    expect(broken((s) => void (s.sets![0][0][1] = 1.5))).toEqual([expect.stringContaining('sets[0][0]')]);
    expect(broken((s) => void (s.nodes[0][1] = s.pools!.length))).toEqual([expect.stringContaining('nodes[0]: pool ')]);
    expect(broken((s) => void (s.pools![0] = [1, 1, 0], s.pools![1] = [1, 0, 0]))).toEqual([expect.stringContaining('pools[0]: the chain of mother pools has a cycle'), expect.stringContaining('pools[1]: the chain of mother pools has a cycle')]);
    expect(broken((s) => void (s.pools![0] = [1, 0, 0]))).toEqual([expect.stringContaining('pools[0]: expected [limit >= 0')]);
  });

  it('names a chance outside 0 to 100, a chance on a point in no pool and one on a pool with no mother', () => {
    const free = (s: Rows) => s.mobs.findIndex((r) => r[1] === -1);
    const pooled = (s: Rows) => s.nodes.findIndex((r) => r[1] >= 0);
    expect(broken((s) => void (s.nodes[pooled(s)][2] = 101))).toEqual([expect.stringContaining('the chance 101 is not a percent')]);
    expect(broken((s) => void (s.nodes[pooled(s)][2] = -1))).toEqual([expect.stringContaining('the chance -1 is not a percent')]);
    expect(broken((s) => void (s.mobs[free(s)][2] = 20))).toEqual([expect.stringContaining('not 0 for a point in no pool')]);
    expect(broken((s) => void (s.nodes[pooled(s)][2] = 16.6667))).toEqual([]);
    expect(broken((s) => void (s.pools![s.pools!.findIndex((p) => p[1] === -1)][2] = 5))).toEqual([expect.stringContaining('not 0 for a pool with no mother')]);
    expect(broken((s) => void (s.pools![s.pools!.findIndex((p) => p[1] !== -1)][2] = 101))).toEqual([expect.stringContaining('is not a percent in [0, 100]')]);
  });
});
