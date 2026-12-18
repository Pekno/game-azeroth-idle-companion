import { liquidOf, sceneOf, waterOf } from '../assets/index.ts';
import type { LiquidKind } from '../assets/types.ts';
import { bayerAt, DITHER_CELL, type Ctx2D } from './pixel.ts';
import { PX_PER_YD } from './road-shore.ts';
import { groundK, GZ, H, W } from './stage.ts';

/*
 * The road's water (issue #487): the client's own (its animated grey texture, render-tinted with the zone's light's near and far water colours,
 * assets/types.ts `Liquid`, `ZoneWater`), laid on the ground's rows in perspective: wide and stretched near the bottom of the scene, squeezed
 * toward the horizon where it flattens into the sky's haze.
 *
 * Each column of the scene is as deep as it is far from its nearest shore (`intoWater`): within `SHORE_PX` of it the water covers the ground
 * cell by cell (the shallows, the ground seen through them: a dither, never transparency); its colour goes from the near one to the far one by
 * `DEEP_PX`. A shore off the frame still counts (the spans are not clipped), and the open sea has no far shore.
 */

/** The shore's band (px): ground to water across it. */
export const SHORE_PX = 6 * PX_PER_YD;
/** The water is at its far colour this far from the shore (px). */
export const DEEP_PX = 40 * PX_PER_YD;
/** The coast has receded to its farthest this far out (px; render/scene.ts draws the trees smaller and lower across it). */
export const COAST_PX = 60 * PX_PER_YD;

/** A stretch of water in the scene's x: `a` its near shore, `b` its far one, not clipped to the frame (`b` Infinity: the open sea). */
export type Shore = readonly [a: number, b: number];

/** How far the scene's column `x` lies in the water from its nearest shore (px), or -1 on the land. */
export function intoWater(x: number, shores: readonly Shore[]): number {
  let best = -1;
  for (const [a, b] of shores) if (x >= a && x <= b) best = Math.max(best, Math.min(x - a, b - x));
  return best;
}

/**
 * The shores of the path's row as they lie on a band of the ground going by at `k` of the road (stage.ts `BANDS`), about the column `at` (the hero's: a shore under them
 * is upright). The ground of each band then keeps its place against the water's edge as the road goes by.
 */
export const shoresAt = (shores: readonly Shore[], at: number, k: number): Shore[] => shores.map(([a, b]) => [at + (a - at) * k, at + (b - at) * k] as const);

/** How much of a column the water covers (0 to 1): nothing on the land, rising over the shore's band. */
export const coverAt = (x: number, shores: readonly Shore[]): number => {
  const d = intoWater(x, shores);
  return d < 0 ? 0 : Math.min(1, d / SHORE_PX);
};

/** Whether the water covers the dither cell of scene pixel (x, y) in a column covered `cover`. */
export const wetCell = (x: number, y: number, cover: number): boolean => bayerAt(Math.floor(x / DITHER_CELL), Math.floor(y / DITHER_CELL)) < cover;

/** How long a frame of the client's texture shows (ms): its 30 frames loop in under 3 s. */
const FRAME_MS = 90;
/** Each level of the texture as a share of the water's colour: the ripples' shadows, the body, the lit crests. */
const SHADES = [0.62, 0.84, 1, 1.2];
/** The rows' perspective: a row's nearness `p` runs from `EYE / (H - GZ + EYE)` at the horizon to 1 at the scene's bottom. */
const EYE = 6;
/** Scene px per texture px at the bottom of the scene: wide (the ripples read as streaks along the shore), and half as tall (the water seen from low). */
const WIDE = 3;
const TALL = 1.5;
/** How much of what is under the surface the water hides (`veil`): a hint of the swimmer's body, a ship's hull. */
const VEIL = 0.7;
/** Under this nearness the texture flattens into its middle level (a dither), and the sky's horizon colour comes into it. */
const FLAT = 0.3;
const HAZE = 0.5;

const rgb = (hex: string): [number, number, number] => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];

/**
 * The water's pixels over the rows from `y0` (at least the horizon, `GZ`) down, where it covers the ground: the zone's water of `kind`, the road gone by `road`
 * px (each row at the ground's pace, faster near the bottom). `veil`: only `VEIL` of the cells, over what is drawn (the swimmers and a ship's hull under the surface:
 * seen through the water, by a dither). With `at`, the shores (the path's) lie on each band of the ground as it goes by (`shoresAt`). `held`: of the road gone by, how much
 * went by with the water held still under a pier (render/zone-scene.ts): those px move every row at the path's pace, as the pier's posts.
 */
export function drawWater(g: Ctx2D, zoneId: string, kind: LiquidKind, shores: readonly Shore[], now: number, road: number, y0 = GZ, veil = false, at?: number, held = 0): void {
  if (!shores.length) return;
  type Cols = Array<[x: number, cover: number, col: [number, number, number]]>;
  const [near, far] = waterOf(zoneId)[kind].map(rgb);
  const byK = new Map<number, Cols>();
  const colsOf = (k: number): Cols => {
    const hit = byK.get(k);
    if (hit) return hit;
    const band = at === undefined ? shores : shoresAt(shores, at, k);
    const cols: Cols = [];
    for (let x = 0; x < W; x++) {
      const d = intoWater(x, band);
      if (d < 0) continue;
      const f = Math.min(1, d / DEEP_PX);
      cols.push([x, Math.min(1, d / SHORE_PX), [0, 1, 2].map((i) => near[i] + (far[i] - near[i]) * f) as [number, number, number]]);
    }
    byK.set(k, cols);
    return cols;
  };
  const liq = liquidOf(kind);
  const frame = liq.frames[Math.floor(now / FRAME_MS) % liq.frames.length];
  const size = frame.length;
  const haze = rgb(sceneOf(zoneId).sky[1]);
  // The canvas's rows: the scene's, moved by the context's translation (a camera that rose).
  const t = g.getTransform();
  const ox = Math.round(t.e);
  const oy = Math.round(t.f);
  const top = Math.max(y0, GZ, -oy);
  const bottom = Math.min(H, g.canvas.height - oy);
  if (bottom <= top) return;
  const img = g.getImageData(ox, top + oy, W, bottom - top);
  const px = img.data;
  for (let y = top; y < bottom; y++) {
    const p = (y - GZ + EYE) / (H - GZ + EYE);
    const v = (((Math.floor((H - GZ + EYE) / (TALL * p)) % size) + size) % size);
    const row = frame[v];
    const flat = Math.max(0, (FLAT - p) / FLAT);
    const h = HAZE * flat;
    const pace = 0.8 + 0.5 * p;
    for (const [x, cover, col] of colsOf(at === undefined ? 1 : groundK(y))) {
      if (!wetCell(x, y, cover)) continue;
      if (veil && bayerAt(Math.floor(x / DITHER_CELL) + 1, Math.floor(y / DITHER_CELL)) >= VEIL) continue;
      const u = ((Math.floor((x + road * pace + held * (1 - pace)) / (WIDE * p)) % size) + size) % size;
      const level = flat > 0 && bayerAt(x, y) < flat ? 2 : row.charCodeAt(u) - 48;
      const s = SHADES[level];
      const o = ((y - top) * W + x) * 4;
      for (let i = 0; i < 3; i++) px[o + i] = Math.min(255, col[i] * s) * (1 - h) + haze[i] * h;
      px[o + 3] = 255;
    }
  }
  g.putImageData(img, ox, top + oy);
}
