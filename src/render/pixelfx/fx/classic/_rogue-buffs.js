// Shared by the rogue's self buffs (files starting with _ are helpers, not effects): the ice hand's palette, its ring of streaks and its
// snowflake. Local coordinates as in _lib.js: the hand is the origin.

import { TAU, WHITE, rng, hex, mix, clamp } from "../../core/index.js";
import { tdot } from "./_lib.js";

/** Cold Blood's blues, dark to bright: the hand mesh's #285bff and #1b6bff, the glow ball's #171c8b, up to a pale ice white. */
export const COLD = ["#060a30", "#171c8b", "#1b3fe0", "#285bff", "#1b6bff", "#5aa0ff", "#aad4ff", "#ffffff"];

/** The sparks' crimson to white (lightning_side: #5b0024, #ef7575, white): the one red in a blue hand. */
export const COLD_RED = { dark: "#5b0024", mid: "#ef7575", hot: "#ffdcdc" };

/**
 * A ring of radial streaks with a dark heart (the client's shockwave10 billboard, tinted blue): `n` streaks of uneven length
 * between radius r0 and r1, flattened to `sy`, brightening with `a`. c0 and c1 are the dim and the lit streak's colours.
 */
export function streakRing(p, x, y, r0, r1, sy, c0, c1, a, n = 28, seed = 3, turn = 0) {
  if (a <= 0.02) return;
  for (let i = 0; i < n; i++) {
    const g = rng(seed, i, 17), ang = (i / n) * TAU + turn + g.range(-0.08, 0.08), len = g.range(0.45, 1);
    const ca = Math.cos(ang), sa = Math.sin(ang), rb = r0 + (r1 - r0) * g.range(0, 0.25), re = rb + (r1 - rb) * len;
    const steps = Math.max(1, Math.round(re - rb));
    for (let s = 0; s <= steps; s++) {
      const u = s / steps, r = rb + (re - rb) * u;
      tdot(p, x + ca * r, y + sa * r * sy, u < 0.5 ? c1 : c0, a * (1 - u * 0.6) * (0.55 + 0.45 * len));
    }
  }
}

/** A snowflake, `L` px across: a cross and its diagonals thinning with size; alpha a, colour c. */
export function snowflake(p, x, y, L, c, a) {
  if (a <= 0.02) return;
  tdot(p, x, y, WHITE, a);
  if (L < 1.5) return;
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) tdot(p, x + dx, y + dy, c, a * 0.9);
  if (L >= 2.5) for (const [dx, dy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) tdot(p, x + dx, y + dy, c, a * 0.55);
}

/** A crimson spark drawn in toward the hand: a head and a tail behind it (away from the centre), shrinking as it nears. q 0..1. */
export function redSpark(p, ang, d0, q, a) {
  const d = d0 * (1 - q) + 0.6, ca = Math.cos(ang), sa = Math.sin(ang);
  const dark = hex(COLD_RED.dark), mid = hex(COLD_RED.mid), hot = hex(COLD_RED.hot);
  const c = q < 0.5 ? mix(mid, hot, q * 2) : hot;
  const n = Math.min(3, Math.max(1, Math.round(d * 0.3)));
  for (let k = 0; k <= n; k++) {
    const dd = d + k * 0.9;
    tdot(p, ca * dd, sa * dd * 0.9, k === 0 ? c : k === 1 ? mid : dark, a * (1 - k * 0.3));
  }
  p.light(ca * d, sa * d * 0.9, mid, 0.3 * a);
}

export { clamp };
