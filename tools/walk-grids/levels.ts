import { WALK_CELL } from '../../src/content/walk-grids.ts';
import type { Frame } from './grid.ts';

/*
 * The levels of a zone's cells (issue #321, docs/content/walk-grids.md, Â« The levels Â»). A cell of the plane grid has one ground (the terrain, when it can be
 * stood on) and any number of deck levels over it (the floors of the bridges, mesas, tunnels and towns, each at the heights its triangles have there). The terrain
 * has a height under every cell and the decks have theirs, so **two neighbours are joined only when a walker can step from the height of one to the height of the
 * other**: the climb between two cells is walkable when its slope is, the grid's own limit (60 degrees) for a step that involves the ground, and the client's own
 * floor limit (75 degrees, a WMO deck's) between two floors. This file builds that graph of levels (a node is a cell's ground or one of its deck levels) and its
 * connected pieces; build.ts decides what the plane keeps of it.
 */

/** The slope, in degrees, of the climb between a floor and the ground (or the ground and itself, at the same cell): the grid's slope limit. */
export const STEP_GROUND_DEG = 50;
/** The slope of the climb between two floors: the limit of a WMO deck's own floors. */
export const STEP_DECK_DEG = 50;

export interface LevelGraph {
  /** Cells of the plane. */
  n: number;
  /** Nodes: the first `n` are the cells' grounds (`ground[k]` says which exist), the rest the deck levels, numbered cell by cell. */
  nodes: number;
  cell: Int32Array;
  lo: Float32Array;
  hi: Float32Array;
  /** The first deck node of a cell (`n + i`) and how many it has. */
  first: Int32Array;
  count: Uint8Array;
  /** The ground node of each cell exists (1) or not. */
  ground: Uint8Array;
  /** A deck node (numbered from `n`) that is its cell's ground: a floor within a step of it. */
  merged: Uint8Array;
  /** Union-find over the nodes: a node's piece is `find(node)`. */
  parent: Int32Array;
}

export function find(g: LevelGraph, a: number): number {
  let r = a;
  while (g.parent[r] !== r) r = g.parent[r];
  while (g.parent[a] !== r) {
    const p = g.parent[a];
    g.parent[a] = r;
    a = p;
  }
  return r;
}

export function union(g: LevelGraph, a: number, b: number): void {
  const ra = find(g, a);
  const rb = find(g, b);
  if (ra === rb) return;
  // The smaller index is the root: the pieces' names do not depend on the order of the unions.
  if (ra < rb) g.parent[rb] = ra;
  else g.parent[ra] = rb;
}

/** The nodes of a cell: its ground (when it has one), then its deck levels. */
export function nodesOf(g: LevelGraph, k: number): number[] {
  const out: number[] = [];
  if (g.ground[k]) out.push(k);
  for (let i = 0; i < g.count[k]; i++) out.push(g.first[k] + i);
  return out;
}

/** Whether a walker can step from node `u` to node `v`, `diag` cells apart in the plan or orthogonal: two grounds always (the cell's own slope was judged), else the climb between them is walkable. */
export function canStep(g: LevelGraph, u: number, v: number, diag: boolean): boolean {
  const du = u >= g.n;
  const dv = v >= g.n;
  if (!du && !dv) return true;
  return climbs(apart(g.lo[u], g.hi[u], g.lo[v], g.hi[v]), diag ? WALK_CELL * Math.SQRT2 : WALK_CELL, du && dv ? STEP_DECK_DEG : STEP_GROUND_DEG);
}

/** The climb between two floors, `gap` yards apart in height, `dist` yards apart in the plan, is one a walker makes at `deg` degrees. */
const climbs = (gap: number, dist: number, deg: number): boolean => gap <= dist * Math.tan((deg * Math.PI) / 180) + 1e-6;
/** The height between two floors: of their middles (a sloped floor spans several yards in a cell; a walker steps from the middle of one cell to the middle of the next, as the slope limit reads the cell). */
const apart = (alo: number, ahi: number, blo: number, bhi: number): number => Math.abs((alo + ahi) / 2 - (blo + bhi) / 2);

/**
 * The graph of levels. `ground[k]` is 1 where the terrain can be stood on, `surface[k]` the height a walker has there; `levels` are the decks' heights per cell
 * (terrain.ts). `pass[k]` is the plane's passability (ground or deck), which the corner rule reads as the sim's search does. A deck level within a step of its own
 * cell's ground is that ground (a dock, a low bridge, a floor at the terrain's height); one higher is a node of its own.
 */
export function levelGraph(f: Frame, ground: Uint8Array, surface: Float32Array, levels: ReadonlyMap<number, ReadonlyArray<readonly [number, number]>>, pass: Uint8Array): LevelGraph {
  const n = f.rows * f.cols;
  const keys = [...levels.keys()].sort((a, b) => a - b);
  let decks = 0;
  for (const k of keys) decks += levels.get(k)!.length;
  const nodes = n + decks;
  const g: LevelGraph = { n, nodes, cell: new Int32Array(nodes), lo: new Float32Array(nodes), hi: new Float32Array(nodes), first: new Int32Array(n).fill(-1), count: new Uint8Array(n), ground, merged: new Uint8Array(decks), parent: new Int32Array(nodes) };
  for (let i = 0; i < nodes; i++) g.parent[i] = i;
  for (let k = 0; k < n; k++) {
    g.cell[k] = k;
    g.lo[k] = g.hi[k] = surface[k];
  }
  let id = n;
  for (const k of keys) {
    const list = [...levels.get(k)!].sort((a, b) => a[0] - b[0]);
    g.first[k] = id;
    g.count[k] = list.length;
    for (const [lo, hi] of list) {
      g.cell[id] = k;
      g.lo[id] = lo;
      g.hi[id] = hi;
      id++;
    }
  }
  // A deck level within a step of its own cell's ground is that ground.
  for (const k of keys) {
    if (!ground[k]) continue;
    for (let i = 0; i < g.count[k]; i++) {
      const d = g.first[k] + i;
      if (climbs(apart(g.lo[d], g.hi[d], surface[k], surface[k]), WALK_CELL / 2, STEP_GROUND_DEG)) {
        union(g, k, d);
        g.merged[d - n] = 1;
      }
    }
  }
  // Neighbours, each pair once (the four forward directions of the eight).
  const W = f.cols;
  const H = f.rows;
  const dirs = [[0, 1], [1, -1], [1, 0], [1, 1]];
  const both = (a: number, b: number): void => {
    const na = nodesOf(g, a);
    const nb = nodesOf(g, b);
    const diag = Math.abs(((a / W) | 0) - ((b / W) | 0)) === 1 && a % W !== b % W;
    for (const u of na) {
      for (const v of nb) {
        if (find(g, u) === find(g, v)) continue;
        if (canStep(g, u, v, diag)) union(g, u, v);
      }
    }
  };
  for (let r = 0; r < H; r++) {
    for (let c = 0; c < W; c++) {
      const k = r * W + c;
      if (!pass[k]) continue;
      for (const [dr, dc] of dirs) {
        const rr = r + dr;
        const cc = c + dc;
        if (rr < 0 || cc < 0 || rr >= H || cc >= W) continue;
        const nk = rr * W + cc;
        if (!pass[nk]) continue;
        if (dr && dc && (!pass[r * W + cc] || !pass[rr * W + c])) continue;
        both(k, nk);
      }
    }
  }
  return g;
}
