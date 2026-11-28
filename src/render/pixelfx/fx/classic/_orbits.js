// Shared by the effects that wind ribbons round a body's chest (Combustion, Cold Snap: the client's fireward and frostward
// impacts): a ribbon's head rides a tumbling circle round the chest, and the ribbon is the path it has just left. Local
// coordinates as in _lib.js: feet at (0, 0). Files starting with _ are helpers, not effects.

import { TAU, WHITE, rng, hex, mix } from "../../core/index.js";
import { tdot } from "./_lib.js";

/**
 * Where ribbon `i`'s head is at time `t`: a point on a circle of radius `r` that turns `wz` rad/s in its own plane, while the plane
 * tips about the horizontal axis `wx` rad/s and swings about the vertical `wy` rad/s (the client's bones turn 190° about x
 * in 1.3 s and 359° about y or z in 0.9 to 1 s). Returns [x, y, z] with y down and z toward the viewer.
 */
export function orbitAt(i, t, r, seed = 3) {
  const R = rng(seed, i, 41);
  const ph = R.range(0, TAU), a0 = R.range(0, TAU), b0 = R.range(0, TAU);
  const wz = (R.chance(0.5) ? -1 : 1) * R.range(6.2, 7.8), wx = R.range(2.2, 3.2), wy = (R.chance(0.5) ? -1 : 1) * R.range(5.5, 7);
  // a point on the circle, then the plane tipped about x, then swung about y
  const th = ph + wz * t, ax = a0 + wx * t, by = b0 + wy * t * 0.35;
  const x0 = Math.cos(th) * r, y0 = Math.sin(th) * r;
  const y1 = y0 * Math.cos(ax), z1 = y0 * Math.sin(ax);
  const x2 = x0 * Math.cos(by) + z1 * Math.sin(by), z2 = -x0 * Math.sin(by) + z1 * Math.cos(by);
  return [x2, y1, z2];
}

/**
 * One ribbon: the head's last `len` seconds, as a tapering streak from the head (hot) back to a faded tail. `C` is the 8-step
 * ramp dark to bright; only the samples on the far side (`back`) or the near side are drawn, so the body shows between them.
 * `alpha` fades the whole ribbon.
 */
export function ribbon(p, i, t, o) {
  const { r, cy, C, back, alpha, len = 0.42, seed = 3, width = 1.8 } = o;
  const N = 13, dt = len / N;
  let prev = null;
  for (let k = 0; k <= N; k++) {
    const tt = t - k * dt;
    if (tt < 0) break;
    const [x, yy, z] = orbitAt(i, tt, r, seed), y = cy + yy * 0.9;
    const q = k / N, near = z >= 0;
    if (prev && near === !back) {
      const a = alpha * (1 - q) ** 1.2, c = q < 0.08 ? C[7] : q < 0.22 ? C[6] : q < 0.42 ? C[5] : q < 0.68 ? C[4] : C[3];
      p.beam(prev[0], prev[1], x, y, Math.max(0.7, width * (1 - q * 0.8)), c, Math.min(1, a * 1.1));
      if (k < 8) p.glowLine(prev[0], prev[1], x, y, 2.5, C[4], 0.14 * a);
    }
    if (k === 0 && near === !back) {
      p.glow(x, y, 4.5, C[5], 0.5 * alpha);
      tdot(p, x, y, WHITE, alpha);
    }
    prev = [x, y];
  }
}
