import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { WALK_CELL, WALK_TILE } from '../../src/content/walk-grids.ts';
import { rasterize, type Tri } from './wmos.ts';

/*
 * The client's terrain, read from the raw ADT map tiles `npm run walk-grids -- export` puts in local/client/terrain/<map>/<map>_<X>_<Y>.adt (wow.export's own
 * export, the same files for every use): per tile 128 × 128 cells (the 16 × 16 chunks' 8 × 8 quads), their 129 × 129 corner heights, holes and liquid.
 * A cell's class is read at once; the slope limit is applied later (build.ts), so a limit is a parameter and not baked in the read.
 */

export const MAPS: Record<number, string> = { 0: 'azeroth', 1: 'kalimdor' };

export const tileFile = (dir: string, map: string, x: number, y: number): string => join(dir, map, `${map}_${x}_${y}.adt`);

/** The tiles (X = west, Y = north, as the client numbers them; the world is 64 × 64 of them, its middle at 32) a box of yards covers. */
export function tilesOf(box: readonly number[]): { x0: number; x1: number; y0: number; y1: number } {
  const [xmin, ymin, xmax, ymax] = box;
  return { x0: Math.floor(32 - ymax / WALK_TILE), x1: Math.floor(32 - ymin / WALK_TILE), y0: Math.floor(32 - xmax / WALK_TILE), y1: Math.floor(32 - xmin / WALK_TILE) };
}

/** What a cell is, before the slope limit. `nodata`: no tile or no height there (the open sea). */
export const LAND = 0;
export const WATER = 1;
export const BLOCKED = 2;

/** The depth of liquid over the ground from which a cell is swum, not waded (Classic's wading is knee-deep). */
export const SWIM_DEPTH = 1.5;

/**
 * Where Classic's fatigue bar runs (issue #302): the open sea. The client's liquid chunks of the sea carry, beyond the shore's band, no attributes at all, where the ones
 * along the coast carry the `fishable` mask (a band 0 to about 400 yards off the land: measured on Darkshore, Teldrassil, Azshara, the Barrens and Dustwallow, the
 * attribute-less chunks start 17 to 100 yards off the land, a chunk being 33 yards wide, and reach the sea's far side); every attribute-less chunk of the world is ocean.
 * The tiles the client lacks, and the cells with no height, are the world's edge: also fatigue. This is inferred from the data, not read from a flag named so: the
 * client's tables have none (`AreaTable`'s sea areas, The Great Sea and the like, hold the coast's band too).
 */
export const FATIGUE = 1;

export interface Terrain {
  rows: number;
  cols: number;
  /** The world yards of the north-west corner of cell (0, 0). */
  x0: number;
  y0: number;
  cls: Uint8Array;
  /** 1 on a water cell where the fatigue bar would run (`FATIGUE`): the grid blocks it. */
  fatigue: Uint8Array;
  /** 1 on a cell a bridge, a dock, a cave or a tunnel puts a floor on (wmos.ts): passable, and walked, whatever the terrain under it is. */
  deck: Uint8Array;
  /** The cell's average slope in degrees (the gradient of its four corners). */
  slope: Float32Array;
  /** The steepest and the gentlest of the four triangles a cell is made of (the client's quad: the corners and its centre vertex), in degrees. The grid's slope limit reads `slope`; these are for the evidence of what the average cuts. */
  /** The AreaTable id of the cell's chunk (0 where the client has no tile). */
  area: Uint16Array;
  triMax: Float32Array;
  triMin: Float32Array;
  /** 1 on a land cell over the slope limit on its average that a walker still crosses: its triangles within the client's 50 degrees hold a way from one open edge to another (`rampCells`). */
  ramp: Uint8Array;
  /** The cell's average ground height. */
  height: Float32Array;
  /** Where a walker stands: the ground's height, or the liquid's level on a wet cell (the evidence of what a floor is on, #318). */
  surface: Float32Array;
  /** The heights of the floors over a deck cell (#321): per cell the levels, each `[lowest, highest]` height of the deck triangles that fall in it, floors within `LEVEL_GAP` yards of each other being one level. */
  levels: Map<number, Array<[number, number]>>;
  tiles: number;
  missing: number;
}

/** Floors of one cell closer than this many yards are one level (a sloped deck across a cell spans a few yards; a second storey is farther). */
export const LEVEL_GAP = 1.5;

/** Puts a floor's height in a cell's levels, merging it into a level it lies within `LEVEL_GAP` of. */
export function addLevel(levels: Map<number, Array<[number, number]>>, k: number, h: number): void {
  const list = levels.get(k);
  if (!list) {
    levels.set(k, [[h, h]]);
    return;
  }
  for (const l of list) {
    if (h >= l[0] - LEVEL_GAP && h <= l[1] + LEVEL_GAP) {
      if (h < l[0]) l[0] = h;
      if (h > l[1]) l[1] = h;
      return;
    }
  }
  list.push([h, h]);
}

const tag = (f: Buffer, p: number): string => f.subarray(p, p + 4).toString('latin1').split('').reverse().join('');

interface Tile {
  H: Float32Array; // 129 × 129 corners
  area: Uint16Array; // 128 × 128, the chunk's AreaTable id
  M: Float32Array; // 128 × 128 cell-centre vertices (the client's four triangles a quad is made of)
  V: Uint8Array;
  hole: Uint8Array; // 128 × 128
  liq: Float32Array;
  liqType: Uint8Array;
  /** 1 on a quad of a liquid chunk that has no attributes: the open sea (see `FATIGUE` below). */
  open: Uint8Array;
}

const V = 129;
function parseTile(f: Buffer): Tile {
  const t: Tile = { H: new Float32Array(V * V), M: new Float32Array(128 * 128), area: new Uint16Array(128 * 128), V: new Uint8Array(V * V), hole: new Uint8Array(128 * 128), liq: new Float32Array(128 * 128).fill(-1e9), liqType: new Uint8Array(128 * 128), open: new Uint8Array(128 * 128) };
  let p = 0;
  let mh2o = -1;
  const mcnk: number[] = [];
  while (p + 8 <= f.length) {
    const name = tag(f, p);
    const size = f.readUInt32LE(p + 4);
    if (name === 'MH2O') mh2o = p + 8;
    if (name === 'MCNK') mcnk.push(p);
    p += 8 + size;
  }
  mcnk.forEach((pos, n) => {
    const b = pos + 8;
    const size = f.readUInt32LE(pos + 4);
    const flags = f.readUInt32LE(b);
    const ix = f.readUInt32LE(b + 4);
    const iy = f.readUInt32LE(b + 8);
    const areaId = f.readUInt32LE(b + 0x34);
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) t.area[(iy * 8 + r) * 128 + ix * 8 + c] = areaId;
    const z = f.readFloatLE(b + 0x70);
    let q = b + 128;
    let mcvt = -1;
    while (q + 8 <= b + size) {
      if (tag(f, q) === 'MCVT') mcvt = q + 8;
      q += 8 + f.readUInt32LE(q + 4);
    }
    if (mcvt < 0) return;
    for (let r = 0; r < 9; r++) {
      for (let c = 0; c < 9; c++) {
        const k = (iy * 8 + r) * V + ix * 8 + c;
        t.H[k] = z + f.readFloatLE(mcvt + (r * 17 + c) * 4);
        t.V[k] = 1;
      }
    }
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) t.M[(iy * 8 + r) * 128 + ix * 8 + c] = z + f.readFloatLE(mcvt + (r * 17 + 9 + c) * 4);
    const setHole = (r: number, c: number): void => {
      t.hole[(iy * 8 + r) * 128 + ix * 8 + c] = 1;
    };
    if (flags & 0x10000) {
      // High-resolution holes: 8 bytes, a byte a row, a bit a column.
      for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) if (f[b + 0x14 + r] & (1 << c)) setHole(r, c);
    } else {
      const h = f.readUInt16LE(b + 0x3c);
      for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) if (h & (1 << (r * 4 + c))) for (let a = 0; a < 2; a++) for (let d = 0; d < 2; d++) setHole(r * 2 + a, c * 2 + d);
    }
    if (mh2o < 0) return;
    const e = mh2o + n * 12;
    const ofsI = f.readUInt32LE(e);
    const nL = f.readUInt32LE(e + 4);
    // A liquid chunk with no attributes (MH2O's third word, the offset of the `fishable` and `deep` masks) is the open sea: every one of them is ocean (liquid type 2).
    if (nL && !f.readUInt32LE(e + 8)) for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) t.open[(iy * 8 + r) * 128 + ix * 8 + c] = 1;
    for (let l = 0; l < nL; l++) {
      const i = mh2o + ofsI + l * 24;
      const type = f.readUInt16LE(i);
      const lvf = f.readUInt16LE(i + 2);
      const maxH = f.readFloatLE(i + 8);
      const xo = f[i + 12];
      const yo = f[i + 13];
      const w = f[i + 14];
      const h = f[i + 15];
      const ofsE = f.readUInt32LE(i + 16);
      const ofsV = f.readUInt32LE(i + 20);
      for (let r = 0; r < h; r++) {
        for (let c = 0; c < w; c++) {
          if (ofsE) {
            const bitn = r * w + c;
            if (!(f[mh2o + ofsE + (bitn >> 3)] & (1 << (bitn & 7)))) continue;
          }
          let level = maxH;
          if (ofsV && lvf === 0) {
            const hv = (rr: number, cc: number): number => f.readFloatLE(mh2o + ofsV + (rr * (w + 1) + cc) * 4);
            level = (hv(r, c) + hv(r + 1, c) + hv(r, c + 1) + hv(r + 1, c + 1)) / 4;
          }
          const k = (iy * 8 + yo + r) * 128 + ix * 8 + xo + c;
          t.liq[k] = level;
          t.liqType[k] = type;
        }
      }
    }
  });
  return t;
}

/** A small cache of parsed tiles: the zones of a run are read side by side, a tile serves several of them. */
const cache = new Map<string, Tile | null>();
function tileAt(dir: string, map: string, x: number, y: number): Tile | null {
  const key = `${map}_${x}_${y}`;
  if (cache.has(key)) {
    const t = cache.get(key)!;
    cache.delete(key);
    cache.set(key, t);
    return t;
  }
  const file = tileFile(dir, map, x, y);
  const t = existsSync(file) ? parseTile(readFileSync(file)) : null;
  cache.set(key, t);
  if (cache.size > 48) cache.delete(cache.keys().next().value!);
  return t;
}

/**
 * The terrain of a box of a map, cut to the cells whose centre is inside it. A tile the client lacks (the open sea) and a cell with no height are water; a hole
 * and magma or slime are blocked; liquid more than `SWIM_DEPTH` over the ground is water. `decks` are the world triangles of the bridges, docks, caves and tunnels
 * (wmos.ts) whose floors are stamped on the cells they cover.
 */
export function readTerrain(dir: string, map: string, box: readonly number[], decks: readonly Tri[] = []): Terrain {
  const [xmin, ymin, xmax, ymax] = box;
  const { x0: X0, x1: X1, y0: Y0, y1: Y1 } = tilesOf(box);
  const cols = (X1 - X0 + 1) * 128;
  const rows = (Y1 - Y0 + 1) * 128;
  const gx0 = (32 - Y0) * WALK_TILE;
  const gy0 = (32 - X0) * WALK_TILE;
  // The cells whose centre lies in the box.
  const r0 = Math.max(0, Math.ceil((gx0 - xmax) / WALK_CELL - 0.5));
  const r1 = Math.min(rows - 1, Math.floor((gx0 - xmin) / WALK_CELL - 0.5));
  const c0 = Math.max(0, Math.ceil((gy0 - ymax) / WALK_CELL - 0.5));
  const c1 = Math.min(cols - 1, Math.floor((gy0 - ymin) / WALK_CELL - 0.5));
  const R = r1 - r0 + 1;
  const C = c1 - c0 + 1;
  const out: Terrain = { rows: R, cols: C, x0: gx0 - r0 * WALK_CELL, y0: gy0 - c0 * WALK_CELL, cls: new Uint8Array(R * C), fatigue: new Uint8Array(R * C), deck: new Uint8Array(R * C), slope: new Float32Array(R * C), area: new Uint16Array(R * C), triMax: new Float32Array(R * C), triMin: new Float32Array(R * C), ramp: new Uint8Array(R * C), height: new Float32Array(R * C), surface: new Float32Array(R * C), levels: new Map(), tiles: 0, missing: 0 };
  const lim = (SWIM_DEPTH);
  for (let X = X0; X <= X1; X++) {
    for (let Y = Y0; Y <= Y1; Y++) {
      const tile = tileAt(dir, map, X, Y);
      if (tile) out.tiles++;
      else out.missing++;
      const cb = (X - X0) * 128;
      const rb = (Y - Y0) * 128;
      for (let r = Math.max(0, r0 - rb); r < 128 && rb + r <= r1; r++) {
        for (let c = Math.max(0, c0 - cb); c < 128 && cb + c <= c1; c++) {
          const k = (rb + r - r0) * C + (cb + c - c0);
          const v = r * V + c;
          if (!tile || !tile.V[v] || !tile.V[v + 1] || !tile.V[v + V] || !tile.V[v + V + 1]) {
            out.cls[k] = tile?.hole[r * 128 + c] ? BLOCKED : WATER;
            out.fatigue[k] = FATIGUE;
            continue;
          }
          if (tile.hole[r * 128 + c]) {
            out.cls[k] = BLOCKED;
            out.surface[k] = (tile.H[v] + tile.H[v + 1] + tile.H[v + V] + tile.H[v + V + 1]) / 4;
            continue;
          }
          const a = tile.H[v];
          const b = tile.H[v + 1];
          const d = tile.H[v + V];
          const e = tile.H[v + V + 1];
          const gx = (b + e - a - d) / (2 * WALK_CELL);
          const gy = (d + e - a - b) / (2 * WALK_CELL);
          out.slope[k] = (Math.atan(Math.sqrt(gx * gx + gy * gy)) * 180) / Math.PI;
          const m = tile.M[r * 128 + c];
          let tMax = 0;
          let tMin = 90;
          const S = WALK_CELL;
          // The four triangles (corner, next corner, centre) of the quad, corners at (0,0) a, (S,0) b, (S,S) e, (0,S) d; the centre at (S/2, S/2).
          const cs: Array<[number, number, number]> = [[0, 0, a], [S, 0, b], [S, S, e], [0, S, d]];
          for (let n = 0; n < 4; n++) {
            const p = cs[n];
            const q = cs[(n + 1) % 4];
            const [x1, y1, z1] = [p[0] - S / 2, p[1] - S / 2, p[2] - m];
            const [x2, y2, z2] = [q[0] - S / 2, q[1] - S / 2, q[2] - m];
            const nx = y1 * z2 - z1 * y2;
            const ny = z1 * x2 - x1 * z2;
            const nz = x1 * y2 - y1 * x2;
            const deg = (Math.acos(Math.abs(nz) / Math.sqrt(nx * nx + ny * ny + nz * nz)) * 180) / Math.PI;
            tMax = Math.max(tMax, deg);
            tMin = Math.min(tMin, deg);
          }
          out.area[k] = tile.area[r * 128 + c];
          out.triMax[k] = tMax;
          out.triMin[k] = tMin;
          const ground = (a + b + d + e) / 4;
          out.height[k] = ground;
          out.surface[k] = ground;
          const lq = tile.liq[r * 128 + c];
          // Liquid types of the ADT: 3 magma, 4 slime (blocked), the others water.
          if (lq > -1e8 && lq - ground > lim) {
            out.cls[k] = tile.liqType[r * 128 + c] === 3 || tile.liqType[r * 128 + c] === 4 ? BLOCKED : WATER;
            out.surface[k] = lq;
            if (tile.open[r * 128 + c]) out.fatigue[k] = FATIGUE;
          }
          else out.cls[k] = LAND;
        }
      }
    }
  }
  const [bx0, bx1, by0, by1] = [Math.min(xmin, xmax), Math.max(xmin, xmax), Math.min(ymin, ymax), Math.max(ymin, ymax)];
  for (const t of decks) {
    if (Math.max(t[0], t[3], t[6]) < bx0 || Math.min(t[0], t[3], t[6]) > bx1 || Math.max(t[1], t[4], t[7]) < by0 || Math.min(t[1], t[4], t[7]) > by1) continue;
    rasterize(t, out.x0, out.y0, R, C, (r, c, h) => {
      const k = r * C + c;
      out.deck[k] = 1;
      addLevel(out.levels, k, h);
    });
  }
  return out;
}

/**
 * The slopes, in degrees, of the four triangles of each cell of a terrain (the client's quad: the corners and its centre vertex), 4 a cell in the order top (row r), right (column c + 1), bottom (row r + 1), left (column c)
 * edge: triangle `e` of a cell has the cell's edge `e` as its outer side. Evidence only (`islands.ts`, `triangles.ts`): the build reads the cell's own `slope`. 90 where the cell has no height or is a hole.
 */
export function readTriSlopes(dir: string, map: string, box: readonly number[], t: Terrain): Float32Array {
  const { x0: X0, x1: X1, y0: Y0, y1: Y1 } = tilesOf(box);
  const gx0 = (32 - Y0) * WALK_TILE;
  const gy0 = (32 - X0) * WALK_TILE;
  const out = new Float32Array(t.rows * t.cols * 4).fill(90);
  const S = WALK_CELL;
  for (let X = X0; X <= X1; X++) {
    for (let Y = Y0; Y <= Y1; Y++) {
      const tile = tileAt(dir, map, X, Y);
      if (!tile) continue;
      for (let r = 0; r < 128; r++) {
        for (let c = 0; c < 128; c++) {
          // The cell's world position, then its index in the terrain.
          const wr = (Y - Y0) * 128 + r;
          const wc = (X - X0) * 128 + c;
          const x = gx0 - (wr + 0.5) * S;
          const y = gy0 - (wc + 0.5) * S;
          const tr = Math.floor((t.x0 - x) / S);
          const tc = Math.floor((t.y0 - y) / S);
          if (tr < 0 || tc < 0 || tr >= t.rows || tc >= t.cols) continue;
          const v = r * V + c;
          if (!tile.V[v] || !tile.V[v + 1] || !tile.V[v + V] || !tile.V[v + V + 1] || tile.hole[r * 128 + c]) continue;
          const cs: Array<[number, number, number]> = [[0, 0, tile.H[v]], [S, 0, tile.H[v + 1]], [S, S, tile.H[v + V + 1]], [0, S, tile.H[v + V]]];
          const m = tile.M[r * 128 + c];
          for (let n = 0; n < 4; n++) {
            const p = cs[n];
            const q = cs[(n + 1) % 4];
            const [x1, y1, z1] = [p[0] - S / 2, p[1] - S / 2, p[2] - m];
            const [x2, y2, z2] = [q[0] - S / 2, q[1] - S / 2, q[2] - m];
            const nx = y1 * z2 - z1 * y2;
            const ny = z1 * x2 - x1 * z2;
            const nz = x1 * y2 - y1 * x2;
            out[(tr * t.cols + tc) * 4 + n] = (Math.acos(Math.abs(nz) / Math.sqrt(nx * nx + ny * ny + nz * nz)) * 180) / Math.PI;
          }
        }
      }
    }
  }
  return out;
}
