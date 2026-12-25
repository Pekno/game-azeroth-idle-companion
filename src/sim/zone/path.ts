import type { TransportDef, WalkGrid } from '../../content/types.ts';
import { bit, STEP_DIRS, WALK_CELL } from '../../content/walk-grids.ts';
import { CONFIG } from '../config.ts';
import type { Game } from '../game.ts';
import type { WalkLeg } from './types.ts';
import { roadK } from '../mount.ts';
import { boardingPoint, boardWaitMs, dockState, ferriesIn } from './transport.ts';
import { zoneById } from '../../content/index.ts';
import { heroSide } from '../loot-conditions.ts';
import { aggroYd, attacksOnSight, zonePoints } from './spawns.ts';

/*
 * The paths of the walks (issue #286, docs/content/walk-grids.md). A zone's walk grid (content.walkGrids) says which 4.17-yard cells can be stood on and which are
 * swum; a path between two places of the zone is found on it and handed back as a polyline of yards with what each stretch is: land, water or a ride on a lift.
 * Everything here is integer arithmetic on the grid, so that the same path comes out on every machine and whatever the order of the calls: the costs are
 * integers (an orthogonal step 100, a diagonal 141, water 148 and 209), the heuristic is the octile distance, a tie is broken by (f, h, cell), the line-of-sight
 * smoothing is Bresenham's, and a place is put on its cell by the squared distance with (distance, row, column) breaking a tie. The points of a route are whole
 * yards. A world with no grid for the zone has no route: the walk is the straight line it was (`routeBetween` answers null: one rule, decided by the content).
 */

const Z = CONFIG.zone;
const RUN = Z.pace.runYps;
const SWIM = Z.walk.swimYps;
const LO = 100;
const LD = 141;
/** Water costs the walk's speed over the swim's more: 148 and 209. */
const WO = Math.round((LO * RUN) / SWIM);
const WD = Math.round((LD * RUN) / SWIM);

export type Pt = [number, number];

/** A stretch of a route: `land` and `water` have a length in yards (`ms` 0), a `ride` has the lift's time in ms (`yd` is its straight length, not walked). */
export interface RouteSeg {
  kind: 'land' | 'water' | 'ride';
  yd: number;
  ms: number;
  /** A `ride` that is a same-zone ferry's crossing (issue #24, `routeBetween`): the boat and the dock it lands at, for the views (a lift's ride has none). */
  boat?: {
    kind: 'ship' | 'zeppelin';
    /** The dock it lands at, and the one boarded at (Classic's names). */
    dock: string;
    from: string;
    transport: string;
    /** The stretch's own times from its start: the wait at the pier comes first (`ms` is the wait and the crossing), the transport stands there from `dockAt` (0: already docked). */
    wait: number;
    dockAt: number;
  };
}

/**
 * A walk's way: `pts` is the polyline in yards of the world (whole yards), `segs[i]` the stretch from `pts[i]` to `pts[i + 1]`. `yd` is what is walked (land and
 * swum), `landYd` and `waterYd` its two parts, `rideMs` the lifts' time. Read-only: the sim and the maps read it, nothing writes it once made.
 */
export interface Route {
  pts: Pt[];
  segs: RouteSeg[];
  yd: number;
  landYd: number;
  waterYd: number;
  rideMs: number;
}

/** The time of a route at the pace of `k` times the run speed on land (a mount, a road spell); water is swum at the swim speed whatever `k`, a lift takes its own time. */
export const routeMs = (r: Route, k: number): number => ((r.landYd / (RUN * k)) * 1000) + (r.waterYd / SWIM) * 1000 + r.rideMs;

/** The time of a leg: its route's, else its straight yards at the run speed. */
export const legMs = (leg: WalkLeg, k: number): number => leg.route ? routeMs(leg.route, k) : ((leg.yd / RUN) * 1000) / k;

/** The time of one stretch at the pace of `k` (the same arithmetic as `routeMs`). */
export const segMs = (s: RouteSeg, k: number): number => (s.kind === 'land' ? ((s.yd / (RUN * k)) * 1000) : s.kind === 'water' ? (s.yd / SWIM) * 1000 : s.ms);

/** Where a walker is on a route after `ms` ms of game time (at the pace of `k`): the stretch it is on (`seg`, the last one at the end) and its place on it. */
export function routeCut(r: Route, ms: number, k: number): { seg: number; at: Pt; f: number; into: number } {
  let left = Math.max(0, ms);
  for (let i = 0; i < r.segs.length; i++) {
    const s = r.segs[i];
    const t = segMs(s, k);
    if (left <= t && t > 0) {
      // A ferry's stretch: the hero stands at the pier for the wait, then crosses (`f` is the share of the crossing).
      const wait = s.boat?.wait ?? 0;
      const f = wait > 0 ? Math.max(0, (left - wait) / (t - wait)) : left / t;
      const a = r.pts[i];
      const b = r.pts[i + 1];
      return { seg: i, at: [Math.round(a[0] + (b[0] - a[0]) * f), Math.round(a[1] + (b[1] - a[1]) * f)], f, into: left };
    }
    left -= t;
  }
  return { seg: Math.max(0, r.segs.length - 1), at: r.pts[r.pts.length - 1], f: 1, into: 0 };
}

/**
 * The lift a `ride` stretch is, for the views (read-only): the link of the zone's grid between the stretch's two ends, whether it is a lift of the dump (`lift`: a
 * hand-made or an island's link is walked, not ridden) and whether the ride goes down. A lift's link is stored top first (`tools/walk-grids/build.ts`: `a` the top
 * platform, `b` the bottom), so the ride from `a` to `b` goes down. Null when the grid has no such link.
 */
export function rideOf(grid: WalkGrid, from: Pt, to: Pt): { lift: boolean; down: boolean } | null {
  const cell = (pt: Pt): number => Math.floor((grid.x0 - pt[0]) / WALK_CELL) * grid.cols + Math.floor((grid.y0 - pt[1]) / WALK_CELL);
  const a = cell(from);
  const b = cell(to);
  // (A link's ends are nodes, `layer * rows * cells + cell` (#321): the cell is what the route's points say.)
  const N = grid.rows * grid.cols;
  for (const l of grid.links) {
    const la = l.a % N;
    const lb = l.b % N;
    if (la === a && lb === b) return { lift: l.kind === 'lift', down: true };
    if (la === b && lb === a) return { lift: l.kind === 'lift', down: false };
  }
  return null;
}

/** Where a walker is on a route after `ms` ms of game time (at the pace of `k`): the end when the time is past it. */
export const routeAt = (r: Route, ms: number, k: number): Pt => routeCut(r, ms, k).at;

/* ---------- the grid, prepared ---------- */

interface Prepared {
  grid: WalkGrid;
  /** The links by cell: where one leads, what it costs in the walk's units and its ride in ms. */
  at: Map<number, Array<{ to: number; cost: number; ms: number; step: boolean }>>;
  /** The nearest passable cell of a cell, remembered (a pure function of the cell: the cache never changes an answer). */
  snaps: Map<number, number>;
  /** The layer a place found on a cell with several layers stands on (issue #321). */
  prefs: Map<number, number>;
}
const prepared = new WeakMap<WalkGrid, Prepared>();
function prepare(grid: WalkGrid): Prepared {
  let p = prepared.get(grid);
  if (p) return p;
  p = { grid, at: new Map(), snaps: new Map(), prefs: new Map((grid.prefs ?? []).map((q) => [q.cell, q.layer])) };
  for (const l of grid.links) {
    // A ride in the cost's units: the yards the walk would cover in its time, in cells of 100.
    const cost = Math.round(((l.ms / 1000) * RUN * LO) / WALK_CELL);
    (p.at.get(l.a) ?? p.at.set(l.a, []).get(l.a)!).push({ to: l.b, cost, ms: l.ms, step: false });
    (p.at.get(l.b) ?? p.at.set(l.b, []).get(l.b)!).push({ to: l.a, cost, ms: l.ms, step: false });
  }
  // The steps (issue #321): a floor node joins the ground cells beside it that its mask names, a step of the walk's own cost, walked as land.
  const N = grid.rows * grid.cols;
  for (const { node, mask } of grid.steps ?? []) {
    const cell = node % N;
    const r = Math.floor(cell / grid.cols);
    const c = cell - r * grid.cols;
    STEP_DIRS.forEach(([dr, dc], d) => {
      if (!(mask & (1 << d))) return;
      const ground = (r + dr) * grid.cols + c + dc;
      // A step onto a swum cell is a swum step: at the land's price a walker would zigzag between a pier and the water under it for the same cost, and the route would call it swum.
      const wet = bit(grid.water, ground);
      const cost = dr && dc ? (wet ? WD : LD) : wet ? WO : LO;
      (p!.at.get(node) ?? p!.at.set(node, []).get(node)!).push({ to: ground, cost, ms: 0, step: true });
      (p!.at.get(ground) ?? p!.at.set(ground, []).get(ground)!).push({ to: node, cost, ms: 0, step: true });
    });
  }
  prepared.set(grid, p);
  return p;
}

/* ---------- the search, on workspace arrays shared by every grid (a search is synchronous) ---------- */

const ws = {
  size: 0,
  gs: new Int32Array(0),
  from: new Int32Array(0),
  stamp: new Uint32Array(0),
  closed: new Uint32Array(0),
  cur: 0,
  hk: new Int32Array(1 << 12),
  hf: new Int32Array(1 << 12),
  hh: new Int32Array(1 << 12),
  hn: 0,
};
function reserve(n: number): void {
  if (ws.size >= n) return;
  ws.size = n;
  ws.gs = new Int32Array(n);
  ws.from = new Int32Array(n);
  ws.stamp = new Uint32Array(n);
  ws.closed = new Uint32Array(n);
  ws.cur = 0;
}
const less = (f1: number, h1: number, k1: number, f2: number, h2: number, k2: number): boolean => (f1 !== f2 ? f1 < f2 : h1 !== h2 ? h1 < h2 : k1 < k2);
function push(k: number, f: number, h: number): void {
  if (ws.hn >= ws.hk.length) {
    const grow = (a: Int32Array<ArrayBuffer>): Int32Array<ArrayBuffer> => {
      const b = new Int32Array(a.length * 2);
      b.set(a);
      return b;
    };
    ws.hk = grow(ws.hk);
    ws.hf = grow(ws.hf);
    ws.hh = grow(ws.hh);
  }
  let i = ws.hn++;
  while (i > 0) {
    const p = (i - 1) >> 1;
    if (!less(f, h, k, ws.hf[p], ws.hh[p], ws.hk[p])) break;
    ws.hk[i] = ws.hk[p];
    ws.hf[i] = ws.hf[p];
    ws.hh[i] = ws.hh[p];
    i = p;
  }
  ws.hk[i] = k;
  ws.hf[i] = f;
  ws.hh[i] = h;
}
function pop(): number {
  const k = ws.hk[0];
  const n = --ws.hn;
  const lk = ws.hk[n];
  const lf = ws.hf[n];
  const lh = ws.hh[n];
  if (n > 0) {
    let i = 0;
    for (;;) {
      let c = 2 * i + 1;
      if (c >= n) break;
      if (c + 1 < n && less(ws.hf[c + 1], ws.hh[c + 1], ws.hk[c + 1], ws.hf[c], ws.hh[c], ws.hk[c])) c++;
      if (!less(ws.hf[c], ws.hh[c], ws.hk[c], lf, lh, lk)) break;
      ws.hk[i] = ws.hk[c];
      ws.hf[i] = ws.hf[c];
      ws.hh[i] = ws.hh[c];
      i = c;
    }
    ws.hk[i] = lk;
    ws.hf[i] = lf;
    ws.hh[i] = lh;
  }
  return k;
}

/** What the searches cost, counted and never read by the game: the searches run and the cells they opened (closed). The same on every machine, unlike a time: the planner's tests pin a ceiling on them (#541). */
export const searchStats = { searches: 0, cells: 0 };

/** The cells of the cheapest way from cell `s` to cell `t`, or null when there is none (a path that does not exist cannot happen on a grid made by the tool: its passable cells are one land). */
function search(p: Prepared, s: number, t: number, ghost: boolean, dry: boolean, danger: Int32Array | null): number[] | null {
  const g = p.grid;
  const W = g.cols;
  const H = g.rows;
  const N = W * H;
  reserve(N * (1 + (g.floors?.length ?? 0)));
  const cur = ++ws.cur;
  ws.hn = 0;
  searchStats.searches++;
  const tp = t % N;
  const tr = (tp / W) | 0;
  const tc = tp - tr * W;
  const heur = (r: number, c: number): number => {
    const dr = Math.abs(r - tr);
    const dc = Math.abs(c - tc);
    const lo = dr < dc ? dr : dc;
    return lo * LD + (dr + dc - 2 * lo) * LO;
  };
  const sp = s % N;
  const sr = (sp / W) | 0;
  ws.gs[s] = 0;
  ws.stamp[s] = cur;
  ws.from[s] = -1;
  const h0 = heur(sr, sp - sr * W);
  push(s, h0, h0);
  while (ws.hn) {
    const k = pop();
    if (ws.closed[k] === cur) continue;
    ws.closed[k] = cur;
    searchStats.cells++;
    if (k === t) break;
    // A node is a cell of the ground's layer, or `N + cell` of the floors' (issue #321): a walker stays on its layer, the steps and the links change it.
    const layer = (k / N) | 0;
    const lay = layer * N;
    const plane = layer ? g.floors![layer - 1] : g.pass;
    const kp = k - lay;
    const r = (kp / W) | 0;
    const c = kp - r * W;
    const gk = ws.gs[k];
    const wk = lay ? 0 : bit(g.water, kp);
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (!dr && !dc) continue;
        const rr = r + dr;
        const cc = c + dc;
        if (rr < 0 || cc < 0 || rr >= H || cc >= W) continue;
        const np = rr * W + cc;
        const nk = np + lay;
        if (ws.closed[nk] === cur || !bit(plane, np)) continue;
        // A dry walk (the way to a ship's pier, issue #306) never enters a water cell of the ground's layer.
        if (dry && !lay && bit(g.water, np)) continue;
        const diag = dr !== 0 && dc !== 0;
        // No cutting a corner: a diagonal step needs both cells beside it.
        if (diag && (!bit(plane, r * W + cc) || !bit(plane, rr * W + c))) continue;
        // A ghost walks on the water as on the land (Classic's Ghost aura): no dearer step there.
        const wet = ghost ? 0 : (lay ? 0 : bit(g.water, np)) | wk;
        const ng = gk + (diag ? (wet ? WD : LD) : wet ? WO : LO) + (danger ? danger[np] : 0);
        if (ws.stamp[nk] !== cur || ng < ws.gs[nk]) {
          ws.stamp[nk] = cur;
          ws.gs[nk] = ng;
          ws.from[nk] = k;
          const h = heur(rr, cc);
          push(nk, ng + h, h);
        }
      }
    }
    const rides = p.at.get(k);
    if (rides) {
      for (const l of rides) {
        if (ws.closed[l.to] === cur) continue;
        const ng = gk + l.cost + (danger ? danger[l.to % N] : 0);
        if (ws.stamp[l.to] !== cur || ng < ws.gs[l.to]) {
          ws.stamp[l.to] = cur;
          ws.gs[l.to] = ng;
          ws.from[l.to] = k;
          const lp = l.to % N;
          const tr2 = (lp / W) | 0;
          const h = heur(tr2, lp - tr2 * W);
          push(l.to, ng + h, h);
        }
      }
    }
  }
  if (ws.closed[t] !== cur) return null;
  const cells: number[] = [];
  for (let k = t; k !== -1; k = ws.from[k]) cells.push(k);
  return cells.reverse();
}

/** Whether the straight line between two cells crosses only passable cells of one medium (all land, or all water), with no corner cut: Bresenham's, integers. */
function clear(g: WalkGrid, a0: number, b0: number, ghost: boolean, danger: Int32Array | null = null): boolean {
  const W = g.cols;
  const N = W * g.rows;
  // Two nodes of different layers are never in sight of each other; the floors' layer has no water.
  const layer = (a0 / N) | 0;
  if (layer !== ((b0 / N) | 0)) return false;
  const lay = layer * N;
  const plane = layer ? g.floors![layer - 1] : g.pass;
  const a = a0 - lay;
  const b = b0 - lay;
  const r0 = (a / W) | 0;
  const c0 = a - r0 * W;
  const r1 = (b / W) | 0;
  const c1 = b - r1 * W;
  const dr = Math.abs(r1 - r0);
  const dc = Math.abs(c1 - c0);
  const sr = r0 < r1 ? 1 : -1;
  const sc = c0 < c1 ? 1 : -1;
  const bitw = (k: number): number => (lay ? 0 : bit(g.water, k));
  const wet = ghost ? 0 : bitw(a);
  let err = dc - dr;
  let r = r0;
  let c = c0;
  while (r !== r1 || c !== c1) {
    const e2 = 2 * err;
    let nr = r;
    let nc = c;
    if (e2 > -dr) {
      err -= dr;
      nc += sc;
    }
    if (e2 < dc) {
      err += dc;
      nr += sr;
    }
    if (danger && danger[nr * W + nc] > 0) return false;
    if (nr !== r && nc !== c && (!bit(plane, r * W + nc) || !bit(plane, nr * W + c) || (!ghost && (bitw(r * W + nc) !== wet || bitw(nr * W + c) !== wet)))) return false;
    r = nr;
    c = nc;
    const k = r * W + c;
    if (!bit(plane, k) || (!ghost && bitw(k) !== wet)) return false;
  }
  return true;
}

const centre = (g: WalkGrid, node: number): Pt => {
  const k = node % (g.rows * g.cols);
  const r = Math.floor(k / g.cols);
  return [Math.round(g.x0 - (r + 0.5) * WALK_CELL), Math.round(g.y0 - (k - r * g.cols + 0.5) * WALK_CELL)];
};

/** The cells of a search, smoothed (a shortcut never crosses a cell the camps' cost marks: the path that went round a camp is not straightened through it, #499): the line-of-sight shortcuts inside a medium, the lifts and each step between land and water kept as they are. */
function smooth(p: Prepared, cells: number[], ghost: boolean, danger: Int32Array | null = null): number[] {
  const g = p.grid;
  const N = g.rows * g.cols;
  const out = [cells[0]];
  let a = 0;
  while (a < cells.length - 1) {
    let b = cells.length - 1;
    // A hop (a lift) is never skipped over: the next cell after it is a step of its own.
    const hop = (i: number): boolean => !!p.at.get(cells[i])?.some((l) => l.to === cells[i + 1]) && (!adjacent(g, cells[i], cells[i + 1]) || ((cells[i] / N) | 0) !== ((cells[i + 1] / N) | 0));
    while (b > a + 1) {
      let ok = clear(g, cells[a], cells[b], ghost, danger);
      for (let i = a; ok && i < b; i++) if (hop(i)) ok = false;
      if (ok) break;
      b--;
    }
    out.push(cells[b]);
    a = b;
  }
  return out;
}
const adjacent = (g: WalkGrid, a0: number, b0: number): boolean => {
  const N = g.rows * g.cols;
  const a = a0 % N;
  const b = b0 % N;
  const ar = Math.floor(a / g.cols);
  const br = Math.floor(b / g.cols);
  return Math.abs(ar - br) <= 1 && Math.abs(a - ar * g.cols - (b - br * g.cols)) <= 1;
};

/** The nearest passable cell to a cell (by squared distance, then row, then column), searching ever wider: the grid's own passable cells are one land, so there is always one. */
function snap(p: Prepared, r: number, c: number): number | null {
  const g = p.grid;
  const N = g.rows * g.cols;
  const inGrid = r >= 0 && c >= 0 && r < g.rows && c < g.cols;
  const key = r * g.cols + c;
  // A cell with one layer passable is that layer's node; one with both is the ground's, unless a place was found on its floor (the `top` plane, issue #321).
  const any = (k: number): boolean => !!bit(g.pass, k) || (g.floors ?? []).some((f) => !!bit(f, k));
  const node = (k: number): number => {
    const want = p.prefs.get(k);
    if (want !== undefined) return want * N + k;
    if (bit(g.pass, k)) return k;
    const l = (g.floors ?? []).findIndex((f) => !!bit(f, k));
    return (l + 1) * N + k;
  };
  if (inGrid) {
    if (any(key)) return node(key);
    const hit = p.snaps.get(key);
    if (hit !== undefined) return hit;
  }
  const max = Math.max(g.rows, g.cols) + Math.max(Math.abs(r - g.rows / 2), Math.abs(c - g.cols / 2));
  let best = -1;
  let bd = 0;
  for (let R = 1; R <= max; R++) {
    if (best >= 0 && R * R > bd) break;
    for (let dr = -R; dr <= R; dr++) {
      const rr = r + dr;
      if (rr < 0 || rr >= g.rows) continue;
      const edge = Math.abs(dr) === R;
      for (let dc = -R; dc <= R; dc += edge ? 1 : 2 * R) {
        const cc = c + dc;
        if (cc < 0 || cc >= g.cols) continue;
        const k = rr * g.cols + cc;
        if (!any(k)) continue;
        const d2 = dr * dr + dc * dc;
        if (best < 0 || d2 < bd || (d2 === bd && k < best)) {
          best = k;
          bd = d2;
        }
      }
    }
  }
  if (best < 0) return null;
  if (inGrid) p.snaps.set(key, node(best));
  return node(best);
}

/** The node a place stands on: its cell's on `layer` when that floor holds it, else the nearest passable one (`snap`). */
function nodeAt(grid: WalkGrid, pt: Pt, layer: number | undefined): number | null {
  const r = Math.floor((grid.x0 - pt[0]) / WALK_CELL);
  const c = Math.floor((grid.y0 - pt[1]) / WALK_CELL);
  const k = r * grid.cols + c;
  if (layer && r >= 0 && c >= 0 && r < grid.rows && c < grid.cols && grid.floors?.[layer - 1] && bit(grid.floors[layer - 1], k)) return layer * grid.rows * grid.cols + k;
  return snap(prepare(grid), r, c);
}

/* ---------- the dry pockets (#405) ---------- */

const pockets = new WeakMap<WalkGrid, Int32Array>();

/**
 * The grid's dry pockets (issue #405): each node (`search`'s numbering, `layer * rows * cols + cell`) labelled with the piece of land a walker reaches from it without swimming, over the moves a `dry` search may
 * make. A swum ground cell and an impassable node are -1. Labelled in the node order, so the same grid gets the same labels, once per grid.
 */
function dryPockets(grid: WalkGrid): Int32Array {
  let labels = pockets.get(grid);
  if (labels) return labels;
  const p = prepare(grid);
  const W = grid.cols;
  const H = grid.rows;
  const N = W * H;
  const all = N * (1 + (grid.floors?.length ?? 0));
  labels = new Int32Array(all).fill(-1);
  const queue = new Int32Array(all);
  const swum = (k: number): boolean => k < N && !!bit(grid.water, k);
  let tail = 0;
  let count = 0;
  const visit = (k: number): void => {
    if (labels![k] >= 0 || swum(k)) return;
    labels![k] = count;
    queue[tail++] = k;
  };
  for (let first = 0; first < all; first++) {
    const l0 = (first / N) | 0;
    if (labels[first] >= 0 || swum(first) || !bit(l0 ? grid.floors![l0 - 1] : grid.pass, first - l0 * N)) continue;
    let head = 0;
    tail = 0;
    visit(first);
    while (head < tail) {
      const k = queue[head++];
      const layer = (k / N) | 0;
      const plane = layer ? grid.floors![layer - 1] : grid.pass;
      const kp = k - layer * N;
      const r = (kp / W) | 0;
      const c = kp - r * W;
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          const rr = r + dr;
          const cc = c + dc;
          if ((!dr && !dc) || rr < 0 || cc < 0 || rr >= H || cc >= W || !bit(plane, rr * W + cc)) continue;
          // No cutting a corner, as in `search`.
          if (dr && dc && (!bit(plane, r * W + cc) || !bit(plane, rr * W + c))) continue;
          visit(rr * W + cc + layer * N);
        }
      }
      for (const link of p.at.get(k) ?? []) visit(link.to);
    }
    count++;
  }
  pockets.set(grid, labels);
  return labels;
}

/** The nearest dry node to a cell, itself included, in `snap`'s order (squared distance, then row, then column; the ground before the floors of one cell), or null when the grid has none. */
function nearestDry(grid: WalkGrid, r: number, c: number): number | null {
  const labels = dryPockets(grid);
  const N = grid.rows * grid.cols;
  const layers = 1 + (grid.floors?.length ?? 0);
  const max = Math.max(grid.rows, grid.cols);
  let best = -1;
  let bk = 0;
  let bd = 0;
  for (let R = 0; R <= max; R++) {
    if (best >= 0 && R * R > bd) break;
    for (let dr = -R; dr <= R; dr++) {
      const rr = r + dr;
      if (rr < 0 || rr >= grid.rows) continue;
      const edge = Math.abs(dr) === R;
      for (let dc = -R; dc <= R; dc += edge ? 1 : 2 * R) {
        const cc = c + dc;
        if (cc < 0 || cc >= grid.cols) continue;
        const k = rr * grid.cols + cc;
        const d2 = dr * dr + dc * dc;
        if (best >= 0 && (d2 > bd || (d2 === bd && k >= bk))) continue;
        for (let l = 0; l < layers; l++) {
          if (labels[l * N + k] < 0) continue;
          [best, bk, bd] = [l * N + k, k, d2];
          break;
        }
      }
    }
  }
  return best < 0 ? null : best;
}

/**
 * The dry pocket a place of a zone is in (issue #405): its node's (the one a route starts from, `routeBase`), or, for a place in the water, the pocket of the nearest dry node, whatever the side. `layer` is the
 * one the place stands on (a pier's deck). Null when the content has no grid for the zone. A label only compares with the others of the same grid.
 */
export function dryPocketAt(g: Game, zone: string, pt: Pt, layer?: number): number | null {
  const grid = g.content.walkGrids?.[zone];
  if (!grid) return null;
  const node = nodeAt(grid, pt, layer);
  if (node === null) return null;
  const labels = dryPockets(grid);
  if (labels[node] >= 0) return labels[node];
  const cell = node % (grid.rows * grid.cols);
  const dry = nearestDry(grid, Math.floor(cell / grid.cols), cell % grid.cols);
  return dry === null ? null : labels[dry];
}

/* ---------- the camps to go around (#499, step 6) ---------- */

const dangers = new WeakMap<Game, Map<string, Int32Array | null>>();

/**
 * The extra cost of each cell of a zone's ground for a hero of his level (the owner, 2026-12-18: « the grid is a cost on the path, heavier where the monsters out-level him »; 2026-12-21, #514: « skirt every
 * camp, note that lower level should have a lower aggro radius »), or null when no monster of the zone attacks him on sight. A spawn point whose monster attacks him on sight (`attacksOnSight`) adds
 * `avoid.perCell + avoid.perLevel * (levels above the hero)` to every cell within its `aggroYd`, the range that monster would really pull him from (it shrinks a yard for each level it is below him); where several reach a cell
 * the dearest counts (a sum would make a crowded camp a wall). It ignores what is down, on purpose: a path stays a function of the cells and the level, so it can be cached, and a camp emptied for a while is still a place to go round.
 * Cached per game, zone and level.
 */
function dangerCost(g: Game, zone: string, grid: WalkGrid): Int32Array | null {
  const L = g.player.level;
  if (typeof L !== 'number') return null;
  const key = `${zone}|${L}`;
  let by = dangers.get(g);
  if (!by) dangers.set(g, (by = new Map()));
  if (by.has(key)) return by.get(key)!;
  const A = Z.route.avoid;
  const zd = zoneById(g.content, zone);
  let over: Int32Array | null = null;
  const side = heroSide(g);
  for (const pt of zd ? zonePoints(zd) : []) {
    const lvl = Math.round((pt.mob.level[0] + pt.mob.level[1]) / 2);
    // (a monster that does not attack him on sight, a boar, is nothing to go round)
    if (!attacksOnSight(pt.mob, side)) continue;
    const cost = A.perCell + A.perLevel * Math.max(0, lvl - L);
    // (a cell's width more than the range: the smoothed line between two cells can graze the edge of a cell it is not counted in)
    const rad = aggroYd(pt.mob, L) + WALK_CELL;
    const r0 = Math.floor((grid.x0 - pt.at[0]) / WALK_CELL);
    const c0 = Math.floor((grid.y0 - pt.at[1]) / WALK_CELL);
    const reach = Math.ceil(rad / WALK_CELL);
    for (let r = Math.max(0, r0 - reach); r <= Math.min(grid.rows - 1, r0 + reach); r++) {
      for (let c = Math.max(0, c0 - reach); c <= Math.min(grid.cols - 1, c0 + reach); c++) {
        const dx = (r + 0.5) * WALK_CELL - (grid.x0 - pt.at[0]);
        const dy = (c + 0.5) * WALK_CELL - (grid.y0 - pt.at[1]);
        if (dx * dx + dy * dy > rad * rad) continue;
        over ??= new Int32Array(grid.rows * grid.cols);
        if (over[r * grid.cols + c] < cost) over[r * grid.cols + c] = cost;
      }
    }
  }
  by.set(key, over);
  return over;
}

/* ---------- the routes ---------- */

/** The routes between two cells already made in this game (a pure function of the cells: emptied when full, nothing is saved). */
const caches = new WeakMap<Game, Map<string, { cells: Pt[]; segs: RouteSeg[] } | null>>();

const dist = (a: Pt, b: Pt): number => Math.sqrt((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2);

/** The core between two cells: the smoothed polyline from the centre of the first to the centre of the second, with what each stretch is. */
function core(p: Prepared, s: number, t: number, ghost: boolean, dry: boolean, danger: Int32Array | null): { cells: Pt[]; segs: RouteSeg[] } | null {
  const g = p.grid;
  const path = search(p, s, t, ghost, dry, danger);
  if (!path) return null;
  const keep = smooth(p, path, ghost, danger);
  const pts = keep.map((k) => centre(g, k));
  const segs: RouteSeg[] = [];
  for (let i = 0; i + 1 < keep.length; i++) {
    const a = keep[i];
    const b = keep[i + 1];
    const yd = dist(pts[i], pts[i + 1]);
    const link = p.at.get(a)?.find((l) => l.to === b);
    const N = g.rows * g.cols;
    if (link && !link.step && (!adjacent(g, a, b) || ((a / N) | 0) !== ((b / N) | 0))) segs.push({ kind: 'ride', yd, ms: link.ms });
    else segs.push({ kind: !ghost && ((a < N && bit(g.water, a)) || (b < N && bit(g.water, b))) ? 'water' : 'land', yd, ms: 0 });
  }
  return { cells: pts, segs };
}

/**
 * The way from one place of the hero's zone to another: null when the content has no grid for the zone (the walk is the straight line). Each end is put on the
 * nearest passable cell (a place the terrain does not hold, a cave or an upper floor, is reached by a straight stub of the real distance from that cell), the path
 * between the two cells is the grid's (cached by the pair), and the stubs close the polyline. A `ghost` walks on the water as on the land (Classic's Ghost aura, issue
 * #302): its water costs what land does, and its route has no `water` stretch (its time is its yards at the run speed). A `dry` route never swims (issue #306, the owner,
 * 2026-12-09: a ship is boarded from its pier): it is null when no dry way leads there; the quicker swim is kept for every other route. `layers` names the layer a place
 * stands on (a pier's deck is a floor over a water cell, which a place takes by x and y for the water): the node is that floor's when it holds the cell, else as usual.
 */
function routeBase(g: Game, from: Pt, to: Pt, zone: string, ghost: boolean, dry: boolean, layers?: [from?: number, to?: number]): Route | null {
  const grid = g.content.walkGrids?.[zone];
  if (!grid) return null;
  const p = prepare(grid);
  const cell = (pt: Pt): [number, number] => [Math.floor((grid.x0 - pt[0]) / WALK_CELL), Math.floor((grid.y0 - pt[1]) / WALK_CELL)];
  const [ar, ac] = cell(from);
  const [br, bc] = cell(to);
  const N = grid.rows * grid.cols;
  const sa = nodeAt(grid, from, layers?.[0]);
  const sb = nodeAt(grid, to, layers?.[1]);
  if (sa === null || sb === null) return null;
  let cache = caches.get(g);
  if (!cache) caches.set(g, (cache = new Map()));
  // A ghost runs straight to its body and a dry walk is the way to a pier (its length is the world's, not the hero's): they avoid nothing. The others go around every camp that attacks the hero on sight, so the hero's level is part of the key.
  const danger = ghost || dry ? null : dangerCost(g, zone, grid);
  const key = `${zone}|${sa}|${sb}${ghost ? '|g' : ''}${dry ? '|d' : ''}${danger ? `|L${g.player.level}` : ''}`;
  let mid = cache.get(key);
  if (mid === undefined) {
    // A pair with no way is kept too (null): the search of an unreachable cell walks the whole grid (≈ 100 ms), and the route asks for the same one at each replan (#481).
    const made = sa === sb ? { cells: [centre(grid, sa)], segs: [] } : core(p, sa, sb, ghost, dry, danger);
    if (cache.size >= Z.walk.path.cacheMax) cache.clear();
    cache.set(key, (mid = made));
  }
  if (!mid) return null;
  const pts: Pt[] = [];
  const segs: RouteSeg[] = [];
  const medium = (k: number): 'land' | 'water' => (!ghost && k < N && bit(grid.water, k) ? 'water' : 'land');
  const add = (pt: Pt, kind: RouteSeg['kind'], ms = 0): void => {
    const last = pts[pts.length - 1];
    // (A lift between the two layers of one cell is a ride of no length: kept.)
    if (last && last[0] === pt[0] && last[1] === pt[1] && kind !== 'ride') return;
    if (last) segs.push({ kind, yd: dist(last, pt), ms });
    pts.push(pt);
  };
  const a: Pt = [Math.round(from[0]), Math.round(from[1])];
  const b: Pt = [Math.round(to[0]), Math.round(to[1])];
  pts.push(a);
  // A stub is walked on land, unless the place stands on the very cell it was put on and that cell is water.
  add(mid.cells[0], sa === ar * grid.cols + ac ? medium(sa) : 'land');
  for (let i = 0; i < mid.segs.length; i++) add(mid.cells[i + 1], mid.segs[i].kind, mid.segs[i].ms);
  add(b, sb === br * grid.cols + bc ? medium(sb) : 'land');
  let landYd = 0;
  let waterYd = 0;
  let rideMs = 0;
  for (const s of segs) {
    if (s.kind === 'land') landYd += s.yd;
    else if (s.kind === 'water') waterYd += s.yd;
    else rideMs += s.ms;
  }
  return { pts, segs, yd: landYd + waterYd, landYd, waterYd, rideMs };
}

/** Two routes end to end (the second starts where the first stops): one polyline, its stretches and yards summed. */
function joinRoutes(a: Route, b: Route): Route {
  return { pts: [...a.pts, ...b.pts.slice(1)], segs: [...a.segs, ...b.segs], yd: a.yd + b.yd, landYd: a.landYd + b.landYd, waterYd: a.waterYd + b.waterYd, rideMs: a.rideMs + b.rideMs };
}

/** Where a place in the water swims to (#405): the nearest dry node of its cell, whatever the side; null when its own node is not a swum cell. */
function shoreOf(grid: WalkGrid, pt: Pt, layer: number | undefined): { at: Pt; layer: number } | null {
  const N = grid.rows * grid.cols;
  const node = nodeAt(grid, pt, layer);
  if (node === null || node >= N || !bit(grid.water, node)) return null;
  const dry = nearestDry(grid, Math.floor(node / grid.cols), node % grid.cols);
  return dry === null ? null : { at: centre(grid, dry), layer: Math.floor(dry / N) };
}

/** The route that boards `t` at its dock `end`: `walkA` to the pier, the wait for the boat at the game time he reaches it and the crossing as one `ride` stretch, then `walkB` from the other pier. */
function ferryRoute(g: Game, t: TransportDef, end: 0 | 1, walkA: Route, walkB: Route, k: number): Route {
  const atPier = g.time + routeMs(walkA, k);
  const wait = boardWaitMs(t, end, atPier);
  const ds = dockState(t, end, atPier);
  const ms = wait + t.rideMs[end];
  const seg: RouteSeg = { kind: 'ride', yd: dist(walkA.pts[walkA.pts.length - 1], walkB.pts[0]), ms, boat: { kind: t.kind, dock: t.docks[1 - end].name, from: t.docks[end].name, transport: t.id, wait, dockAt: ds.docked ? 0 : ds.toArriveMs } };
  return {
    pts: [...walkA.pts, ...walkB.pts],
    segs: [...walkA.segs, seg, ...walkB.segs],
    yd: walkA.yd + walkB.yd,
    landYd: walkA.landYd + walkB.landYd,
    waterYd: walkA.waterYd + walkB.waterYd,
    rideMs: walkA.rideMs + walkB.rideMs + ms,
  };
}

/**
 * The quickest way across a ferry's water that the hero must take (#405, the owner: « Alliance: ferry only »): a walk whose start is in the dry pocket of one pier and its end in the other pier's (two different pockets,
 * `dryPocketAt`) boards the boat, whatever the swim would cost. A start in the water first swims to the nearest dry cell, whatever the side; the walk from the landing pier is dry unless the target stands in
 * water. Null when the walk crosses no ferry's water, or no such way can be built (no pier, no walk to it).
 */
function forcedFerry(g: Game, ferries: readonly TransportDef[], from: Pt, to: Pt, zone: string, k: number, layers?: [from?: number, to?: number]): Route | null {
  const grid = g.content.walkGrids![zone];
  const fromPocket = dryPocketAt(g, zone, from, layers?.[0]);
  const toPocket = dryPocketAt(g, zone, to, layers?.[1]);
  let best: Route | null = null;
  for (const t of ferries) {
    for (const end of [0, 1] as const) {
      const a = boardingPoint(g, t, end);
      const b = boardingPoint(g, t, (1 - end) as 0 | 1);
      if (!a || !b) continue;
      const near = dryPocketAt(g, zone, a.at, a.layer);
      const far = dryPocketAt(g, zone, b.at, b.layer);
      if (near === far || fromPocket !== near || toPocket !== far) continue;
      const shore = shoreOf(grid, from, layers?.[0]);
      const swim = shore && routeBase(g, from, shore.at, zone, false, false, [layers?.[0], shore.layer]);
      const toPier = routeBase(g, shore ? shore.at : from, a.at, zone, false, true, [shore ? shore.layer : layers?.[0], a.layer]);
      if (!toPier || (shore && !swim)) continue;
      const walkA = swim ? joinRoutes(swim, toPier) : toPier;
      // (A target in the water has no dry way: not searched, a failed search walks the whole grid.)
      const walkB =
        (shoreOf(grid, to, layers?.[1]) ? null : routeBase(g, b.at, to, zone, false, true, [b.layer, layers?.[1]])) ?? routeBase(g, b.at, to, zone, false, false, [b.layer, layers?.[1]]);
      if (!walkB) continue;
      const out = ferryRoute(g, t, end, walkA, walkB, k);
      if (!best || routeMs(out, k) < routeMs(best, k)) best = out;
    }
  }
  return best;
}

/**
 * The way from one place of a zone to another (issue #24): the grid's own way (`routeBase`, above) or, in a zone a same-zone ferry of the hero's side crosses (Feralas' Feathermoon ferry, `ferriesIn`), a way that
 * boards it. **A walk from one pier's dry land to the other's always takes the boat** (#405, the owner: « Alliance: ferry only »: `forcedFerry`), even when the swim is quicker; when no such way can be built,
 * it is the rule of every other walk. Any other walk boards it only when that is quicker at the hero's own pace (`roadK`, the walk's): the dry walk to the pier of one end (`boardingPoint`: a boat is boarded from its
 * pier, never from the water, the owner, 2026-12-09), the crossing as one `ride` stretch of the transport's `rideMs` (and the real wait for it, `boardWaitMs`, at the game time the hero reaches the pier: the stretch's `ms` is the wait and the crossing), and the walk from the
 * other pier (the quicker swim kept). A ghost and a `dry` route never take it. A function of the cells, the hero's pace and the clock (the base routes it is made of are cached by cells; the ferry's pieces are put together each call).
 */
export function routeBetween(g: Game, from: Pt, to: Pt, zone: string = g.player.zone, ghost = false, dry = false, layers?: [from?: number, to?: number]): Route | null {
  const base = routeBase(g, from, to, zone, ghost, dry, layers);
  if (!base || ghost || dry) return base;
  const ferries = ferriesIn(g, zone);
  if (!ferries.length) return base;
  // The hero's own pace for this walk (a mount, a road spell), as the walk itself will be made: the choice is made at that speed, and the wait at the pier is the one the clock gives when he gets there.
  const k = roadK(g);
  const forced = forcedFerry(g, ferries, from, to, zone, k, layers);
  if (forced) return forced;
  let best: Route = base;
  let bestMs = routeMs(base, k);
  for (const t of ferries) {
    for (const end of [0, 1] as const) {
      const a = boardingPoint(g, t, end);
      const b = boardingPoint(g, t, (1 - end) as 0 | 1);
      if (!a || !b) continue;
      // The cheapest it could be, the straight lines at his pace and no wait: a ferry that cannot beat the walk even so is not searched.
      if (((dist(from, a.at) + dist(b.at, to)) / (RUN * k)) * 1000 + t.rideMs[end] >= bestMs) continue;
      const walkA = routeBase(g, from, a.at, zone, false, true, [layers?.[0], a.layer]);
      if (!walkA) continue;
      const walkB = routeBase(g, b.at, to, zone, false, false, [b.layer, layers?.[1]]);
      if (!walkB) continue;
      const out = ferryRoute(g, t, end, walkA, walkB, k);
      const total = routeMs(out, k);
      if (total < bestMs) [best, bestMs] = [out, total];
    }
  }
  return best;
}
