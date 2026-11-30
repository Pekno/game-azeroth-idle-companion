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

/** FNV-1a of a name: the formation's jitter, never an Rng stream. */
function nameHash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

type Pt = { x: number; y: number };

/** The V at scale `k` (`sw` and `up` already scaled): its slots around the head (hx, hy) and the box of everything drawn. */
function layout(names: readonly string[], hx: number, hy: number, dx: number, dy: number, sw: number, up: number, k: number) {
  const half = Math.ceil(sw / 2);
  const j = Math.max(1, Math.round(2 * k));
  const top = (y: number): number => y + Math.round(8 * k) - j - up;
  const bottom = (y: number): number => y + Math.round(8 * k) + j + Math.round(4 * k);
  const slots: Pt[] = names.map((name, i) => {
    if (i === 0) return { x: hx, y: hy };
    const rank = Math.ceil(i / 2);
    const hash = nameHash(name);
    const back = Math.round(FLIGHT_BACK * sw) * rank + Math.round((((hash & 0xff) % 5) - 2) * k);
    const side = Math.round(FLIGHT_SIDE * sw) * rank + Math.round(((((hash >>> 8) & 0xff) % 5) - 2) * k);
    const [nx, ny] = i % 2 === 1 ? [dy, -dx] : [-dy, dx];
    return { x: Math.round(hx - dx * back + nx * side), y: Math.round(hy - dy * back + ny * side) };
  });
  const box = {
    minX: Math.min(...slots.map((p) => p.x)) - half,
    maxX: Math.max(...slots.map((p) => p.x)) + half,
    minY: Math.min(...slots.map((p) => top(p.y))),
    maxY: Math.max(...slots.map((p) => bottom(p.y))),
  };
  return { slots, box };
}

/**
 * The one scale of the whole formation (the lead's too): 1 when the V at full size fits the picture (`w` × `h`, the
 * canvas's live size), else the largest of 3/4, 2/3, 1/2 at which it fits, else the largest 1/50 step below 1/2 that does
 * (down to 1/10). `sw` is a flyer's width and `up` its height above its feet, at scale 1.
 */
export function flightScale(names: readonly string[], dx: number, dy: number, w: number, h: number, sw: number, up: number): number {
  const fits = (k: number): boolean => {
    const { box } = layout(names, 0, 0, dx, dy, Math.round(sw * k), Math.round(up * k), k);
    return box.maxX - box.minX <= w && box.maxY - box.minY <= h;
  };
  if (names.length < 2 || fits(1)) return 1;
  for (const k of [3 / 4, 2 / 3, 1 / 2]) if (fits(k)) return k;
  for (let k = 0.48; k > 0.1; k -= 0.02) if (fits(k)) return k;
  return 0.1;
}

/**
 * Where each member of the group flies: index 0 is the lead at (hx, hy), the others in a loose V behind it
 * ((dx, dy) is the unit heading), odd slots on the left of the heading and even ones on the right, a rank
 * `FLIGHT_BACK` / `FLIGHT_SIDE` of a flyer's width (`sw`) apart, jittered by -2..+2 px from their name's hash.
 * A flyer spans `sw` wide, rises `up` px above its feet (8 px under its slot, bobbing ±2) and casts a shadow 4 px below.
 * `sw` and `up` are the scaled sizes and `k` the scale (`flightScale`), which the jitter, the offsets and the bob follow.
 * When the whole formation would leave the picture (`w` × `h`), it is translated as one, by the least amount that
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
  k = 1,
): Pt[] {
  const { slots, box } = layout(names, hx, hy, dx, dy, sw, up, k);
  const shift = (lo: number, hi: number, size: number): number => (lo < 0 ? -lo : hi > size ? Math.min(0, size - hi) : 0);
  const mx = Math.round(shift(box.minX, box.maxX, w));
  const my = Math.round(shift(box.minY, box.maxY, h));
  return slots.map((s) => ({ x: s.x + mx, y: s.y + my }));
}
