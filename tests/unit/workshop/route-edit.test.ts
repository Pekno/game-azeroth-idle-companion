import { describe, expect, it } from 'vitest';
import { checkEntry, stepPacks, type RouteEntry, type TrashSpawn } from '../../../src/content/route-steps.ts';
import { CONTENT } from '../helpers/content.ts';
import { addStair, addStep, deleteStep, entryFromLayout, moveBoss, moveBossTo, moveGraveyard, movePoint, moveStairArrival, movePoints, setAssist, setFloor, setFloors, setStairFloor, setStepAssist, toggleMonster, walkOf } from '../../../src/workshop/route-edit.ts';

/* The Dungeons tab authoring edits (issue #231), on an entry: steps, the bosses order, the radius, the monsters of a step. */

const E: RouteEntry = {
  route: [
    { k: 'start', x: 10, y: 10, f: 0 },
    { k: 'boss', x: 60, y: 10, f: 0, entry: 7 },
    { k: 'step', x: 70, y: 10, f: 0 },
    { k: 'boss', x: 90, y: 10, f: 0, entry: 8 },
    { k: 'boss', x: 100, y: 10, f: 1, entry: 9 },
    { k: 'chest', x: 110, y: 10, f: 1 },
  ],
  graveyard: { x: 5, y: 5, f: 0 },
};
const entries = (e: RouteEntry) => e.route.filter((p) => p.k === 'boss').map((p) => p.entry);

describe('steps and points', () => {
  it('adds a step after a point (on that floor, or the one asked), clamped and rounded, and not after the chest', () => {
    const r = addStep(E, 1, 33.349, -5);
    expect(r.index).toBe(2);
    expect(r.entry.route[2]).toEqual({ k: 'step', x: 33.3, y: 1, f: 0 });
    expect(addStep(E, 1, 5, 5, 1).entry.route[2].f).toBe(1);
    expect(addStep(E, 5, 5, 5).index).toBe(-1);
    expect(E.route).toHaveLength(6);
  });

  it('moves any point (a stop stays on its floor), clamped to the frame', () => {
    expect(movePoint(E, 1, 61.26, 12).route[1]).toMatchObject({ k: 'boss', x: 61.3, y: 12, f: 0, entry: 7 });
    expect(movePoint(E, 2, 999, 999).route[2]).toMatchObject({ x: 299, y: 199 });
    expect(movePoint(E, 99, 1, 1)).toBe(E);
  });

  it('deletes a step, never a stop', () => {
    expect(deleteStep(E, 2).route).toHaveLength(5);
    expect(deleteStep(E, 1)).toBe(E);
    expect(deleteStep(E, 0)).toBe(E);
  });

  it('moves the graveyard and measures the walk with a stair free', () => {
    expect(moveGraveyard(E, 50.04, 60.06).graveyard).toEqual({ x: 50, y: 60.1, f: 0 });
    expect(walkOf({ route: E.route })).toBeCloseTo(50 + 10 + 20 + 0 + 10, 5);
  });
});

describe('the bosses order', () => {
  it('moves a boss one place earlier or later among the bosses, the steps staying put', () => {
    expect(entries(moveBoss(E, 3, -1))).toEqual([8, 7, 9]);
    expect(moveBoss(E, 3, -1).route.map((p) => p.k)).toEqual(['start', 'boss', 'boss', 'step', 'boss', 'chest']);
    expect(entries(moveBoss(E, 1, 1))).toEqual([8, 7, 9]);
    expect(entries(moveBoss(E, 4, -1))).toEqual([7, 9, 8]);
    expect(moveBoss(E, 1, -1)).toBe(E);
    expect(moveBoss(E, 4, 1)).toBe(E);
    expect(moveBoss(E, 2, 1)).toBe(E);
  });

  it('starts from the layout start, bosses and chest', () => {
    const L = { floors: [{ map: 1, name: 'A' }], graveyard: { x: 1, y: 2, f: 0 }, route: [{ x: 1, y: 1, f: 0, t: 'start' as const }, { x: 2, y: 2, f: 0 }, { x: 3, y: 3, f: 0, t: 'pack' as const, ref: 0 }, { x: 4, y: 4, f: 0, t: 'boss' as const, ref: 1 }, { x: 5, y: 5, f: 0, t: 'boss' as const, ref: 0, last: true }, { x: 6, y: 6, f: 0, t: 'chest' as const }] };
    const e = entryFromLayout(L, (ref) => 100 + ref);
    expect(e.route.map((p) => [p.k, p.entry])).toEqual([['start', undefined], ['boss', 101], ['boss', 100], ['chest', undefined]]);
  });
});

describe('the radius and the monsters of a step', () => {
  const R = [0, 0, 0, 200, 300, 0] as [number, number, number, number, number, number];
  const spawn = (guid: number, cx: number, cy: number): TrashSpawn => ({ guid, entry: 1, share: 1, wx: 200 - cy, wy: 300 - cx, f: 0 });
  const trash = [spawn(1, 100, 100), spawn(2, 104, 100), spawn(3, 250, 150)];
  const F: RouteEntry = { ...E, route: [E.route[0], { k: 'step', x: 100, y: 100, f: 0 }, { k: 'boss', x: 200, y: 100, f: 0, entry: 7 }, { k: 'chest', x: 210, y: 100, f: 0 }] };
  const ownerOf = (guid: number) => (e: RouteEntry) => stepPacks(e, trash, [R], e.assist ?? 10).owner.get(guid);

  it('sets the instance radius and a step own, and goes back to the default', () => {
    expect(setAssist(F, 12.4).assist).toBe(12);
    expect('assist' in setAssist(setAssist(F, 12), undefined)).toBe(false);
    const s = setStepAssist(F, 1, 30);
    expect(s.route[1].assist).toBe(30);
    expect('assist' in setStepAssist(s, 1, undefined).route[1]).toBe(false);
    expect(setStepAssist(F, 3, 5)).toBe(F);
  });

  it('takes a monster in the step out with a drop, and puts it back by lifting the drop', () => {
    const out = toggleMonster(F, 1, 2, ownerOf(2));
    expect(out.route[1].drop).toEqual([2]);
    expect(ownerOf(2)(out)).toBeUndefined();
    const back = toggleMonster(out, 1, 2, ownerOf(2));
    expect('drop' in back.route[1]).toBe(false);
    expect(ownerOf(2)(back)).toBe(1);
  });

  it('adds a monster out of reach with an add, and takes it back out of the add', () => {
    const inn = toggleMonster(F, 1, 3, ownerOf(3));
    expect(inn.route[1].add).toEqual([3]);
    expect(ownerOf(3)(inn)).toBe(1);
    const out = toggleMonster(inn, 1, 3, ownerOf(3));
    expect('add' in out.route[1]).toBe(false);
    expect(ownerOf(3)(out)).toBeUndefined();
    expect(toggleMonster(F, 3, 3, ownerOf(3))).toBe(F);
  });
});

describe('stairs', () => {
  const S: RouteEntry = {
    route: [
      { k: 'start', x: 10, y: 10, f: 0 },
      { k: 'boss', x: 60, y: 10, f: 0, entry: 7 },
      { k: 'boss', x: 90, y: 40, f: 1, entry: 8 },
      { k: 'chest', x: 100, y: 40, f: 1 },
    ],
    graveyard: { x: 5, y: 5, f: 0 },
  };

  it('adds a stair after a point: its exit near it, its arrival beside the next point (never on it) when that is on the target floor', () => {
    const r = addStair(S, 1, 1);
    expect(r.index).toBe(2);
    expect(r.entry.route[2]).toEqual({ k: 'stair', x: 66, y: 16, f: 0, to: { x: 100, y: 40, f: 1 } });
    expect(addStair(S, 0, 1).entry.route[1].to).toEqual({ x: 60, y: 10, f: 1 }.x === 60 ? { x: 150, y: 100, f: 1 } : undefined);
    expect(addStair(S, 1, 0).index).toBe(-1);
    expect(addStair(S, 3, 0).index).toBe(-1);
  });

  it('moves each end on its own floor, and deletes a stair like a step', () => {
    const e = addStair(S, 1, 1).entry;
    expect(movePoint(e, 2, 70, 20).route[2]).toMatchObject({ x: 70, y: 20, f: 0, to: { x: 100, y: 40, f: 1 } });
    expect(moveStairArrival(e, 2, 95.26, 45).route[2]).toMatchObject({ x: 66, y: 16, to: { x: 95.3, y: 45, f: 1 } });
    expect(moveStairArrival(e, 1, 1, 1)).toBe(e);
    expect(deleteStep(e, 2).route).toHaveLength(4);
  });

  it('puts a boss or a step on another floor at the same place, and the check then asks for the stairs', () => {
    const e = setFloor(S, 1, 1);
    expect(e.route[1]).toEqual({ k: 'boss', x: 60, y: 10, f: 1, entry: 7 });
    expect(checkEntry(e, [7, 8], 2, new Set()).some((m) => m.includes('a floor change needs a stair: between #1 and #2'))).toBe(true);
    expect(setFloor(addStep(S, 1, 70, 10).entry, 2, 1).route[2].f).toBe(1);
    expect(setFloor(S, 1, 0)).toBe(S);
    expect(setFloor(S, 0, 1)).toBe(S);
    expect(setFloor(S, 3, 0)).toBe(S);
  });

  it('puts a box selection on another floor at once (bosses and steps only), and drags it as one', () => {
    const s = addStep(S, 1, 70, 10).entry;
    const e = setFloors(s, [0, 1, 2], 1);
    expect(e.route.map((p) => p.f)).toEqual([0, 1, 1, ...s.route.slice(3).map((p) => p.f)]);
    expect(setFloors(s, [0], 1)).toBe(s);
    const m = movePoints(s, new Map([[1, { x: 65.26, y: 20 }], [2, { x: 999, y: -4 }]]));
    expect(m.route[1]).toMatchObject({ k: 'boss', x: 65.3, y: 20, f: 0 });
    expect(m.route[2]).toMatchObject({ k: 'step', x: 299, y: 1 });
    expect(m.route[0]).toBe(s.route[0]);
    expect(movePoints(s, new Map([[99, { x: 1, y: 1 }]]))).toBe(s);
  });

  it('sets a stair’s from and to floors; the other end’s floor swaps the two ends', () => {
    const e = addStair(S, 1, 1).entry;
    expect(setStairFloor(e, 2, 'to', 2).route[2]).toEqual({ k: 'stair', x: 66, y: 16, f: 0, to: { x: 100, y: 40, f: 2 } });
    expect(setStairFloor(e, 2, 'from', 2).route[2]).toMatchObject({ x: 66, y: 16, f: 2, to: { f: 1 } });
    expect(setStairFloor(e, 2, 'from', 1).route[2]).toEqual({ k: 'stair', x: 100, y: 40, f: 1, to: { x: 66, y: 16, f: 0 } });
    expect(setStairFloor(e, 2, 'to', 0).route[2]).toEqual({ k: 'stair', x: 100, y: 40, f: 1, to: { x: 66, y: 16, f: 0 } });
    expect(setStairFloor(e, 2, 'from', 0)).toBe(e);
    expect(setStairFloor(e, 2, 'to', 1)).toBe(e);
    expect(setStairFloor(e, 1, 'to', 2)).toBe(e);
  });

  it('puts a step after a stair on the floor it arrives on', () => {
    const e = addStair(S, 1, 1).entry;
    expect(addStep(e, 2, 50, 50).entry.route[3]).toMatchObject({ k: 'step', f: 1 });
  });

  it('starts an instance as its bosses linked, with no stair: the author puts them (the check asks for them until then)', () => {
    const L = {
      floors: [{ map: 1, name: 'A' }, { map: 2, name: 'B' }],
      graveyard: { x: 1, y: 2, f: 0 },
      route: [
        { x: 1, y: 1, f: 0, t: 'start' as const },
        { x: 5, y: 5, f: 0, t: 'boss' as const, ref: 0 },
        { x: 20, y: 20, f: 0 },
        { x: 25, y: 22, f: 1 },
        { x: 30, y: 30, f: 1, t: 'pack' as const, ref: 0 },
        { x: 40, y: 40, f: 1, t: 'boss' as const, ref: 1, last: true },
        { x: 50, y: 50, f: 1, t: 'chest' as const },
      ],
    };
    const e = entryFromLayout(L, (ref) => 100 + ref);
    expect(e.route.map((p) => p.k)).toEqual(['start', 'boss', 'boss', 'chest']);
    expect(checkEntry(e, [100, 101], 2, new Set())).toEqual(['a floor change needs a stair: between #2 and #3']);
    expect(checkEntry(addStair(e, 1, 1).entry, [100, 101], 2, new Set())).toEqual([]);
  });

  it('starts every real dungeon and raid as its start, its bosses each once and its chest, nothing else', () => {
    for (const d of [...CONTENT.dungeons, ...CONTENT.raids]) {
      const e = entryFromLayout(d.layout, (ref) => Number(d.bosses[ref].id.slice(4)));
      expect(e.route.map((p) => p.k).join(' '), d.id).toBe(['start', ...d.bosses.map(() => 'boss'), 'chest'].join(' '));
      const problems = checkEntry(e, d.bosses.map((b) => Number(b.id.slice(4))), d.layout.floors.length, new Set());
      expect(problems.filter((m) => !m.startsWith('a floor change needs a stair')).join(' | '), d.id).toBe('');
    }
  });
});

describe('a boss with adds', () => {
  const R = [0, 0, 0, 200, 300, 0] as [number, number, number, number, number, number];
  const spawn = (guid: number, cx: number, cy: number): TrashSpawn => ({ guid, entry: 1, share: 1, wx: 200 - cy, wy: 300 - cx, f: 0 });
  const trash = [spawn(1, 100, 100), spawn(2, 104, 100)];
  const B: RouteEntry = { route: [{ k: 'start', x: 10, y: 10, f: 0 }, { k: 'boss', x: 100, y: 100, f: 0, entry: 9 }, { k: 'chest', x: 210, y: 100, f: 0 }], graveyard: { x: 5, y: 5, f: 0 } };
  const ownerOf = (guid: number) => (e: RouteEntry) => stepPacks(e, trash, [R], e.assist ?? 10).owner.get(guid);

  it('toggles a monster in as an add (an add guid, since a boss has no radius) and out again', () => {
    const inn = toggleMonster(B, 1, 2, ownerOf(2));
    expect(inn.route[1].add).toEqual([2]);
    expect(ownerOf(2)(inn)).toBe(1);
    const out = toggleMonster(inn, 1, 2, ownerOf(2));
    expect('add' in out.route[1]).toBe(false);
  });

  it('takes a radius of 0 yd or more, and a step of 1 yd or more', () => {
    expect(setStepAssist(B, 1, 0).route[1].assist).toBe(0);
    expect(setStepAssist(B, 1, 12).route[1].assist).toBe(12);
    expect('assist' in setStepAssist(setStepAssist(B, 1, 12), 1, undefined).route[1]).toBe(false);
  });

  it('starts a boss with its linked spawns as adds', () => {
    const L = { floors: [{ map: 1, name: 'A' }], graveyard: { x: 1, y: 2, f: 0 }, route: [{ x: 1, y: 1, f: 0, t: 'start' as const }, { x: 5, y: 5, f: 0, t: 'boss' as const, ref: 0, last: true }, { x: 6, y: 6, f: 0, t: 'chest' as const }] };
    const e = entryFromLayout(L, () => 100, (entry) => (entry === 100 ? [7, 8] : []));
    expect(e.route[1]).toMatchObject({ k: 'boss', entry: 100, add: [7, 8] });
    expect('add' in entryFromLayout(L, () => 100).route[1]).toBe(false);
  });
});

describe('a boss dragged in the stops list', () => {
  const D: RouteEntry = {
    route: [
      { k: 'start', x: 10, y: 10, f: 0 },
      { k: 'boss', x: 20, y: 10, f: 0, entry: 1 },
      { k: 'step', x: 25, y: 10, f: 0 },
      { k: 'boss', x: 30, y: 10, f: 0, entry: 2 },
      { k: 'boss', x: 40, y: 10, f: 0, entry: 3 },
      { k: 'boss', x: 50, y: 10, f: 0, entry: 4 },
      { k: 'chest', x: 60, y: 10, f: 0 },
    ],
    graveyard: { x: 5, y: 5, f: 0 },
  };
  const order = (e: RouteEntry) => e.route.filter((p) => p.k === 'boss').map((p) => p.entry);

  it('takes the dropped-on boss’s place, later or earlier, the steps staying put', () => {
    expect(order(moveBossTo(D, 1, 5))).toEqual([2, 3, 4, 1]);
    expect(order(moveBossTo(D, 5, 1))).toEqual([4, 1, 2, 3]);
    expect(order(moveBossTo(D, 3, 4))).toEqual([1, 3, 2, 4]);
    expect(moveBossTo(D, 5, 1).route.filter((p) => p.k === 'step')).toHaveLength(1);
    expect(moveBossTo(D, 1, 1)).toBe(D);
    expect(moveBossTo(D, 2, 1)).toBe(D);
  });
});
