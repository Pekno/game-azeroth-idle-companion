import type { DungeonLayout } from '../content/types.ts';

/*
 * The Dungeons tab's pure part: a layout's numbered stops, its stairs and its playback timeline. No DOM, so a unit test
 * can pin them. A stop is a typed route node (start, pack, boss, chest); a stair is two consecutive route nodes on
 * different floors (the run changes floor there at once, no walk between them).
 */

export interface Stop {
  /** 1-based, in route order. */
  n: number;
  /** The node's index in the layout's route. */
  node: number;
  t: 'start' | 'pack' | 'boss' | 'chest';
  f: number;
  x: number;
  y: number;
}

export interface Stair {
  /** 1-based, in route order: the same number on both floors. */
  n: number;
  /** The route node the party leaves from and the one it arrives on. */
  from: { node: number; f: number; x: number; y: number };
  to: { node: number; f: number; x: number; y: number };
}

export const stopsOf = (L: DungeonLayout): Stop[] => {
  const out: Stop[] = [];
  L.route.forEach((nd, node) => {
    if (nd.t) out.push({ n: out.length + 1, node, t: nd.t, f: nd.f, x: nd.x, y: nd.y });
  });
  return out;
};

export const stairsOf = (L: DungeonLayout): Stair[] => {
  const out: Stair[] = [];
  for (let i = 0; i + 1 < L.route.length; i++) {
    const a = L.route[i];
    const b = L.route[i + 1];
    if (a.f !== b.f) out.push({ n: out.length + 1, from: { node: i, f: a.f, x: a.x, y: a.y }, to: { node: i + 1, f: b.f, x: b.x, y: b.y } });
  }
  return out;
};

/** Real ms a fight stop holds the marker (at ×1), and a stair. */
export const PAUSE_MS = { pack: 1200, boss: 2600, chest: 1500, start: 600, stair: 400 } as const;

export interface Leg {
  /** Playback time (ms at ×1) this leg starts at, how long it takes. */
  at: number;
  ms: number;
  /** The route node it ends on (a walk), or null for a pause. */
  to: number | null;
  /** A pause on a typed node, or on a stair's arrival. */
  pause: boolean;
}

export interface Timeline {
  legs: Leg[];
  total: number;
}

/** The walk and its pauses: `speed` layout units per second (CONFIG.dungeon.speed.move). */
export function timelineOf(L: DungeonLayout, speed: number): Timeline {
  const legs: Leg[] = [];
  let at = 0;
  const push = (ms: number, to: number | null, pause: boolean) => {
    legs.push({ at, ms, to, pause });
    at += ms;
  };
  L.route.forEach((nd, i) => {
    if (i > 0) {
      const p = L.route[i - 1];
      if (p.f === nd.f) push((Math.hypot(nd.x - p.x, nd.y - p.y) / speed) * 1000, i, false);
      else push(PAUSE_MS.stair, i, true);
    }
    if (nd.t) push(PAUSE_MS[nd.t], i, true);
  });
  return { legs, total: at };
}

export interface Pos {
  f: number;
  x: number;
  y: number;
  /** The route node the marker is on or heading to, and whether it is paused. */
  node: number;
  paused: boolean;
}

/** Where the marker is `t` ms (at ×1) into the timeline. */
export function positionAt(L: DungeonLayout, tl: Timeline, t: number): Pos {
  const last = L.route.length - 1;
  const at = (i: number, paused: boolean): Pos => ({ f: L.route[i].f, x: L.route[i].x, y: L.route[i].y, node: i, paused });
  if (t <= 0 || tl.legs.length === 0) return at(0, false);
  for (const leg of tl.legs) {
    if (t >= leg.at + leg.ms) continue;
    if (leg.to === null) return at(0, false);
    if (leg.pause) return at(leg.to, true);
    const a = L.route[leg.to - 1];
    const b = L.route[leg.to];
    const k = leg.ms > 0 ? (t - leg.at) / leg.ms : 1;
    return { f: b.f, x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, node: leg.to, paused: false };
  }
  return at(last, true);
}
