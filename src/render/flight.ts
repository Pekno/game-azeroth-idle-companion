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

/** How far back along the heading each rank of the V sits, as a share of the flyer's width. */
export const FLIGHT_BACK = 0.8;
/** How far across the heading each rank of the V sits, as a share of the flyer's width. */
export const FLIGHT_SIDE = 0.7;

/** The closest the V is drawn when the flyers are too big to fit the picture, as a share of its full spacing. */
const FLIGHT_MIN = 0.3;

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
 * ((dx, dy) is the unit heading), odd slots on the left of the heading and even ones on the right, a rank
 * `FLIGHT_BACK` / `FLIGHT_SIDE` of a flyer's width (`sw`) apart, jittered by -2..+2 px from their name's hash.
 * A flyer spans `sw` wide, rises `up` px above its feet (8 px under its slot, bobbing ±2) and casts a shadow 4 px below.
 * When the V is wider or taller than the picture it is drawn closer, down to `FLIGHT_MIN` of its spacing. When the whole formation would leave the picture (`w` × `h`), it is translated as one, by the least amount that
 * brings it inside, so the V keeps its shape (the lead may then sit off the trail's head).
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
  const half = Math.ceil(sw / 2);
  const top = (y: number): number => y + 8 - 2 - up;
  const bottom = (y: number): number => y + 8 + 2 + 4;
  const build = (k: number): Array<{ x: number; y: number }> =>
    names.map((name, i) => {
      if (i === 0) return { x: hx, y: hy };
      const rank = Math.ceil(i / 2);
      const hash = nameHash(name);
      const back = (Math.round(FLIGHT_BACK * sw) * rank + ((hash & 0xff) % 5) - 2) * k;
      const side = (Math.round(FLIGHT_SIDE * sw) * rank + (((hash >>> 8) & 0xff) % 5) - 2) * k;
      const [nx, ny] = i % 2 === 1 ? [dy, -dx] : [-dy, dx];
      return { x: Math.round(hx - dx * back + nx * side), y: Math.round(hy - dy * back + ny * side) };
    });
  const spans = (s: Array<{ x: number; y: number }>): [number, number, number, number] => [
    Math.min(...s.map((p) => p.x)) - half,
    Math.max(...s.map((p) => p.x)) + half,
    Math.min(...s.map((p) => top(p.y))),
    Math.max(...s.map((p) => bottom(p.y))),
  ];
  // Full spacing when the V fits the picture; else drawn closer (flyers overlap, far to near) until it does.
  let slots = build(1);
  for (let k = 0.95; k >= FLIGHT_MIN; k -= 0.05) {
    const [x0, x1, y0, y1] = spans(slots);
    if (x1 - x0 <= w && y1 - y0 <= h) break;
    slots = build(k);
  }
  const [minX, maxX, minY, maxY] = spans(slots);
  const shift = (lo: number, hi: number, size: number): number => (lo < 0 ? -lo : hi > size ? Math.min(0, size - hi) : 0);
  const mx = Math.round(shift(minX, maxX, w));
  const my = Math.round(shift(minY, maxY, h));
  return slots.map((s) => ({ x: s.x + mx, y: s.y + my }));
}
