import { readPlacements, readWalkable, worldTris, isDeckPlacement, type Tri } from './wmos.ts';
import type { Place } from './build.ts';

/*
 * How far a zone's grid reaches (issue #317, docs/content/walk-grids.md, « The reach »). A zone's box is the importer's (the zone's map picture, or the places' bounds); a
 * cave, a tunnel or a hive the zone's places stand in can have its mouth beyond it (Stranglethorn's Mosh'Ogg Ogre Mound: the monsters stand in the mound, whose entrance is
 * 90 yards north of the box). A grid that stops at the box has the floors and no mouth, so the cave is a piece no path joins. The grid's box grows to hold the deck
 * placements whose floors a place of the zone stands on (the place's own height within `STAND_Z` of a floor within `NEAR` yards, in the plan), by what they stick out of
 * it, `MAX_REACH` yards at most on a side. A deck that no place of the zone stands on does not move the box.
 */

/** How far, in the plan, a floor may lie from a place for the place to stand on it, in yards. */
const NEAR = 25;
/** How far in height a floor may lie from the place's own, in yards. */
const STAND_Z = 15;
/** The most the box grows on a side, in yards. */
export const MAX_REACH = 150;

export function reachBox(dir: string, map: string, box: readonly number[], places: ReadonlyArray<Place>, heights: (p: Place) => number | undefined): number[] {
  const [x0, y0, x1, y1] = box;
  const out = [x0, y0, x1, y1];
  const marks = places.map((p) => ({ x: p.spawn?.x ?? p.x, y: p.spawn?.y ?? p.y, z: heights(p) ?? p.spawn?.z })).filter((m): m is { x: number; y: number; z: number } => m.z !== undefined);
  for (const pl of readPlacements(dir)?.[map] ?? []) {
    if (!isDeckPlacement(pl)) continue;
    const w = readWalkable(dir, pl.file.toLowerCase());
    if (!w) continue;
    const tris: Tri[] = worldTris(pl, w);
    if (!tris.length) continue;
    let [bx0, by0, bx1, by1] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const t of tris) for (let i = 0; i < 9; i += 3) {
      bx0 = Math.min(bx0, t[i]);
      bx1 = Math.max(bx1, t[i]);
      by0 = Math.min(by0, t[i + 1]);
      by1 = Math.max(by1, t[i + 1]);
    }
    // Only a deck that crosses the box.
    if (bx1 < x0 || bx0 > x1 || by1 < y0 || by0 > y1 || (bx0 >= x0 && bx1 <= x1 && by0 >= y0 && by1 <= y1)) continue;
    const cand = marks.filter((m) => m.x >= bx0 - NEAR && m.x <= bx1 + NEAR && m.y >= by0 - NEAR && m.y <= by1 + NEAR && m.x >= x0 && m.x <= x1 && m.y >= y0 && m.y <= y1);
    if (!cand.length) continue;
    const stands = cand.some((m) => tris.some((t) => [0, 3, 6].some((i) => Math.abs(t[i + 2] - m.z) <= STAND_Z && Math.hypot(t[i] - m.x, t[i + 1] - m.y) <= NEAR)));
    if (!stands) continue;
    out[0] = Math.min(out[0], Math.max(bx0, x0 - MAX_REACH));
    out[1] = Math.min(out[1], Math.max(by0, y0 - MAX_REACH));
    out[2] = Math.max(out[2], Math.min(bx1, x1 + MAX_REACH));
    out[3] = Math.max(out[3], Math.min(by1, y1 + MAX_REACH));
  }
  return out;
}
