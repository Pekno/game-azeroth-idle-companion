import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import type { ZoneDef } from '../../src/content/types.ts';
import { WALK_CELL } from '../../src/content/walk-grids.ts';
import { cellOf, centreOf, components, nearestCell, type Frame } from './grid.ts';
import { LAND, WATER, readTerrain, type Terrain } from './terrain.ts';
import { SLOPE_LIMIT, type ZoneReport } from './build.ts';
import { isGroundDoodad, readDoodads } from './doodads.ts';
import { WORLD_HALF, type Placement, type Tri } from './wmos.ts';

/*
 * npm run walk-grids -- islands [--only zone:12] [--report <file>]
 *   The evidence for each island the build joined by an automatic link (`report` of the last build): where it is (the AreaTable names of its chunks), what the client
 *   places near the gap (every WMO, deck or not), and the gentlest way over the terrain at full resolution (the minimax of the steepest triangle of each cell a path
 *   crosses: the client's own rule is 50 degrees a triangle, the grid's 60 on a cell's average). One picture each, in local/walk-grid/screens/island-<zone>-<n>.png.
 */

interface Out {
  zone: string;
  n: number;
  island: ZoneReport['islands'][number];
  areas: string[];
  wmos: string[];
  /** The gentlest crossing: its steepest triangle (degrees), its length in yards, where that triangle is, and the same if the fatigue water may be swum. */
  walk: { maxTri: number; yards: number; at: [number, number]; height: number } | null;
  /** The WMOs within 40 yards of the steepest triangle of that crossing and of the gap's two ends: file, distance in yards, its height range, the terrain's height there. */
  atWmos: string[];
  /** The M2 doodads within 60 yards of those spots, by model (`*`: a ground kind). */
  doodads: string[];
  swim: { maxTri: number; yards: number } | null;
  /** The same crossing over the gentlest triangle of each cell (a path of triangles the client would let one walk, whatever the other three of a cell are). */
  gentle: { maxTri: number; yards: number } | null;
  /** The share of the straight gap whose cells are held (hole) or the open sea. */
  gap: { yards: number; hole: number; fatigue: number; steep: number };
}

/** A binary min-heap of [key, cell]. */
class Heap {
  private a: number[] = [];
  private k: number[] = [];
  get size(): number {
    return this.a.length;
  }
  push(key: number, v: number): void {
    let i = this.a.length;
    this.a.push(v);
    this.k.push(key);
    while (i) {
      const p = (i - 1) >> 1;
      if (this.k[p] <= this.k[i]) break;
      [this.k[p], this.k[i]] = [this.k[i], this.k[p]];
      [this.a[p], this.a[i]] = [this.a[i], this.a[p]];
      i = p;
    }
  }
  pop(): [number, number] {
    const top: [number, number] = [this.k[0], this.a[0]];
    const lk = this.k.pop()!;
    const lv = this.a.pop()!;
    if (this.a.length) {
      this.k[0] = lk;
      this.a[0] = lv;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < this.a.length && this.k[l] < this.k[m]) m = l;
        if (r < this.a.length && this.k[r] < this.k[m]) m = r;
        if (m === i) break;
        [this.k[m], this.k[i]] = [this.k[i], this.k[m]];
        [this.a[m], this.a[i]] = [this.a[i], this.a[m]];
        i = m;
      }
    }
    return top;
  }
}

/** The gentlest path from any `from` cell to any `to` cell: minimise the steepest triangle crossed, then the length. `cost` < 0 is a cell nobody crosses. */
function minimax(f: Frame, cost: Float32Array, from: Uint8Array, to: Uint8Array): { max: number; path: number[] } | null {
  const n = f.rows * f.cols;
  const best = new Float64Array(n).fill(Infinity);
  const prev = new Int32Array(n).fill(-1);
  const heap = new Heap();
  const SCALE = 1e6;
  for (let k = 0; k < n; k++) {
    if (from[k] && cost[k] >= 0) {
      best[k] = Math.round(cost[k] * 100) * SCALE;
      heap.push(best[k], k);
    }
  }
  while (heap.size) {
    const [key, k] = heap.pop();
    if (key > best[k]) continue;
    if (to[k]) {
      const path: number[] = [];
      for (let p = k; p >= 0; p = prev[p]) path.push(p);
      return { max: Math.floor(key / SCALE) / 100, path: path.reverse() };
    }
    const r = (k / f.cols) | 0;
    const c = k - r * f.cols;
    const own = Math.floor(key / SCALE);
    const len = key - own * SCALE;
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (!dr && !dc) continue;
        const rr = r + dr;
        const cc = c + dc;
        if (rr < 0 || cc < 0 || rr >= f.rows || cc >= f.cols) continue;
        const nk = rr * f.cols + cc;
        if (cost[nk] < 0) continue;
        const nkey = Math.max(own, Math.round(cost[nk] * 100)) * SCALE + len + 1;
        if (nkey < best[nk]) {
          best[nk] = nkey;
          prev[nk] = k;
          heap.push(nkey, nk);
        }
      }
    }
  }
  return null;
}

function areaNames(root: string): Map<number, string> {
  const m = new Map<number, string>();
  const rows = readFileSync(join(root, 'local/client/AreaTable.csv'), 'utf8').split(/\r?\n/);
  const head = rows[0].split(';');
  const iName = head.indexOf('AreaName_lang');
  const iParent = head.indexOf('ParentAreaID');
  const raw = new Map<number, [string, number]>();
  for (const r of rows.slice(1)) {
    const c = r.split(';');
    if (c.length > iName) raw.set(Number(c[0]), [c[iName], Number(c[iParent])]);
  }
  for (const [id, [name, parent]] of raw) m.set(id, parent && raw.get(parent) ? `${name} (${raw.get(parent)![0]})` : name);
  return m;
}

const shade = (v: number): [number, number, number] => (v <= 50 ? [92, 140, 70] : v <= 60 ? [226, 160, 40] : v <= 70 ? [200, 60, 40] : [110, 20, 20]);

export function islandEvidence(root: string, zones: ZoneDef[], reports: ZoneReport[], terrainDir: string, decks: (map: string) => Tri[], mapNames: Record<number, string>, only?: string[]): Out[] {
  const names = areaNames(root);
  const placements = JSON.parse(readFileSync(join(terrainDir, 'wmos.json'), 'utf8')) as Record<string, Array<Placement & { lower: number[]; upper: number[] }>>;
  const doodads = readDoodads(terrainDir) ?? {};
  const shots = join(root, 'local/walk-grid/screens');
  mkdirSync(shots, { recursive: true });
  const outs: Out[] = [];
  for (const rep of reports) {
    if (!rep.islands.length || (only && !only.includes(rep.id))) continue;
    const z = zones.find((q) => q.id === rep.id)!;
    const map = mapNames[z.extent!.map];
    const t: Terrain = readTerrain(terrainDir, map, z.extent!.box, decks(map));
    const f: Frame = { rows: t.rows, cols: t.cols, x0: t.x0, y0: t.y0 };
    const n = t.rows * t.cols;
    const pass = new Uint8Array(n);
    for (let k = 0; k < n; k++) pass[k] = t.deck[k] || (t.cls[k] === WATER && !t.fatigue[k]) || (t.cls[k] === LAND && t.slope[k] <= SLOPE_LIMIT) ? 1 : 0;
    const { lab, sizes } = components(f, pass);
    const nearLab = (x: number, y: number): number => {
      const [r, c] = cellOf(f, x, y);
      const near = nearestCell(f, (k) => !!lab[k] && sizes[lab[k]] >= 200, r, c, 8);
      return near ? lab[near.k] : 0;
    };
    // The walk costs: the steepest triangle of a land cell, 0 on water, none on a hole; the swim also crosses the fatigue water.
    const walkCost = new Float32Array(n);
    const swimCost = new Float32Array(n);
    const gentleCost = new Float32Array(n);
    for (let k = 0; k < n; k++) {
      const land = t.deck[k] ? 0 : t.cls[k] === LAND ? t.triMax[k] : t.cls[k] === WATER ? 0 : -1;
      swimCost[k] = land;
      gentleCost[k] = t.deck[k] ? 0 : t.cls[k] === LAND ? t.triMin[k] : t.cls[k] === WATER && !t.fatigue[k] ? 0 : -1;
      walkCost[k] = t.cls[k] === WATER && t.fatigue[k] && !t.deck[k] ? -1 : land;
    }
    rep.islands.forEach((isl, i) => {
      const a = nearLab(isl.spots[0]?.x ?? isl.from[0], isl.spots[0]?.y ?? isl.from[1]);
      const b = nearLab(isl.to[0], isl.to[1]);
      const from = new Uint8Array(n);
      const to = new Uint8Array(n);
      for (let k = 0; k < n; k++) {
        if (lab[k] === a) from[k] = 1;
        else if (lab[k] === b) to[k] = 1;
      }
      const w = a && b ? minimax(f, walkCost, from, to) : null;
      const s = a && b ? minimax(f, swimCost, from, to) : null;
      const g = a && b ? minimax(f, gentleCost, from, to) : null;
      const yardsOf = (p: number[]): number => Math.round(p.length * WALK_CELL);
      const bottle = (res: { max: number; path: number[] }): [number, number] => {
        let top = res.path[0];
        for (const k of res.path) if (walkCost[k] > walkCost[top]) top = k;
        const [x, y] = centreOf(f, top);
        return [Math.round(x), Math.round(y)];
      };
      // The AreaTable names: the island's chunks, the far end's, and what the path crosses.
      const areaSet = new Set<string>();
      const addArea = (k: number): void => {
        const nm = names.get(t.area[k]);
        if (nm) areaSet.add(nm);
      };
      for (let k = 0; k < n; k++) if (lab[k] === a && k % 7 === 0) addArea(k);
      const [tr, tc] = cellOf(f, isl.to[0], isl.to[1]);
      if (tr >= 0 && tc >= 0 && tr < f.rows && tc < f.cols) areaSet.add(`[far end] ${names.get(t.area[tr * f.cols + tc]) ?? '?'}`);
      for (const k of w?.path ?? []) addArea(k);
      // The straight gap's cells.
      const [r0, c0] = cellOf(f, isl.from[0], isl.from[1]);
      const [r1, c1] = cellOf(f, isl.to[0], isl.to[1]);
      const steps = Math.max(1, Math.abs(r1 - r0), Math.abs(c1 - c0));
      let hole = 0;
      let fat = 0;
      let steep = 0;
      for (let q = 0; q <= steps; q++) {
        const k = Math.round(r0 + ((r1 - r0) * q) / steps) * f.cols + Math.round(c0 + ((c1 - c0) * q) / steps);
        if (t.cls[k] === 2) hole++;
        else if (t.cls[k] === WATER && t.fatigue[k]) fat++;
        else if (t.cls[k] === LAND && t.slope[k] > SLOPE_LIMIT) steep++;
      }
      // The window: the path, or the gap, with a margin.
      const keys = w?.path ?? s?.path ?? [];
      const rs = keys.map((k) => (k / f.cols) | 0).concat([r0, r1]);
      const cs = keys.map((k) => k % f.cols).concat([c0, c1]);
      const M = 40;
      const R0 = Math.max(0, Math.min(...rs) - M);
      const R1 = Math.min(f.rows - 1, Math.max(...rs) + M);
      const C0 = Math.max(0, Math.min(...cs) - M);
      const C1 = Math.min(f.cols - 1, Math.max(...cs) + M);
      const wx0 = f.x0 - R0 * WALK_CELL;
      const wx1 = f.x0 - (R1 + 1) * WALK_CELL;
      const wy0 = f.y0 - C0 * WALK_CELL;
      const wy1 = f.y0 - (C1 + 1) * WALK_CELL;
      // WMOs whose box meets the window (every kind).
      const near: string[] = [];
      const boxes: Array<{ x0: number; x1: number; y0: number; y1: number; name: string }> = [];
      for (const p of placements[map] ?? []) {
        const xs = [WORLD_HALF - p.lower[2], WORLD_HALF - p.upper[2]];
        const ys = [WORLD_HALF - p.lower[0], WORLD_HALF - p.upper[0]];
        const bx = { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys), name: p.file.replace(/^world\/wmo\//i, '') };
        if (bx.x1 < wx1 || bx.x0 > wx0 || bx.y1 < wy1 || bx.y0 > wy0) continue;
        boxes.push(bx);
        near.push(`${bx.name} @ ${Math.round((bx.x0 + bx.x1) / 2)},${Math.round((bx.y0 + bx.y1) / 2)} h ${Math.round(p.lower[1])}..${Math.round(p.upper[1])}`);
      }
      const spots: Array<[string, number, number]> = [['bottleneck', ...(w ? bottle(w) : [isl.from[0], isl.from[1]])] as [string, number, number], ['from', isl.from[0], isl.from[1]], ['to', isl.to[0], isl.to[1]]];
      const atWmos: string[] = [];
      for (const [lbl, px0, py0] of spots) {
        const [rr, cc] = cellOf(f, px0, py0);
        const hz = rr >= 0 && cc >= 0 && rr < f.rows && cc < f.cols ? t.height[rr * f.cols + cc] : NaN;
        for (const p of placements[map] ?? []) {
          const xs = [WORLD_HALF - p.lower[2], WORLD_HALF - p.upper[2]];
          const ys = [WORLD_HALF - p.lower[0], WORLD_HALF - p.upper[0]];
          const dx = Math.max(Math.min(...xs) - px0, 0, px0 - Math.max(...xs));
          const dy = Math.max(Math.min(...ys) - py0, 0, py0 - Math.max(...ys));
          const d = Math.hypot(dx, dy);
          if (d <= 40) atWmos.push(`${lbl} h${Math.round(hz)} ${Math.round(d)}yd ${p.file.slice(10)} z${Math.round(p.lower[1])}..${Math.round(p.upper[1])}`);
        }
      }
      // The M2 doodads within 60 yards of the crossing's bottleneck and the gap's two ends (issue #312): by model, a `*` marks a ground kind (doodads.ts) whose collision is on the grid.
      const around: Record<string, number> = {};
      for (const p of doodads[map] ?? []) {
        const dx = WORLD_HALF - p.position[2];
        const dy = WORLD_HALF - p.position[0];
        if (spots.some(([, px0, py0]) => Math.hypot(dx - px0, dy - py0) <= 60)) {
          const key = (isGroundDoodad(p.file) ? '*' : '') + p.file.replace(/^world\//i, '');
          around[key] = (around[key] ?? 0) + 1;
        }
      }
      const doodadsNear = Object.entries(around).sort((q, r) => q[0].localeCompare(r[0])).map(([k, v]) => `${v} ${k}`);
      // The picture, 3 px a cell: slope bands, water, the main land and the island tinted, the path, the spots, the WMO boxes.
      const S = 3;
      const W = (C1 - C0 + 1) * S;
      const H = (R1 - R0 + 1) * S;
      const png = new PNG({ width: W, height: H });
      const put = (x: number, y: number, c: [number, number, number]): void => {
        if (x < 0 || y < 0 || x >= W || y >= H) return;
        const o = (y * W + x) * 4;
        png.data[o] = c[0];
        png.data[o + 1] = c[1];
        png.data[o + 2] = c[2];
        png.data[o + 3] = 255;
      };
      for (let r = R0; r <= R1; r++) {
        for (let c = C0; c <= C1; c++) {
          const k = r * f.cols + c;
          let col: [number, number, number];
          if (t.deck[k]) col = [200, 60, 200];
          else if (t.cls[k] === 2) col = [0, 0, 0];
          else if (t.cls[k] === WATER) col = t.fatigue[k] ? [20, 40, 110] : [60, 110, 200];
          else col = shade(t.triMax[k]);
          if (lab[k] === a && a) col = col.map((v) => Math.min(255, v + 90)) as [number, number, number];
          else if (lab[k] === b && b && sizes[lab[k]] >= 200) col = col.map((v) => Math.round(v * 0.8 + 30)) as [number, number, number];
          for (let dy = 0; dy < S; dy++) for (let dx = 0; dx < S; dx++) put((c - C0) * S + dx, (r - R0) * S + dy, col);
        }
      }
      const px = (x: number, y: number): [number, number] => [Math.round(((wy0 - y) / WALK_CELL) * S), Math.round(((wx0 - x) / WALK_CELL) * S)];
      const dot = (x: number, y: number, col: [number, number, number], rad: number): void => {
        const [cx, cy] = px(x, y);
        for (let dy = -rad; dy <= rad; dy++) for (let dx = -rad; dx <= rad; dx++) put(cx + dx, cy + dy, col);
      };
      for (const bx of boxes) {
        const [xa, ya] = px(bx.x1, bx.y1);
        const [xb, yb] = px(bx.x0, bx.y0);
        for (let x = xa; x <= xb; x++) {
          put(x, ya, [255, 255, 255]);
          put(x, yb, [255, 255, 255]);
        }
        for (let y = ya; y <= yb; y++) {
          put(xa, y, [255, 255, 255]);
          put(xb, y, [255, 255, 255]);
        }
      }
      for (const k of w?.path ?? s?.path ?? []) dot(...centreOf(f, k), [0, 0, 0], 0);
      for (const sp of isl.spots) dot(sp.x, sp.y, [255, 255, 0], 2);
      dot(isl.from[0], isl.from[1], [0, 255, 255], 2);
      dot(isl.to[0], isl.to[1], [255, 0, 255], 2);
      writeFileSync(join(shots, `island-${rep.id.replace(':', '')}-${i + 1}.png`), PNG.sync.write(png));
      outs.push({
        zone: rep.id,
        n: i + 1,
        island: isl,
        areas: [...areaSet],
        wmos: near,
        walk: w ? { maxTri: w.max, yards: yardsOf(w.path), at: bottle(w), height: Math.round(t.height[cellOf(f, ...bottle(w))[0] * f.cols + cellOf(f, ...bottle(w))[1]]) } : null,
        atWmos,
        doodads: doodadsNear,
        gentle: g ? { maxTri: g.max, yards: yardsOf(g.path) } : null,
        swim: s ? { maxTri: s.max, yards: yardsOf(s.path) } : null,
        gap: { yards: isl.yards, hole, fatigue: fat, steep },
      });
    });
  }
  return outs;
}
