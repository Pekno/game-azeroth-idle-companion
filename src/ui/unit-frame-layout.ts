import type { Rect } from '../assets/types.ts';

/* Where the bare unit frames sit: pure arithmetic over the client's areas, no DOM. */

/** The padding, in screen px, of the hero's dark backdrop past its portrait, name and bars. */
export const UNIT_BACKDROP_PAD = 4;
/** The screen px between the hero's backdrop and the pet frame's highest visible part. */
export const PET_GAP = 2;

/** The union of the rects in screen px (`× k`), grown by `pad` on every side, each edge rounded. */
export function areasBox(rects: readonly Rect[], k: number, pad: number): { left: number; top: number; width: number; height: number } {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const [x, y, w, h] of rects) {
    x0 = Math.min(x0, x * k);
    y0 = Math.min(y0, y * k);
    x1 = Math.max(x1, (x + w) * k);
    y1 = Math.max(y1, (y + h) * k);
  }
  const left = Math.round(x0 - pad);
  const top = Math.round(y0 - pad);
  return { left, top, width: Math.round(x1 + pad) - left, height: Math.round(y1 + pad) - top };
}

/** The pet frame's top in screen px: its highest visible area starts `PET_GAP` below the hero's backdrop's bottom. */
export function petTopPx(heroTop: number, backdrop: { top: number; height: number }, petAreas: readonly Rect[], k: number): number {
  const highest = Math.min(...petAreas.map((r) => r[1] * k));
  return Math.round(heroTop + backdrop.top + backdrop.height + PET_GAP - highest);
}
