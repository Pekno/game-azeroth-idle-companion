/*
 * The combo points' arc (Classic's ComboFrame) as pure geometry, no DOM: where the five sockets sit round the target's portrait.
 * ui/combo.ts writes the markup from it; tests/unit/combo-layout.test.ts pins it.
 */

/** The arc's constants (tuned on the screenshot): its distance from the portrait's edge in frame pixels, and the angles of the first and last socket (degrees; 0 = right, y down). */
export const GAP = 2;
export const FIRST = -62;
export const LAST = -2;

/** One socket: its top-left corner and size, in screen pixels. */
export interface Spot {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** The five sockets round `ring` (the portrait's centre and radius in screen pixels); `sock` is the socket's bitmap size, `k` the frame's scale. */
export function comboSpots(ring: { cx: number; cy: number; r: number }, sock: { width: number; height: number }, k: number): Spot[] {
  const w = sock.width * k;
  const h = sock.height * k;
  const R = ring.r + GAP * k + w / 2;
  const spots: Spot[] = [];
  for (let i = 0; i < 5; i++) {
    const a = ((FIRST + ((LAST - FIRST) * i) / 4) * Math.PI) / 180;
    const x = Math.round(ring.cx + R * Math.cos(a));
    const y = Math.round(ring.cy + R * Math.sin(a));
    spots.push({ x: x - w / 2, y: y - h / 2, w, h });
  }
  return spots;
}
