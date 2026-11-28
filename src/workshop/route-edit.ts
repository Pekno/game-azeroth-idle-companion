import { floorAfter, type RouteEntry, type RoutePoint } from '../content/route-steps.ts';
import type { DungeonLayout, LayoutNode } from '../content/types.ts';
import { LAYOUT_H, LAYOUT_W } from '../content/types.ts';

/*
 * The Dungeons tab's route edits, pure (no DOM): each takes a route entry (content/route-steps.ts) and returns a new one, or the
 * same one when the edit isn't allowed. A route is the start, the bosses (in the order they are fought), the steps the author
 * adds between them and the end chest; a step pulls the trash around its point (route-steps.ts `stepPacks`). Points are clamped
 * to the frame (the importer's EDGE from the border) and rounded to 0.1.
 */

/** The margin the importer keeps from the frame's border. */
export const EDGE = 1;

const round = (v: number): number => Math.round(v * 10) / 10;
const clamp = (v: number, lo: number, hi: number): number => round(Math.max(lo, Math.min(hi, v)));
export const clampX = (x: number): number => clamp(x, EDGE, LAYOUT_W - EDGE);
export const clampY = (y: number): number => clamp(y, EDGE, LAYOUT_H - EDGE);

const withRoute = (e: RouteEntry, route: RoutePoint[]): RouteEntry => ({ ...e, route });
const only = <T>(list: T[] | undefined): T[] | undefined => (list && list.length ? list : undefined);

/**
 * An unauthored instance's starting entry: its start, its bosses in the order of the layout (each with its linked adds) and its
 * chest, where the layout has them, linked one to the next and nothing else: no step and no stair (the owner, 2026-11-23: « just link
 * the bosses together and I'll do the proper linking of stairs when authoring »). Two stops on two floors are a bare floor change
 * the save refuses until the author puts the stair; a draft keeps it.
 */
export function entryFromLayout(L: DungeonLayout, bossEntry: (ref: number) => number, linkedAdds: (entry: number) => number[] = () => []): RouteEntry {
  const route: RoutePoint[] = [];
  for (const n of L.route) {
    if (n.t === 'start') route.push({ k: 'start', x: n.x, y: n.y, f: n.f });
    else if (n.t === 'chest') route.push({ k: 'chest', x: n.x, y: n.y, f: n.f });
    else if (n.t === 'boss') {
      const entry = bossEntry(n.ref ?? 0);
      const add = linkedAdds(entry);
      route.push({ k: 'boss', x: n.x, y: n.y, f: n.f, entry, ...(add.length ? { add } : {}) });
    }
  }
  return { route, graveyard: { ...L.graveyard } };
}

/** Moves a point (a step, or a stop on its own floor). */
export function movePoint(e: RouteEntry, i: number, x: number, y: number): RouteEntry {
  if (!e.route[i]) return e;
  return withRoute(e, e.route.map((p, k) => (k === i ? { ...p, x: clampX(x), y: clampY(y) } : p)));
}

/** Puts a boss or a step on floor `f`, at the same place of the frame: the stairs around it are the author's to put (the save refuses a bare floor change). */
export function setFloor(e: RouteEntry, i: number, f: number): RouteEntry {
  const p = e.route[i];
  if ((p?.k !== 'boss' && p?.k !== 'step') || p.f === f) return e;
  return withRoute(e, e.route.map((q, k) => (k === i ? { ...q, f } : q)));
}

/** Puts several bosses and steps on floor `f` at once (the box selection's « Floor »); any other point is left as it is. */
export function setFloors(e: RouteEntry, idx: Iterable<number>, f: number): RouteEntry {
  let out = e;
  for (const i of idx) out = setFloor(out, i, f);
  return out;
}

/** Moves several points at once (a selection dragged): each to its own place, clamped to the frame. */
export function movePoints(e: RouteEntry, to: ReadonlyMap<number, { x: number; y: number }>): RouteEntry {
  if (![...to.keys()].some((i) => e.route[i])) return e;
  return withRoute(
    e,
    e.route.map((p, k) => {
      const t = to.get(k);
      return t ? { ...p, x: clampX(t.x), y: clampY(t.y) } : p;
    }),
  );
}

/**
 * Puts a stair's exit (`from`) or arrival (`to`) on floor `f`, at the same place of the frame. Asking for the other end's floor
 * swaps the two ends (their places and floors): the stair then runs the other way.
 */
export function setStairFloor(e: RouteEntry, i: number, end: 'from' | 'to', f: number): RouteEntry {
  const p = e.route[i];
  if (p?.k !== 'stair' || !p.to) return e;
  const mine = end === 'from' ? p.f : p.to.f;
  const other = end === 'from' ? p.to.f : p.f;
  if (f === mine) return e;
  const next: RoutePoint =
    f === other ? { ...p, x: p.to.x, y: p.to.y, f: p.to.f, to: { x: p.x, y: p.y, f: p.f } } : end === 'from' ? { ...p, f } : { ...p, to: { ...p.to, f } };
  return withRoute(e, e.route.map((q, k) => (k === i ? next : q)));
}

/** Puts a step after route point `after`, on floor `f` (the one the route is on after that point when missing): returns the entry and the step's index. */
export function addStep(e: RouteEntry, after: number, x: number, y: number, f?: number): { entry: RouteEntry; index: number } {
  const a = e.route[after];
  if (!a || a.k === 'chest') return { entry: e, index: -1 };
  const route = [...e.route];
  route.splice(after + 1, 0, { k: 'step', x: clampX(x), y: clampY(y), f: f ?? floorAfter(a) });
  return { entry: withRoute(e, route), index: after + 1 };
}

/** Puts a stair after route point `after` leading to floor `to`: its exit near that point, its arrival beside the next point when that is on the target floor, else at the middle of the floor; returns the entry and the stair's index. */
export function addStair(e: RouteEntry, after: number, to: number): { entry: RouteEntry; index: number } {
  const a = e.route[after];
  const from = a ? floorAfter(a) : -1;
  if (!a || a.k === 'chest' || from === to) return { entry: e, index: -1 };
  const at = a.k === 'stair' && a.to ? a.to : a;
  const next = e.route[after + 1];
  // Beside the next point, never on it (a stop under a stair could not be picked): 10 units toward the frame's middle.
  const arrive = next && next.f === to ? { x: next.x + (next.x > LAYOUT_W / 2 ? -10 : 10), y: next.y } : { x: 150, y: 100 };
  const route = [...e.route];
  route.splice(after + 1, 0, { k: 'stair', x: clampX(at.x + 6), y: clampY(at.y + 6), f: from, to: { x: clampX(arrive.x), y: clampY(arrive.y), f: to } });
  return { entry: withRoute(e, route), index: after + 1 };
}

/** Moves a stair's arrival (its exit moves with `movePoint`). */
export function moveStairArrival(e: RouteEntry, i: number, x: number, y: number): RouteEntry {
  const p = e.route[i];
  if (p?.k !== 'stair' || !p.to) return e;
  return withRoute(e, e.route.map((q, k) => (k === i ? { ...p, to: { ...p.to!, x: clampX(x), y: clampY(y) } } : q)));
}

/** Removes a step, or a stair (the floor change it carried is then bare: the save refuses it until a stair is put back). */
export function deleteStep(e: RouteEntry, i: number): RouteEntry {
  if (e.route[i]?.k !== 'step' && e.route[i]?.k !== 'stair') return e;
  return withRoute(e, e.route.filter((_, k) => k !== i));
}

/** Moves the boss at route index `i` to the place of the boss at route index `j` in the fight order (the drag in the stops list), one place at a time. */
export function moveBossTo(e: RouteEntry, i: number, j: number): RouteEntry {
  const bosses = e.route.flatMap((p, k) => (p.k === 'boss' ? [k] : []));
  const from = bosses.indexOf(i);
  const to = bosses.indexOf(j);
  if (from < 0 || to < 0 || from === to) return e;
  const boss = e.route[i];
  let out = e;
  for (let k = 0; k < Math.abs(to - from); k++) out = moveBoss(out, out.route.indexOf(boss), to < from ? -1 : 1);
  return out;
}

/**
 * Moves the boss at route index `i` one place earlier (`dir` -1) or later (+1) among the bosses: its point leaves the route and
 * stands just before the previous boss (or just after the next one). The steps stay where they are.
 */
export function moveBoss(e: RouteEntry, i: number, dir: -1 | 1): RouteEntry {
  if (e.route[i]?.k !== 'boss') return e;
  const bosses = e.route.flatMap((p, k) => (p.k === 'boss' ? [k] : []));
  const at = bosses.indexOf(i);
  const over = bosses[at + dir];
  if (over === undefined) return e;
  const boss = e.route[i];
  const rest = e.route.filter((_, k) => k !== i);
  const target = rest.indexOf(e.route[over]);
  rest.splice(dir < 0 ? target : target + 1, 0, boss);
  return withRoute(e, rest);
}

/** The instance's radius in yards (undefined: the import's default). */
export function setAssist(e: RouteEntry, yards: number | undefined): RouteEntry {
  const { assist: _old, ...rest } = e;
  return yards === undefined ? rest : { ...rest, assist: Math.max(1, Math.min(100, Math.round(yards))) };
}

const patchStep = (e: RouteEntry, i: number, patch: Partial<Pick<RoutePoint, 'assist' | 'add' | 'drop'>>): RouteEntry => {
  const p = e.route[i];
  if (p?.k !== 'step' && p?.k !== 'boss') return e;
  const next: RoutePoint = { ...p, ...patch };
  for (const k of ['add', 'drop'] as const) {
    const v = only(next[k]);
    if (v) next[k] = v;
    else delete next[k];
  }
  if (next.assist === undefined) delete next.assist;
  return withRoute(e, e.route.map((q, k) => (k === i ? next : q)));
};

/** A step's own radius (undefined: the instance's). */
export function setStepAssist(e: RouteEntry, i: number, yards: number | undefined): RouteEntry {
  return patchStep(e, i, { assist: yards === undefined ? undefined : Math.max(e.route[i]?.k === 'boss' ? 0 : 1, Math.min(100, Math.round(yards))) });
}

/**
 * A click on a monster with step `i` selected: out of the step when it is in it (an `add` taken back, else a `drop`), in when
 * it isn't (a `drop` lifted, else an `add`). `ownerOf` says which step owns the spawn once the entry's steps are worked out.
 */
export function toggleMonster(e: RouteEntry, i: number, guid: number, ownerOf: (e: RouteEntry) => number | undefined): RouteEntry {
  const p = e.route[i];
  if (p?.k !== 'step' && p?.k !== 'boss') return e;
  const without = (list: number[] | undefined) => (list ?? []).filter((g) => g !== guid);
  if (ownerOf(e) === i) {
    let next = patchStep(e, i, { add: without(p.add) });
    if (ownerOf(next) === i) next = patchStep(next, i, { drop: [...without(p.drop), guid] });
    return next;
  }
  let next = patchStep(e, i, { drop: without(p.drop) });
  if (ownerOf(next) !== i) next = patchStep(next, i, { add: [...without(next.route[i].add), guid] });
  return next;
}

export function moveGraveyard(e: RouteEntry, x: number, y: number): RouteEntry {
  return { ...e, graveyard: { ...e.graveyard, x: clampX(x), y: clampY(y) } };
}

/** Units walked on the floors (consecutive points on two floors are a stair: free). */
export function walkOf(L: { route: ReadonlyArray<Pick<LayoutNode, 'x' | 'y' | 'f'>> }): number {
  let sum = 0;
  for (let i = 1; i < L.route.length; i++) {
    const a = L.route[i - 1];
    const b = L.route[i];
    if (a.f === b.f) sum += Math.hypot(b.x - a.x, b.y - a.y);
  }
  return sum;
}
