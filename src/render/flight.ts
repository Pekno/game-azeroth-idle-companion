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

/** The nearest a slot gets to the picture's left and right edges, in px. */
export const MX = 14;

/** How far back along the heading each rank of the V sits, as a share of the flyer's width (a rider on a flyer is ≈ 60 to 100 px wide). */
export const FLIGHT_BACK = 0.8;
/** How far across the heading each rank of the V sits, as a share of the flyer's width. */
export const FLIGHT_SIDE = 0.5;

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
 * ((dx, dy) is the unit heading), odd slots on the left of the heading and even ones on the right, a rank `FLIGHT_BACK` /
 * `FLIGHT_SIDE` of a flyer's width (`sw`) apart, jittered by -2..+2 px from their name's hash. Every slot, the lead's too, is kept low
 * enough that a flyer rising `up` px above its feet stays under the picture's top (`h` tall), and inside `MX` px of its sides (`w` wide).
 */
export function flightSlots(
  names: readonly string[],
  hx: number,
  hy: number,
  dx: number,
  dy: number,
  w: number,
  h: number,
  sw: number,
  up: number,
): Array<{ x: number; y: number }> {
  const wide = (x: number): number => Math.min(w - MX, Math.max(MX, x));
  const low = (y: number): number => Math.min(h - 4, Math.max(up - 5, y));
  const fits = (y: number): boolean => y === low(y);
  return names.map((name, i) => {
    if (i === 0) return { x: wide(hx), y: low(hy) };
    const rank = Math.ceil(i / 2);
    const hash = nameHash(name);
    const back = FLIGHT_BACK * sw * rank + ((hash & 0xff) % 5) - 2;
    const side = FLIGHT_SIDE * sw * rank + (((hash >>> 8) & 0xff) % 5) - 2;
    const at = (sgn: number, extra: number): { x: number; y: number } => {
      const [nx, ny] = sgn > 0 ? [dy, -dx] : [-dy, dx];
      return { x: Math.round(hx - dx * (back + extra) + nx * side), y: Math.round(hy - dy * (back + extra) + ny * side) };
    };
    // Odd slots on the left of the heading, even ones on the right; one that would leave the picture's height goes to the
    // other side, a half flyer further back, instead of piling up against the edge.
    const mine = at(i % 2 === 1 ? 1 : -1, 0);
    const other = at(i % 2 === 1 ? -1 : 1, sw * 0.5);
    const pick = fits(mine.y) || !fits(other.y) ? mine : other;
    return { x: wide(pick.x), y: low(pick.y) };
  });
}
