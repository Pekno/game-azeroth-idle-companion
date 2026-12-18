import type { Spot, ZoneDef } from './types.ts';

/*
 * The camps: where a thing stands, as the clusters of its spawn points (docs/content/quest-places.md). The world holds the exact points
 * (`ZoneDef.spawns`, types/spawns.ts); the importer clusters them for the quests' places, and `buildContent` for each monster's and node's
 * `at`, so both read one rule and these two numbers have one home.
 */

type Pt = readonly [number, number];

/** Spawn points within this many yards of a cluster's centre join it (a camp's size: a pack stands within about 40 yards, a hub within 60). */
export const CAMP_RADIUS = 50;

/** A place never holds more clusters than this: past it the radius grows (x1.5) until it fits, `r` of each spot saying how wide it is. */
export const MAX_CAMPS = 20;

/** A cluster and the points it holds. */
export interface Camp<P extends Pt = Pt> {
  spot: Spot;
  members: P[];
}

/**
 * Spawn points → clusters `[x, y, r, n]`: the points in order (x, then y) each join the nearest cluster whose centre lies within `radius`, else
 * start one; the centre is the mean, `r` the farthest member from it. More than `maxClusters`: the radius grows by half and it starts again.
 * Biggest cluster first, so a goal's first spot is where most of its points are. Each cluster keeps its member points (the very arrays given).
 */
export function campsOf<P extends Pt>(points: readonly P[], radius: number, maxClusters: number): Camp<P>[] {
  if (!points.length) return [];
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  for (let R = radius; ; R *= 1.5) {
    const cl: Array<{ sx: number; sy: number; pts: P[] }> = [];
    for (const p of sorted) {
      let best = -1;
      let bd = R;
      for (let i = 0; i < cl.length; i++) {
        const d = Math.hypot(cl[i].sx / cl[i].pts.length - p[0], cl[i].sy / cl[i].pts.length - p[1]);
        if (d <= bd) [bd, best] = [d, i];
      }
      if (best < 0) cl.push({ sx: p[0], sy: p[1], pts: [p] });
      else {
        cl[best].sx += p[0];
        cl[best].sy += p[1];
        cl[best].pts.push(p);
      }
    }
    if (cl.length <= maxClusters || R > 20000) {
      return cl
        .map((c): Camp<P> => {
          const x = c.sx / c.pts.length;
          const y = c.sy / c.pts.length;
          return { spot: [Math.round(x), Math.round(y), Math.ceil(Math.max(0, ...c.pts.map((p) => Math.hypot(p[0] - x, p[1] - y)))), c.pts.length], members: c.pts };
        })
        .sort((a, b) => b.spot[3] - a.spot[3] || a.spot[0] - b.spot[0] || a.spot[1] - b.spot[1]);
    }
  }
}

/** `campsOf`'s spots alone. */
export const clusterSpots = (points: readonly Pt[], radius: number, maxClusters: number): Spot[] => campsOf(points, radius, maxClusters).map((c) => c.spot);

/**
 * Gives every monster and node of a zone its camps (`at`), from the zone's spawn points: the points of its rows, and of the sets it is one of the
 * alternatives of. Unchecked input (the validator names what is malformed): a row or a set that does not resolve is skipped. Returns new zones; the
 * world's own are not touched (a test's world is shared). A zone with no `spawns` is returned as it is.
 */
export function withCamps(zones: readonly ZoneDef[]): ZoneDef[] {
  return zones.map((z) => {
    const sp = z?.spawns;
    if (!sp || typeof sp !== 'object' || !Array.isArray(z.mobs) || !Array.isArray(z.nodes)) return z;
    const sets = Array.isArray(sp.sets) ? sp.sets : [];
    const gather = (rows: unknown, size: number, ofSet: boolean): Pt[][] => {
      const out: Pt[][] = Array.from({ length: size }, () => []);
      for (const r of Array.isArray(rows) ? rows : []) {
        if (!Array.isArray(r) || r.length < 7) continue;
        const who = r[0] as number;
        const alts = who >= 0 ? [who] : ofSet ? (Array.isArray(sets[-who - 1]) ? sets[-who - 1].map((a) => a?.[0]) : []) : [];
        for (const a of alts) {
          if (!out[a]) continue;
          for (let i = 5; i + 1 < r.length; i += 2) out[a].push([r[i] as number, r[i + 1] as number]);
        }
      }
      return out;
    };
    const mobPts = gather(sp.mobs, z.mobs.length, true);
    const nodePts = gather(sp.nodes, z.nodes.length, false);
    return {
      ...z,
      mobs: z.mobs.map((m, i) => withAt(m, mobPts[i])),
      nodes: z.nodes.map((n, i) => withAt(n, nodePts[i])),
    };
  });
}

function withAt<T extends { at?: Spot[] }>(thing: T, pts: Pt[]): T {
  const { at: _stale, ...rest } = thing;
  return pts.length ? { ...(rest as T), at: clusterSpots(pts, CAMP_RADIUS, MAX_CAMPS) } : (rest as T);
}
