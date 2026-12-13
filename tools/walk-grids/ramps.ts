import { WALK_CELL } from '../../src/content/walk-grids.ts';
import { cellOf, components, nearestCell, type Frame } from './grid.ts';
import { LAND, WATER, type Terrain } from './terrain.ts';

/*
 * Ramps narrower than a cell (issue #317, docs/content/walk-grids.md, « The ramps »). The grid judges a cell by the average slope of its four corners; the client
 * judges each triangle (50 degrees). A path cut into a slope, a few yards wide, is a cliff to the average and a way to the client. For an island that holds a place
 * and that the build would join by an automatic link, this reads the terrain's own triangles: the gentlest chain of triangles (the steepest one minimised, edge to
 * edge, the four of a cell around its centre vertex) from the island to the main land. When its steepest triangle is within the client's walkable slope the cells it
 * crosses are a ramp, passable, and the island is no island. When it is not (a cliff), nothing is changed and the link stays for the owner.
 * A rule for every cell was measured and refused: two walkable triangles in a cell opened 397,000 cells (2 %), Feralas 219,000, the slopes of Thousand Needles.
 */

/** The client's walkable slope, in degrees, per triangle. */
export const WALK_TRI_DEG = 50;

export interface Crossing {
  /** The steepest triangle of the chain, degrees. */
  max: number;
  /** Cells of the chain whose average slope is over the limit (the ones made passable). */
  cells: number[];
  /** The chain's length in triangles. */
  tris: number;
}

/** The gentlest chain of triangles from the plane component of `from` to the one of `to` (world points), over land and swimmable water; null when there is none. */
export function crossing(t: Terrain, tri: Float32Array, from: readonly [number, number], to: readonly [number, number], slope: number, decks = true, minCells = 200): Crossing | null {
  const f: Frame = { rows: t.rows, cols: t.cols, x0: t.x0, y0: t.y0 };
  const n = t.rows * t.cols;
  const pass = new Uint8Array(n);
  for (let k = 0; k < n; k++) pass[k] = (decks && t.deck[k]) || (t.cls[k] === WATER && !t.fatigue[k]) || (t.cls[k] === LAND && (t.slope[k] <= slope || t.ramp[k] === 1)) ? 1 : 0;
  const { lab, sizes } = components(f, pass);
  const at = (p: readonly [number, number]): number => {
    const [r, c] = cellOf(f, p[0], p[1]);
    const near = nearestCell(f, (k) => !!lab[k] && sizes[lab[k]] >= minCells, r, c, 8);
    return near ? lab[near.k] : 0;
  };
  const a = at(from);
  const b = at(to);
  if (!a || !b || a === b) return null;
  const T = n * 4;
  const cost = (v: number): number => {
    const k = v >> 2;
    if (t.cls[k] === WATER) return t.fatigue[k] ? -1 : 0;
    if (t.cls[k] !== LAND || tri[v] >= 90) return -1;
    return tri[v];
  };
  const best = new Float64Array(T).fill(Infinity);
  const prev = new Int32Array(T).fill(-1);
  const SC = 1e6;
  const heap: Array<[number, number]> = [];
  const push = (key: number, v: number): void => {
    heap.push([key, v]);
    let i = heap.length - 1;
    while (i) {
      const p = (i - 1) >> 1;
      if (heap[p][0] <= heap[i][0]) break;
      [heap[p], heap[i]] = [heap[i], heap[p]];
      i = p;
    }
  };
  const pop = (): [number, number] => {
    const top = heap[0];
    const last = heap.pop()!;
    if (heap.length) {
      heap[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
        if (m === i) break;
        [heap[m], heap[i]] = [heap[i], heap[m]];
        i = m;
      }
    }
    return top;
  };
  for (let k = 0; k < n; k++) {
    if (lab[k] !== a) continue;
    for (let e = 0; e < 4; e++) {
      const c = cost(k * 4 + e);
      if (c < 0) continue;
      best[k * 4 + e] = Math.round(c * 100) * SC;
      push(best[k * 4 + e], k * 4 + e);
    }
  }
  const D: Array<[number, number]> = [[-1, 0], [0, 1], [1, 0], [0, -1]];
  let goal = -1;
  while (heap.length) {
    const [key, v] = pop();
    if (key > best[v]) continue;
    const k = v >> 2;
    const e = v & 3;
    if (lab[k] === b) {
      goal = v;
      break;
    }
    const own = Math.floor(key / SC);
    const len = key - own * SC;
    const r = (k / t.cols) | 0;
    const c = k - r * t.cols;
    const next = [k * 4 + ((e + 1) & 3), k * 4 + ((e + 3) & 3)];
    const rr = r + D[e][0];
    const cc = c + D[e][1];
    if (rr >= 0 && cc >= 0 && rr < t.rows && cc < t.cols) next.push((rr * t.cols + cc) * 4 + ((e + 2) & 3));
    for (const w of next) {
      const cw = cost(w);
      if (cw < 0) continue;
      const nkey = Math.max(own, Math.round(cw * 100)) * SC + len + 1;
      if (nkey < best[w]) {
        best[w] = nkey;
        prev[w] = v;
        push(nkey, w);
      }
    }
  }
  if (goal < 0) return null;
  const chain: number[] = [];
  for (let v = goal; v >= 0; v = prev[v]) chain.push(v);
  let max = 0;
  const cells = new Set<number>();
  for (const v of chain) {
    max = Math.max(max, cost(v));
    if (t.cls[v >> 2] === LAND && t.slope[v >> 2] > slope) cells.add(v >> 2);
  }
  return { max, cells: [...cells], tris: chain.length };
}

void WALK_CELL;
