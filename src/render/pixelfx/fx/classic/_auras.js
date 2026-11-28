// Shared by the classic auras (buffs, wards, held glows, heals over time...): a flat ring that travels on the body's
// plane, a leaflet, a rising mote. Local coordinates as in _lib.js: feet at (0, 0), body `h` px tall.

import { TAU, WHITE, smooth, rng } from "../../core/index.js";
import { tdot } from "./_lib.js";

/**
 * A ring of radius r, squashed to `sy`, centered on (x, y): drawn in two halves so the far half sits behind the body
 * (back = true) and the near half in front. c may be a function of the angle; `gap` leaves dashes.
 */
export function bodyRing(p, x, y, r, sy, c, a, back, gap = 0) {
  if (r <= 0.5 || a <= 0.01) return;
  const n = Math.max(14, Math.ceil(r * TAU * 1.2));
  for (let i = 0; i < n; i++) {
    const g = (i / n) * TAU, far = Math.sin(g) < 0;
    if (far !== back) continue;
    if (gap && Math.sin(g * gap) < -0.3) continue;
    tdot(p, x + Math.cos(g) * r, y + Math.sin(g) * r * sy, typeof c === "function" ? c(g) : c, a * (back ? 0.65 : 1));
  }
}

/**
 * A small leaflet at (x, y) pointing along `ang`, `L` px long: a lit midrib, a darker underside, a bright tip.
 * Foreshortens with `turn` (0..TAU, the leaflet tumbling) so it flutters rather than slides.
 */
export function leaflet(p, x, y, ang, L, C, a, turn = 0) {
  if (a <= 0.02) return;
  const fx = Math.cos(turn), ca = Math.cos(ang), sa = Math.sin(ang), n = Math.max(2, Math.round(L));
  for (let s = 0; s <= n; s++) {
    const u = s / n, w = Math.sin(u * Math.PI) * 1.9 * Math.abs(fx);
    const cx = x + ca * (s - n / 2), cy = y + sa * (s - n / 2);
    tdot(p, cx, cy, u > 0.8 ? C[7] : u < 0.25 ? C[4] : C[6], a);
    for (let k = 1; k <= Math.floor(w + 0.5); k++) {
      tdot(p, cx - sa * k, cy + ca * k, fx > 0 ? C[5] : C[4], a * 0.95);
      tdot(p, cx + sa * k, cy - ca * k, fx > 0 ? C[3] : C[3], a * 0.9);
    }
  }
  p.light(x, y, C[5], 0.3 * a);
}

/** A rising mote: a bright head with a short tail below it, soft light on the head. */
export function riseMote(p, x, y, C, a, big = false) {
  if (a <= 0.02) return;
  tdot(p, x, y, big ? WHITE : C[7], a);
  tdot(p, x, y + 1, C[6], a * 0.85);
  tdot(p, x, y + 2, C[5], a * 0.6);
  tdot(p, x, y + 3, C[4], a * 0.3);
  if (big) {
    tdot(p, x - 1, y, C[5], a * 0.6);
    tdot(p, x + 1, y, C[5], a * 0.6);
  }
  p.light(x, y, C[5], 0.4 * a);
}

/** 0..1 hold of a window with soft edges: in over [t0, t1], out over [t2, t3]. */
export const gate = (t, t0, t1, t2, t3) => smooth(t0, t1, t) * (1 - smooth(t2, t3, t));

/**
 * `cycle` with the births spread evenly round the period (particle i is born at (i + a little jitter) / count of it), for a loop
 * that holds a steady trickle instead of clumps and gaps. Same arguments as `cycle`: fn(age, life, r, i) for every live copy.
 */
export function steady(t, period, count, seed, life, fn) {
  for (let i = 0; i < count; i++) {
    const g = rng(seed, i, 911);
    const born = ((i + g.next() * 0.6) / count) * period;
    const L = typeof life === "function" ? life(g) : life;
    let age = (((t - born) % period) + period) % period;
    for (; age < L; age += period) fn(age, L, rng(seed, i), i);
  }
}
