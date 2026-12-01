import { describe, expect, it } from 'vitest';
import { checkEntry, composeLayout, frameToWorld, packKinds, packLead, stepPacks, type Region, type RouteEntry, type TrashSpawn } from '../../src/content/route-steps.ts';
import { fromPicture } from '../../tools/dungeon-maps/floors.ts';

/* A hand-authored route's steps (issue #231): what each pulls, who wins a spawn two reach, add and drop, the layout they make. */

// Two floors of 300 x 200 yards (1 yard a unit across and down), at x 0..200 / y 0..300 in the world.
const R: Region = [0, 0, 0, 200, 300, 0];
const regions = [R, R];
// A spawn at world (wx, wy): across = y falling, down = x falling, so frame (cx, cy) = (300 - wy, 200 - wx).
const spawn = (guid: number, cx: number, cy: number, f = 0, entry = 1, share = 1): TrashSpawn => ({ guid, entry, share, wx: 200 - cy, wy: 300 - cx, f });
const pt = (k: 'start' | 'boss' | 'step' | 'chest', x: number, y: number, f = 0, extra: Record<string, unknown> = {}) => ({ k, x, y, f, ...extra }) as RouteEntry['route'][number];
const base = (route: RouteEntry['route']): RouteEntry => ({ route, graveyard: { x: 5, y: 5, f: 0 } });

describe('a real patroller (issue #37)', () => {
  const trash = [spawn(1, 100, 100), { ...spawn(2, 104, 100), patrol: true as const }, spawn(3, 200, 100)];
  const route = (extra: Record<string, unknown> = {}) => base([pt('start', 10, 10), pt('step', 100, 100, 0, extra), pt('boss', 200, 100, 0, { entry: 9 }), pt('chest', 210, 100)]);

  it('is not pulled by a step radius, and is not left out either', () => {
    const r = stepPacks(route(), trash, regions, 10);
    expect(r.per.get(1)).toEqual([1]);
    expect(r.owner.has(2)).toBe(false);
    expect(r.left).toEqual([3]);
  });

  it('is not pulled by an add', () => {
    const r = stepPacks(route({ add: [2] }), trash, regions, 10);
    expect(r.per.get(1)).toEqual([1]);
    expect(r.owner.has(2)).toBe(false);
  });

  it('keeps its guid valid in add and drop', () => {
    const e = route({ add: [2], drop: [2] });
    expect(checkEntry(e, [9], 1, new Set([1, 2, 3]))).toEqual([]);
  });
});

describe('what a step pulls', () => {
  const trash = [spawn(1, 100, 100), spawn(2, 108, 100), spawn(3, 130, 100), spawn(4, 100, 100, 1), spawn(5, 250, 150)];

  it('takes the trash within the radius of its point, on its floor', () => {
    const e = base([pt('start', 10, 10), pt('step', 100, 100), pt('boss', 200, 100, 0, { entry: 9 }), pt('chest', 210, 100)]);
    const r = stepPacks(e, trash, regions, 10);
    expect(r.per.get(1)).toEqual([1, 2]);
    expect(r.left.sort()).toEqual([3, 4, 5]);
    expect(stepPacks(e, trash, regions, 40).per.get(1)).toEqual([1, 2, 3]);
  });

  it('uses a step own radius instead of the instance one', () => {
    const e = base([pt('start', 10, 10), pt('step', 100, 100, 0, { assist: 40 }), pt('boss', 200, 100, 0, { entry: 9 }), pt('chest', 210, 100)]);
    expect(stepPacks(e, trash, regions, 10).per.get(1)).toEqual([1, 2, 3]);
  });

  it('gives a spawn two steps reach to the earlier one, and ignores another floor', () => {
    const e = base([pt('start', 10, 10), pt('step', 100, 100), pt('step', 110, 100), pt('boss', 200, 100, 0, { entry: 9 }), pt('chest', 210, 100)]);
    const r = stepPacks(e, trash, regions, 10);
    expect(r.per.get(1)).toEqual([1, 2]);
    expect(r.per.get(2)).toBeUndefined();
    expect(r.owner.has(4)).toBe(false);
    // On the second floor the same point pulls the second floor spawn.
    const e2 = base([pt('start', 10, 10), pt('step', 100, 100, 1), pt('boss', 200, 100, 1, { entry: 9 }), pt('chest', 210, 100, 1)]);
    expect(stepPacks(e2, trash, regions, 10).per.get(1)).toEqual([4]);
  });

  it('drops a spawn from a step (a later step may then take it) and adds one from anywhere, from any other step', () => {
    const e = base([pt('start', 10, 10), pt('step', 100, 100, 0, { drop: [2] }), pt('step', 110, 100), pt('boss', 200, 100, 0, { entry: 9 }), pt('chest', 210, 100)]);
    const r = stepPacks(e, trash, regions, 10);
    expect(r.per.get(1)).toEqual([1]);
    expect(r.owner.get(2)).toBe(2);
    const adds = base([pt('start', 10, 10), pt('step', 100, 100), pt('step', 250, 150, 0, { add: [1] }), pt('boss', 260, 150, 0, { entry: 9 }), pt('chest', 270, 150)]);
    const a = stepPacks(adds, trash, regions, 10);
    expect(a.owner.get(1)).toBe(2);
    expect(a.per.get(1)).toEqual([2]);
    expect(a.per.get(2)).toEqual([1, 5]);
  });

  it('pulls nothing after the last boss: those steps are bends', () => {
    const e = base([pt('start', 10, 10), pt('boss', 20, 10, 0, { entry: 9 }), pt('step', 100, 100), pt('chest', 210, 100)]);
    expect(stepPacks(e, trash, regions, 10).per.size).toBe(0);
  });
});

describe('the layout an entry plays', () => {
  it('turns steps with monsters into pack stops and the others into corners, refs in route order, the last boss flagged', () => {
    const e = base([pt('start', 10, 10), pt('step', 100, 100), pt('step', 50, 50), pt('boss', 150, 100, 0, { entry: 7 }), pt('step', 160, 100), pt('boss', 170, 100, 0, { entry: 8 }), pt('chest', 180, 100)]);
    const sp = stepPacks(e, [spawn(1, 100, 100), spawn(2, 160, 100)], regions, 10);
    const c = composeLayout([{ map: 1, name: 'A' }, { map: 2, name: 'B' }], e, sp);
    expect(c.layout.route.map((n) => n.t ?? 'corner')).toEqual(['start', 'pack', 'corner', 'boss', 'pack', 'boss', 'chest']);
    expect(c.layout.route.filter((n) => n.t === 'pack').map((n) => n.ref)).toEqual([0, 1]);
    expect(c.packAt).toEqual([1, 4]);
    expect(c.bosses).toEqual([7, 8]);
    expect(c.layout.route[5]).toMatchObject({ t: 'boss', ref: 1, last: true });
    expect(c.layout.route[3].last).toBeUndefined();
  });

  it('projects a frame point back to the world as the importer fromPicture does', () => {
    const box: Region = [-210.5, 1301.2, 40, 480.9, 1912.4, 90];
    for (const [x, y] of [[0, 0], [300, 200], [75.5, 33.3]]) {
      const a = frameToWorld(box, x, y);
      const b = fromPicture({ region: box }, x / 300, y / 200);
      expect(a.x).toBeCloseTo(b.x, 9);
      expect(a.y).toBeCloseTo(b.y, 9);
    }
  });
});

describe('a pack kinds and name', () => {
  it('counts the shares (at least one) and splits them by largest remainder, naming the pack after its commonest kind', () => {
    const pts = [{ entry: 5, share: 1 }, { entry: 5, share: 1 }, { entry: 3, share: 1 }, { entry: 9, share: 0.5 }];
    expect(packKinds(pts)).toEqual({ n: 4, kinds: [{ entry: 3, n: 1 }, { entry: 5, n: 2 }, { entry: 9, n: 1 }] });
    expect(packLead(pts)).toBe(5);
    expect(packKinds([{ entry: 1, share: 0.2 }]).n).toBe(1);
  });
});

describe('the entry check', () => {
  const ok = base([pt('start', 10, 10), pt('boss', 50, 50, 0, { entry: 7 }), pt('boss', 60, 50, 0, { entry: 8 }), pt('chest', 70, 50)]);
  it('accepts an entry whose bosses are the import ones, each once, in any order', () => {
    expect(checkEntry(ok, [8, 7], 1, new Set())).toEqual([]);
  });
  it('names what is wrong', () => {
    expect(checkEntry(ok, [7, 8, 9], 1, new Set()).join()).toMatch(/missing 9/);
    expect(checkEntry(base([pt('start', 10, 10), pt('boss', 50, 50, 0, { entry: 7 }), pt('boss', 60, 50, 0, { entry: 7 }), pt('chest', 70, 50)]), [7], 1, new Set()).join()).toMatch(/twice 7/);
    expect(checkEntry(base([pt('boss', 50, 50, 0, { entry: 7 }), pt('start', 10, 10), pt('chest', 70, 50)]), [7], 1, new Set()).join()).toMatch(/start at its only start/);
    expect(checkEntry(base([pt('start', 10, 10), pt('step', 500, 5), pt('boss', 50, 50, 1, { entry: 7 }), pt('chest', 70, 50)]), [7], 1, new Set()).join()).toMatch(/off the map.*floor 1/);
    expect(checkEntry(base([pt('start', 10, 10), pt('step', 5, 5, 0, { add: [99] }), pt('boss', 50, 50, 0, { entry: 7 }), pt('chest', 70, 50)]), [7], 1, new Set([1])).join()).toMatch(/spawn 99 is not a fighter of the wing/);
  });
});

describe('stairs', () => {
  const stair = (x: number, y: number, f: number, to: { x: number; y: number; f: number }) => ({ k: 'stair', x, y, f, to }) as RouteEntry['route'][number];
  const floors = [{ map: 1, name: 'A' }, { map: 2, name: 'B' }];
  const withStair = base([pt('start', 10, 10), pt('step', 100, 100), stair(110, 100, 0, { x: 20, y: 30, f: 1 }), pt('boss', 200, 100, 1, { entry: 9 }), pt('chest', 210, 100, 1)]);

  it('composes a stair as two untyped nodes on two floors, taken at once, and maps nodes and points', () => {
    const c = composeLayout(floors, withStair, stepPacks(withStair, [], regions, 10));
    expect(c.layout.route.map((n) => [n.t ?? 'corner', n.f])).toEqual([['start', 0], ['corner', 0], ['corner', 0], ['corner', 1], ['boss', 1], ['chest', 1]]);
    expect(c.layout.route.filter((n, i) => i && n.f !== c.layout.route[i - 1].f)).toHaveLength(1);
    expect(c.nodeOf).toEqual([0, 1, 2, 4, 5]);
    expect(c.pointOf).toEqual([0, 1, 2, 2, 3, 4]);
  });

  it('pulls no monsters: a stair is no step', () => {
    const near = [spawn(1, 112, 100)];
    expect(stepPacks(withStair, near, regions, 10).owner.size).toBe(0);
  });

  it('refuses a floor change with no stair, and a stair whose ends are on one floor', () => {
    const bare = base([pt('start', 10, 10), pt('boss', 50, 50, 0, { entry: 9 }), pt('boss', 60, 50, 1, { entry: 8 }), pt('chest', 70, 50, 1)]);
    expect(checkEntry(bare, [9, 8], 2, new Set()).join()).toBe('a floor change needs a stair: between #2 and #3');
    expect(checkEntry(withStair, [9], 2, new Set())).toEqual([]);
    const flat = base([pt('start', 10, 10), stair(20, 20, 0, { x: 30, y: 30, f: 0 }), pt('boss', 50, 50, 0, { entry: 9 }), pt('chest', 70, 50)]);
    expect(checkEntry(flat, [9], 2, new Set()).join()).toMatch(/stair at #2 has both ends on floor 0/);
    const wrong = base([pt('start', 10, 10), stair(20, 20, 0, { x: 30, y: 30, f: 1 }), pt('boss', 50, 50, 0, { entry: 9 }), pt('chest', 70, 50)]);
    expect(checkEntry(wrong, [9], 2, new Set()).join()).toMatch(/a floor change needs a stair: between #2 and #3/);
  });
});

describe('a boss with adds', () => {
  const trash = [spawn(1, 100, 100), spawn(2, 104, 100), spawn(3, 250, 150)];
  it('takes its add guids, and pulls by radius only when it has one (0 yd by default)', () => {
    const e = base([pt('start', 10, 10), pt('boss', 100, 100, 0, { entry: 9, add: [3] }), pt('chest', 210, 100)]);
    const r = stepPacks(e, trash, regions, 10);
    expect(r.per.get(1)).toEqual([3]);
    expect(r.owner.has(1)).toBe(false);
    const wide = base([pt('start', 10, 10), pt('boss', 100, 100, 0, { entry: 9, assist: 10 }), pt('chest', 210, 100)]);
    expect(stepPacks(wide, trash, regions, 10).per.get(1)).toEqual([1, 2]);
  });

  it('keeps the order of the route: an earlier step keeps a monster a later boss reaches, a boss add wins by add', () => {
    const e = base([pt('start', 10, 10), pt('step', 100, 100), pt('boss', 104, 100, 0, { entry: 9, assist: 10 }), pt('chest', 210, 100)]);
    expect(stepPacks(e, trash, regions, 10).per.get(1)).toEqual([1, 2]);
    expect(stepPacks(e, trash, regions, 10).per.has(2)).toBe(false);
    const take = base([pt('start', 10, 10), pt('step', 100, 100), pt('boss', 104, 100, 0, { entry: 9, add: [1] }), pt('chest', 210, 100)]);
    expect(stepPacks(take, trash, regions, 10).owner.get(1)).toBe(2);
  });

  it('allows a radius of 0 on a boss and refuses an add that is no fighter of the wing', () => {
    const e = base([pt('start', 10, 10), pt('boss', 100, 100, 0, { entry: 9, assist: 0, add: [99] }), pt('chest', 210, 100)]);
    expect(checkEntry(e, [9], 1, new Set([1])).join()).toBe('point 2: spawn 99 is not a fighter of the wing');
  });

  it('leaves the boss node a boss: the adds are its def, not a pack node', () => {
    const e = base([pt('start', 10, 10), pt('boss', 100, 100, 0, { entry: 9, add: [3] }), pt('chest', 210, 100)]);
    const c = composeLayout([{ map: 1, name: 'A' }], e, stepPacks(e, trash, regions, 10));
    expect(c.layout.route.map((n) => n.t)).toEqual(['start', 'boss', 'chest']);
    expect(c.packAt).toEqual([]);
  });
});
