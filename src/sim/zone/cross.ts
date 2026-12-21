import { bit, WALK_CELL } from '../../content/walk-grids.ts';
import type { WalkGrid } from '../../content/types.ts';
import type { Game } from '../game.ts';
import { zoneById } from '../../content/index.ts';
import { CONFIG } from '../config.ts';
import { routeBetween, routeMs, type Pt, type Route } from './path.ts';
import type { Place } from './transport.ts';

/*
 * The ground across a border (#499, step 7): the walk grids stop at their zone's edge, so a walk from one zone to another used to be the straight line. `crossGround` samples that line every
 * walk-grid cell, gives each sample to the zone whose grid can be stood on there (all the grids share the terrain tiles' alignment, so one world point is one cell of each grid, found by
 * the formula `path.ts` uses), and walks each stretch over its own zone's grid with `routeBetween`; the stretches are joined end to end. Pure: it draws nothing and changes nothing.
 */

/** One stretch of the walk, inside one zone: the grid's own way over it. */
export interface Piece {
  zone: string;
  pts: Pt[];
}

export interface Crossing {
  ms: number;
  yd: number;
  pieces: Piece[];
}

const cellOf = (grid: WalkGrid, pt: Pt): number | null => {
  const r = Math.floor((grid.x0 - pt[0]) / WALK_CELL);
  const c = Math.floor((grid.y0 - pt[1]) / WALK_CELL);
  if (r < 0 || c < 0 || r >= grid.rows || c >= grid.cols) return null;
  return r * grid.cols + c;
};

/** Whether the grid has ground to stand on at a point (its own plane or any floor). */
const standable = (grid: WalkGrid, pt: Pt): boolean => {
  const k = cellOf(grid, pt);
  return k !== null && (!!bit(grid.pass, k) || (grid.floors ?? []).some((f) => !!bit(f, k)));
};

const dist = (a: Pt, b: Pt): number => Math.hypot(a[0] - b[0], a[1] - b[1]);

interface Laid {
  routes: Route[];
  pieces: Piece[];
  /** The yards between one stretch's end and the next's start (a cell at most), walked on land. */
  hopYd: number;
  yd: number;
}

const caches = new WeakMap<Game, Map<string, Laid | null>>();
const RUN = CONFIG.zone.pace.runYps;

/** The stretches of the line from one place to another: samples every cell, each in the zone that has ground there, then each stretch's way over its zone's grid. */
function lay(g: Game, grids: Record<string, WalkGrid>, from: Place, to: Place): Laid | null {
  const len = dist(from.at, to.at);
  const n = Math.max(1, Math.ceil(len / WALK_CELL));
  // (Only the zones of the walk's own continent: the two continents' grids share one range of coordinates.)
  const ids = Object.keys(grids).filter((id) => zoneById(g.content, id)?.extent?.map === from.map).sort();
  // Each sample goes to the zone it is in already while that zone still has ground there, else to the first zone (by id) that has, else it stays where it was.
  const runs: Array<{ zone: string; a: Pt; b: Pt }> = [];
  let cur = from.zone!;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const pt: Pt = i === 0 ? from.at : i === n ? to.at : [from.at[0] + (to.at[0] - from.at[0]) * t, from.at[1] + (to.at[1] - from.at[1]) * t];
    // The two ends are in their own zones whatever the grid says there (the way snaps them).
    const own = i === 0 ? from.zone : i === n ? to.zone : null;
    if (own) cur = own;
    else if (!(grids[cur] && standable(grids[cur], pt))) {
      const z = ids.find((id) => standable(grids[id], pt));
      if (z) cur = z;
    }
    const last = runs[runs.length - 1];
    if (last && last.zone === cur) last.b = pt;
    else runs.push({ zone: cur, a: pt, b: pt });
  }
  const routes: Route[] = [];
  const pieces: Piece[] = [];
  let yd = 0;
  let hopYd = 0;
  for (let i = 0; i < runs.length; i++) {
    const r = runs[i];
    if (!grids[r.zone]) return null;
    const route = routeBetween(g, r.a, r.b, r.zone);
    if (!route) return null;
    routes.push(route);
    pieces.push({ zone: r.zone, pts: route.pts });
    yd += route.yd;
    if (i > 0) hopYd += dist(runs[i - 1].b, r.a);
  }
  return { routes, pieces, hopYd, yd: yd + hopYd };
}

/**
 * The walk from one place to another of a different zone, over the grids of the zones the line crosses; `k` is the hero's pace. Null when a stretch has no way, or a zone has no grid (the caller
 * keeps the straight line).
 */
export function crossGround(g: Game, from: Place, to: Place, k: number): Crossing | null {
  const grids = g.content.walkGrids;
  if (!grids || !from.zone || !to.zone || from.zone === to.zone) return null;
  let cache = caches.get(g);
  if (!cache) caches.set(g, (cache = new Map()));
  // The camps to go around depend on the hero's level, so it is part of the key; the pace only prices the paths. The ends' zones are too: a master and a Town can stand on one spot yet be of two zones, and the line is laid from the ends' own (#541: the price of a trip must not depend on which was priced first).
  const key = `${from.zone}@${from.at[0]},${from.at[1]}|${to.zone}@${to.at[0]},${to.at[1]}|${g.player.level}`;
  let laid = cache.get(key);
  if (laid === undefined) {
    laid = lay(g, grids, from, to);
    if (cache.size >= 2000) cache.clear();
    cache.set(key, laid);
  }
  if (!laid) return null;
  let ms = ((laid.hopYd / RUN) * 1000) / k;
  for (const r of laid.routes) ms += routeMs(r, k);
  return { ms, yd: laid.yd, pieces: laid.pieces };
}
