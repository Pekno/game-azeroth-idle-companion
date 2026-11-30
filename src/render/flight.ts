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

/** How far back along the heading each rank of the V sits, in px. */
export const FLIGHT_BACK = 14;
/** How far across the heading each rank of the V sits, in px. */
export const FLIGHT_SIDE = 9;
/** The margins slots are clamped to: the sprite rises above its feet. */
export const MX = 14;
export const MY = 22;

/** FNV-1a of a name: the formation's jitter, never an Rng stream. */
function nameHash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/**
 * Where each member of the group flies: index 0 is the lead at (hx, hy), the others in a loose V behind it
 * ((dx, dy) is the unit heading), odd slots on the left of the heading and even ones on the right, jittered by -2..+2 px
 * from their name's hash and clamped into the w × h picture.
 */
export function flightSlots(
  names: readonly string[],
  hx: number,
  hy: number,
  dx: number,
  dy: number,
  w: number,
  h: number,
): Array<{ x: number; y: number }> {
  return names.map((name, i) => {
    if (i === 0) return { x: hx, y: hy };
    const rank = Math.ceil(i / 2);
    const hash = nameHash(name);
    const back = FLIGHT_BACK * rank + ((hash & 0xff) % 5) - 2;
    const side = FLIGHT_SIDE * rank + (((hash >>> 8) & 0xff) % 5) - 2;
    const [nx, ny] = i % 2 === 1 ? [dy, -dx] : [-dy, dx];
    const x = Math.round(hx - dx * back + nx * side);
    const y = Math.round(hy - dy * back + ny * side);
    return {
      x: Math.min(w - MX, Math.max(MX, x)),
      y: Math.min(h - 4, Math.max(MY, y)),
    };
  });
}
