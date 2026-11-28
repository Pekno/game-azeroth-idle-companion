import { shrink, type Rgba } from '../lib/pixelize.ts';

/*
 * Laying the zones out on the client's world map picture. Each continent (map id) gets the world
 * rectangle the picture's frame would cover at its scale, [left, right, top, bottom] in yards, like
 * the client's WorldMapArea: north up, world x points north and y points west. Those bounds are
 * fitted by matching the spawn points with the land painted on the picture. Pure, no I/O.
 */

/** World yards at the frame's edges: [left (y), right (y), top (x), bottom (x)]. */
export type Bounds = readonly [number, number, number, number];

/** A continent laid out on the picture: its bounds, and how well its spawns fit the land (null when pinned). */
export interface MapFit {
  map: number;
  bounds: Bounds;
  iou: number | null;
}

export interface Pt {
  x: number;
  y: number;
}

/** Fractional cell [col, row] of a world point. */
export const toCell = (b: Bounds, cols: number, rows: number, x: number, y: number): [number, number] => [
  ((b[0] - y) / (b[0] - b[1])) * cols,
  ((b[2] - x) / (b[2] - b[3])) * rows,
];

/** World point at the centre of a cell. */
export const toWorld = (b: Bounds, cols: number, rows: number, c: number, r: number): Pt => ({
  y: b[0] - ((c + 0.5) / cols) * (b[0] - b[1]),
  x: b[2] - ((r + 0.5) / rows) * (b[2] - b[3]),
});

/**
 * A land pixel is gold (red well above blue) or pink (red well above green), and not ink-dark. The
 * sea is gray-green or olive parchment, and the burnt parchment along the frame is a duller brown
 * (red above blue by about 100 at most). The margin is the frame itself.
 */
export const LAND = { red: 90, overBlue: 110, overGreen: 55, margin: 0.06 };

/**
 * Land cells of the picture at cols × rows (see LAND). The frame's margin is never land, and a
 * 3×3 majority vote drops the specks.
 */
export function landMask(art: Rgba, cols: number, rows: number): Uint8Array {
  const img = shrink(art, cols, rows);
  const out = new Uint8Array(cols * rows);
  const mx = Math.round(LAND.margin * cols);
  const my = Math.round(LAND.margin * rows);
  for (let r = my; r < rows - my; r++) {
    for (let c = mx; c < cols - mx; c++) {
      const k = (r * cols + c) * 4;
      const [R, G, B] = [img.data[k], img.data[k + 1], img.data[k + 2]];
      if (R >= LAND.red && (R - B >= LAND.overBlue || R - G >= LAND.overGreen)) out[r * cols + c] = 1;
    }
  }
  const voted = new Uint8Array(cols * rows);
  for (let r = 1; r < rows - 1; r++) {
    for (let c = 1; c < cols - 1; c++) {
      let n = 0;
      for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) n += out[(r + dr) * cols + c + dc];
      voted[r * cols + c] = n >= 5 ? 1 : 0;
    }
  }
  return voted;
}

/** The mask grown by one cell (8 neighbours). */
export function dilate(mask: Uint8Array, cols: number, rows: number): Uint8Array {
  const out = new Uint8Array(mask.length);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (!mask[r * cols + c]) continue;
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          const rr = r + dr;
          const cc = c + dc;
          if (rr >= 0 && rr < rows && cc >= 0 && cc < cols) out[rr * cols + cc] = 1;
        }
      }
    }
  }
  return out;
}

const pct = (xs: readonly number[], p: number) => xs[Math.min(xs.length - 1, Math.max(0, Math.floor(p * (xs.length - 1))))];

/**
 * Bounds that lay a continent's spawn points onto the land of its columns [c0, c1) of the picture.
 * Starts by matching the spawns' box with the land's box (one scale, cells are square), then a
 * coarse-to-fine search on the scale and the offset maximizes the overlap (IoU) of the cells with
 * spawns and the land, both grown by one cell (spawns are sparse; growing only them would shrink
 * the fit). `iou` says how well it fits (1 = every cell matches).
 */
export function fitBounds(points: readonly Pt[], mask: Uint8Array, cols: number, rows: number, c0: number, c1: number): { bounds: Bounds; iou: number } {
  const land = dilate(mask, cols, rows);
  // Spawn points binned by 50 yards: the dense camps don't weigh more than the open land.
  const BIN = 50;
  const seen = new Set<string>();
  const bx: number[] = [];
  const by: number[] = [];
  for (const p of points) {
    const key = `${Math.floor(p.x / BIN)}:${Math.floor(p.y / BIN)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    bx.push((Math.floor(p.x / BIN) + 0.5) * BIN);
    by.push((Math.floor(p.y / BIN) + 0.5) * BIN);
  }
  const lc: number[] = [];
  const lr: number[] = [];
  let landCells = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = c0; c < c1; c++) {
      if (!land[r * cols + c]) continue;
      landCells++;
      lc.push(c);
      lr.push(r);
    }
  }
  if (!bx.length || !landCells) return { bounds: [0, -cols, 0, -rows], iou: 0 };
  const xs = [...bx].sort((a, b) => a - b);
  const ys = [...by].sort((a, b) => a - b);
  lc.sort((a, b) => a - b);
  lr.sort((a, b) => a - b);
  const [x0, x1, y0, y1] = [pct(xs, 0.005), pct(xs, 0.995), pct(ys, 0.005), pct(ys, 0.995)];
  const [cl0, cl1, rl0, rl1] = [pct(lc, 0.01), pct(lc, 0.99), pct(lr, 0.01), pct(lr, 0.99)];
  const xc = (x0 + x1) / 2;
  const yc = (y0 + y1) / 2;
  // Yards per cell, and the cell where the spawns' centre lands.
  let best = { s: ((y1 - y0) / Math.max(1, cl1 - cl0) + (x1 - x0) / Math.max(1, rl1 - rl0)) / 2, cc: (cl0 + cl1) / 2, rc: (rl0 + rl1) / 2, iou: -1 };

  const stamp = new Int32Array(cols * rows);
  let gen = 0;
  const iouOf = (s: number, cc: number, rc: number): number => {
    gen++;
    const L = yc + cc * s;
    const T = xc + rc * s;
    let on = 0;
    let hit = 0;
    for (let i = 0; i < bx.length; i++) {
      const c = Math.floor((L - by[i]) / s);
      const r = Math.floor((T - bx[i]) / s);
      for (let dr = -1; dr <= 1; dr++) {
        const rr = r + dr;
        if (rr < 0 || rr >= rows) continue;
        for (let dc = -1; dc <= 1; dc++) {
          const ci = c + dc;
          if (ci < 0 || ci >= cols) continue;
          const k = rr * cols + ci;
          if (stamp[k] === gen) continue;
          stamp[k] = gen;
          on++;
          if (land[k] && ci >= c0 && ci < c1) hit++;
        }
      }
    }
    return hit / (on + landCells - hit);
  };
  // Each stage searches around the best so far: scale steps (fraction) and offset steps (cells).
  // The first stage is wide: the boxes only roughly agree (unpopulated land, coastal camps).
  const stages: Array<[number, number, number, number]> = [
    [0.05, 7, 3, 5],
    [0.01, 4, 0.75, 4],
    [0.0025, 4, 0.2, 4],
  ];
  for (const [ds, ns, dp, np] of stages) {
    const from = best;
    for (let i = -ns; i <= ns; i++) {
      const s = from.s * (1 + i * ds);
      for (let a = -np; a <= np; a++) {
        for (let b = -np; b <= np; b++) {
          const cc = from.cc + a * dp;
          const rc = from.rc + b * dp;
          const iou = iouOf(s, cc, rc);
          if (iou > best.iou) best = { s, cc, rc, iou };
        }
      }
    }
  }
  const L = yc + best.cc * best.s;
  const T = xc + best.rc * best.s;
  const r1 = (v: number) => Math.round(v * 10) / 10;
  return { bounds: [r1(L), r1(L - cols * best.s), r1(T), r1(T - rows * best.s)], iou: Math.round(best.iou * 1000) / 1000 };
}

/**
 * The picture at 3 pixels per cell with the zone grid over it, to check the fit by eye: dark lines
 * between zones, light lines on their coasts, a red dot per sampled spawn point.
 */
export function checkImage(art: Rgba, rows: readonly string[], dots: ReadonlyArray<readonly [number, number]>): Rgba {
  const K = 3;
  const cols = rows[0].length;
  const img = shrink(art, cols * K, rows.length * K);
  const W = cols * K;
  const put = (x: number, y: number, [r, g, b]: readonly number[]) => {
    if (x < 0 || y < 0 || x >= W || y >= img.height) return;
    img.data.set([r, g, b, 255], (y * W + x) * 4);
  };
  const at = (c: number, r: number) => rows[r]?.[c] ?? '.';
  for (let r = 0; r < rows.length; r++) {
    for (let c = 0; c < cols; c++) {
      const a = at(c, r);
      if (a === '.') continue;
      for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const b = at(c + dc, r + dr);
        if (b === a) continue;
        const col = b === '.' ? [255, 255, 255] : [20, 16, 12];
        for (let i = 0; i < K; i++) {
          if (dc === 1) put(c * K + K - 1, r * K + i, col);
          else if (dc === -1) put(c * K, r * K + i, col);
          else if (dr === 1) put(c * K + i, r * K + K - 1, col);
          else put(c * K + i, r * K, col);
        }
      }
    }
  }
  for (const [c, r] of dots) put(Math.floor(c * K), Math.floor(r * K), [230, 30, 30]);
  return img;
}
