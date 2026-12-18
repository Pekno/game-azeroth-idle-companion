import { Rng } from '../sim/rng.ts';
import { H, W } from './stage.ts';

/* Small pixel-drawing kit shared by the canvases. */

/** The scene's size lives in stage.ts; re-exported here for the sites that read it from the pixel kit. */
export { H, W };

/** Cosmetic randomness (sparks, jitter). Never the simulation's RNG. */
export const fxRng = new Rng((Date.now() ^ 0x5f3759df) | 0);

export type Ctx2D = CanvasRenderingContext2D;

export function canvas(w = W, h = H): [HTMLCanvasElement, Ctx2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

/** The bobbing gold arrow over a character whose middle is `cx` and top `top`. */
export function heroArrow(ctx: Ctx2D, cx: number, top: number, now: number): void {
  ctx.fillStyle = '#ffd36b';
  const ay = top - 6 - ((Math.sin(now * 0.006) * 1.5) | 0);
  ctx.fillRect(cx - 2, ay, 5, 1);
  ctx.fillRect(cx - 1, ay + 1, 3, 1);
  ctx.fillRect(cx, ay + 2, 1, 1);
}

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

/** The scenes' blends' dither cell (px): the zone border (scene-zone.ts) and the water's shore and coast (scene.ts, water.ts). */
export const DITHER_CELL = 2;
/** A dither cell's threshold (cell column i, row j), so that a share of k keeps about k of the cells: those whose threshold is under it. */
export const bayerAt = (i: number, j: number): number => (BAYER[(((i % 4) + 4) % 4) + (((j % 4) + 4) % 4) * 4] + 0.5) / 16;

/**
 * Covers the scene with `col` in 4 px Bayer cells, sweeping from the top-left corner:
 * nothing at k = 0, everything at k = 1. Fades by dithering, never by transparency.
 */
export function dither(ctx: Ctx2D, k: number, col: string): void {
  if (k <= 0) return;
  ctx.fillStyle = col;
  const cw = W / 4;
  const ch = H / 4;
  for (let j = 0; j < ch; j++) {
    for (let i = 0; i < cw; i++) {
      if ((BAYER[(i % 4) + (j % 4) * 4] / 16) * 0.5 + ((i + j) / (cw + ch)) * 0.5 < k) ctx.fillRect(i * 4, j * 4, 4, 4);
    }
  }
}

