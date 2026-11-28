import type { Ctx2D } from './pixel.ts';

/*
 * The zone's flyer is a baked steed (render/sheet.ts: alone on its perch and over the map, with a rider in the Town's
 * flight); what is left here is the shadow it casts on the ground.
 */

/** A flyer's shadow on the ground under (x, y): a soft ellipse in two rects as wide as the flyer (`w` px), `k` 0..1 of its darkness. */
export function flyerShadow(g: Ctx2D, x: number, y: number, k = 1, w = 24): void {
  if (k <= 0) return;
  const cx = Math.round(x);
  const cy = Math.round(y);
  const half = Math.round(Math.min(40, Math.max(8, w * 0.45)));
  g.fillStyle = `rgba(0,0,0,${(0.28 * Math.min(1, k)).toFixed(3)})`;
  g.fillRect(cx - half, cy - 1, half * 2, 2);
  g.fillRect(cx - Math.round(half * 0.66), cy - 2, Math.round(half * 1.32), 1);
}
