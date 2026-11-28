// Shared by the paladin's holy hands and Lay on Hands (files starting with _ are helpers, not effects): the three gold ribbons of the
// classic client's holy precast (spells/holy_precast_low_hand.m2), read from the model's own bones. Each ribbon rides a bone that
// spins once round a tilted axis (0.57, 0.70 and 0.80 s) on a parent bone that wobbles (a quarter turn about y, a tilt about x),
// so the three trails whirl round the hand on three different planes, like an atom's orbits. Lay on Hands' chest model carries the
// same three ribbons on the same bones, its pivots about 2.2 times wider.

import { mix, hex, WHITE } from "../../core/index.js";
import { tdot } from "./_lib.js";

/** The client's gold (#fcdc2a, #fdcd4a, #fbda25) as a ramp, dark to bright. */
export const HOLY_HAND = ["#2a1c08", "#5a3e10", "#9a6c18", "#d8a428", "#fcdc2a", "#fff09a", "#fffbe6", "#ffffff"];

const I = [0, 0, 0, 1];

/**
 * The ribbons: pivot (yards, the model's x forward, y left, z up), the bone that spins it (keys in ms: a quaternion x, y, z, w; the
 * turn is continuous, the keys run on through w = 0 to -1), the parent that wobbles, the small translation of the ribbon's own bone,
 * its trail's life (s) and the client's colour.
 */
const RIBBONS = [
  {
    pivot: [-0.006, -0.194, 0.035], life: 0.4, color: "#fcdc2a",
    spin: [[0, I], [100, [-0.074, -0.171, -0.331, 0.925]], [233, [-0.18, -0.414, -0.803, 0.389]], [300, [-0.196, -0.45, -0.871, 0.004]], [367, [-0.181, -0.415, -0.804, -0.385]], [467, [-0.138, -0.317, -0.613, -0.71]], [567, [-0.002, -0.004, -0.008, -1]]],
    wobble: [[0, I], [433, [0.186, 0, 0, 0.982]], [767, I]], wobbleMs: 1000,
    move: [[0, [0, 0, 0]], [167, [-0.009, -0.003, -0.038]], [367, [0, 0.017, 0]]],
  },
  {
    pivot: [0.055, 0.179, 0.036], life: 0.6, color: "#fdcd4a",
    spin: [[0, I], [133, [-0.164, 0, 0.343, 0.925]], [167, [-0.304, 0, 0.637, 0.709]], [300, [-0.397, 0, 0.831, 0.389]], [367, [-0.431, 0, 0.903, 0.004]], [433, [-0.397, 0, 0.833, -0.385]], [567, [-0.303, 0, 0.635, -0.71]], [700, [-0.004, 0, 0.008, -1]]],
    wobble: [[0, I], [300, [0, 0.445, 0, 0.896]], [567, [0, 0.737, 0, 0.676]], [833, [0, 0.429, 0, 0.903]], [1067, I]], wobbleMs: 1067,
    move: [[0, [0, 0, 0]], [167, [-0.03, 0, 0.063]], [433, [0, 0, 0]]],
  },
  {
    pivot: [-0.049, -0.071, -0.235], life: 0.5, color: "#fbda25",
    spin: [[0, I], [167, [0.131, 0.339, -0.11, 0.925]], [200, [0.243, 0.63, -0.205, 0.709]], [333, [0.317, 0.823, -0.267, 0.389]], [433, [0.344, 0.893, -0.29, 0.004]], [500, [0.317, 0.824, -0.268, -0.385]], [667, [0.242, 0.629, -0.204, -0.71]], [800, [0.003, 0.008, -0.003, -1]]],
    wobble: [[0, I], [333, [-0.268, 0.199, 0.294, 0.896]], [667, [-0.444, 0.329, 0.488, 0.676]], [967, [-0.258, 0.192, 0.284, 0.903]], [1233, I]], wobbleMs: 1233,
    move: [[0, [0, 0, 0]], [200, [0.02, 0.052, -0.017]], [500, [0, 0, 0]]],
  },
];

/** A track's value at ms: linear between keys (no shortest-path flip: the spins run through a half turn), held after the last. */
function track(keys, ms) {
  if (ms <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    if (ms <= keys[i][0]) {
      const [t0, a] = keys[i - 1], [t1, b] = keys[i], u = (ms - t0) / (t1 - t0);
      return a.map((v, k) => v + (b[k] - v) * u);
    }
  }
  return keys[keys.length - 1][1];
}

/** Rotate v by the (unnormalised) quaternion q. */
function rot(q, v) {
  const n = Math.hypot(q[0], q[1], q[2], q[3]) || 1, x = q[0] / n, y = q[1] / n, z = q[2] / n, w = q[3] / n;
  const tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]);
  return [v[0] + w * tx + (y * tz - z * ty), v[1] + w * ty + (z * tx - x * tz), v[2] + w * tz + (x * ty - y * tx)];
}

/**
 * Where ribbon i's head is at time `s` of the loop (seconds, wrapped to the 1 s sequence), in yards (x forward, y left, z up).
 * The two long wobbles (1.07 and 1.23 s) are fitted to the loop so it has no seam.
 */
export function ribbonAt(i, s, k = 1) {
  const R = RIBBONS[i], ms = (((s % 1) + 1) % 1) * 1000;
  const m = track(R.move, ms);
  const v = [R.pivot[0] * k + m[0], R.pivot[1] * k + m[1], R.pivot[2] * k + m[2]];
  const a = rot(track(R.spin, ms), v);
  return rot(track(R.wobble, (ms * R.wobbleMs) / 1000), a);
}

/** Project a model point (yards) to the scene: x forward is right, z up is up, the depth leans a little (the camera looks down), 12 px a yard times `px`. */
export function project(v, px) {
  return [v[0] * px, -v[2] * px + v[1] * px * 0.3, v[1]];
}

/**
 * The three ribbons at time t of a 1 s loop: soft gold trails behind each head, bright at the head and fading to the tail, at `px`
 * pixels a yard, `k` the pivots' reach, `a` the whole's alpha (0..1) over time as a function, `C` the 8-step ramp.
 */
export function ribbons(p, t, C, { px = 20, k = 1, a = 1, width = 1, life = 1, side = 0, cx = 0, cy = 0 } = {}) {
  const E = 0.02; // the client's 50 edges a second
  for (let i = 0; i < 3; i++) {
    const R = RIBBONS[i], base = hex(R.color), L = R.life * life, n = Math.round(L / E);
    let px0 = null, py0 = null;
    for (let j = n; j >= 0; j--) {
      const tt = t - j * E, q = j / n;
      const [x0, y0, d] = project(ribbonAt(i, tt, k), px), x = x0 + cx, y = y0 + cy;
      const f = (1 - q) ** 1.2, back = d > 0 ? 0.7 : 1; // y left: the far side of the body is dimmer
      const c = q < 0.1 ? C[6] : q < 0.35 ? C[5] : q < 0.65 ? base : C[3];
      // side: 0 draws it all, 1 only the far half (behind the body), 2 only the near one
      if (px0 !== null && (side === 0 || (side === 1) === d > 0)) {
        // the band: a translucent soft body under a one-pixel bright edge (never a dithered line)
        if (f > 0.15) p.disc(x, y, (0.8 + 1.5 * f) * width, base, 0.34 * f * a * back);
        const m = Math.max(1, Math.ceil(Math.hypot(x - px0, y - py0)));
        for (let s = 0; s < m; s++) tdot(p, px0 + ((x - px0) * s) / m, py0 + ((y - py0) * s) / m, c, Math.min(1, 1.15 * f) * a * back);
        if (q < 0.45) p.light(x, y, base, 0.3 * f * a);
      }
      px0 = x;
      py0 = y;
    }
    const [hx, hy, hd] = project(ribbonAt(i, t, k), px), x = hx + cx, y = hy + cy;
    if (side !== 0 && (side === 1) !== hd > 0) continue;
    p.dot(x, y, WHITE, a);
    p.dot(x + 1, y, C[5], 0.6 * a);
    p.dot(x - 1, y, C[5], 0.6 * a);
    p.light(x, y, base, 0.6 * a);
  }
}
