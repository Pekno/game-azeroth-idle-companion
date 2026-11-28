// Shared by the priest's Divine Spirit and Prayer of Healing (files starting with _ are helpers, not effects): both are read from sphere
// emitters on the chest (spells/holyprotection_chest.m2 and spells/prayerofhealing_chest.m2) that throw the same three things: a
// cloud of tiny gold specks (grad2db, 0.2 to 0.3 px) drawn in to the chest, little stars and star flashes (star5a, starflashyellow:
// 1 to 1.7 px, spinning, orange #ff9c00 to pale yellow #feff9c to white) thrown out of it and slowing, and a ring of radial streaks
// (shockwave10b). Local coordinates as in _lib.js: feet at (0, 0), body `h` px tall.

import { stream, fly, TAU, WHITE, mix, hex } from "../../core/index.js";
import { tdot } from "./_lib.js";

/** The client's sparks (#ff9c00 to #feff9c to white) as a ramp, dark to bright. */
export const SPARK_GOLD = ["#2a1c08", "#6a3e0a", "#b86a10", "#ff9c00", "#ffd24a", "#feff9c", "#fffbe0", "#ffffff"];

/** A particle's colour over its life through three stops (hex strings). */
export function stops3(s, q) {
  return q < 0.5 ? mix(hex(s[0]), hex(s[1]), q / 0.5) : mix(hex(s[1]), hex(s[2]), (q - 0.5) / 0.5);
}

/** The share of the client's sparkles the priest keeps (the owner, 2026-11-25: « lower the sparkle effects »). */
export const SPARKLE = 0.5;

/**
 * Specks drawn in to (cx, cy): born on a circle of radius R0 round it, flying in at `speed` px/s, gone on arrival or at the end of their
 * `life`; `rate` a second between t0 and t1; colour over their life through `col` (three hex stops), alpha rising and falling.
 */
export function converge(p, t, { t0, t1, rate, cx, cy, R0, speed, life, col, seed, a = 1, sq = 1 }) {
  stream(t, t0, t1, rate * SPARKLE, seed, life, (age, L, R) => {
    const q = age / L, g = R.range(0, TAU), r0 = R0 * (0.55 + 0.45 * R.next()), r = r0 - speed * age;
    if (r < 0.3) return;
    const x = cx + Math.cos(g) * r, y = cy + Math.sin(g) * r * sq, al = Math.sin(Math.min(1, q * 1.2) * Math.PI) ** 0.7 * a;
    tdot(p, x, y, stops3(col, q), al);
    if (q < 0.5) p.light(x, y, hex(col[1]), 0.18 * al);
  });
}

/**
 * Stars thrown out of (cx, cy) in every direction, slowing under `drag`, `rate` a second between t0 and t1, `life` seconds, `speed` px/s:
 * a pixel with, at its brightest and on a flicker, a small cross (the client's 1.7 px star); `col` three hex stops over the life, `big`
 * the share that are the starflash's longer cross.
 */
export function starBurst(p, t, { t0, t1, rate, cx, cy, spread = 4, speed, drag, life, col, seed, a = 1, big = 0.25, sq = 1 }) {
  stream(t, t0, t1, rate * SPARKLE, seed, life, (age, L, R) => {
    const q = age / L, g = R.range(0, TAU), sp = speed * R.range(0.8, 1.2), r0 = spread * Math.sqrt(R.next());
    const [x, y] = fly(cx + Math.cos(g) * r0, cy + Math.sin(g) * r0 * sq, Math.cos(g) * sp, Math.sin(g) * sp * sq, age, 0, drag);
    const env = Math.sin(Math.min(1, q * 1.1) * Math.PI), al = env * a, c = stops3(col, q);
    if (al <= 0.04) return;
    tdot(p, x, y, q > 0.15 && q < 0.7 ? WHITE : c, al);
    // the spin: the cross winks, plus and then X
    if (env > 0.45 && Math.floor(age * 12 + R.range(0, 4)) % 3 !== 0) {
      const arm = R.chance(big) ? 2 : 1;
      for (let k = 1; k <= arm; k++) {
        tdot(p, x - k, y, c, al * (k === 1 ? 0.7 : 0.45));
        tdot(p, x + k, y, c, al * (k === 1 ? 0.7 : 0.45));
        tdot(p, x, y - k, c, al * (k === 1 ? 0.7 : 0.45));
        tdot(p, x, y + k, c, al * (k === 1 ? 0.7 : 0.45));
      }
    }
    p.light(x, y, hex(col[1]), 0.28 * al);
  });
}

/**
 * A ring of radial streaks (shockwave10b: dashes between 55 and 95 % of the half width, brightest through their middle) of half width r
 * round (cx, cy), squashed to `sy`, turned by `spin` radians; `C` an 8-step ramp, `a` the alpha, `count` dashes.
 */
export function streakRing(p, cx, cy, r, sy, spin, C, a, count, seed) {
  if (r < 2 || a <= 0.01) return;
  for (let i = 0; i < count; i++) {
    const h = ((i * 2654435761 + seed * 97) >>> 0) / 4294967296, g = (i / count) * TAU + spin + (h - 0.5) * 0.08;
    const len = (0.3 + 0.12 * ((h * 7) % 1)) * r, r0 = (0.52 + 0.1 * ((h * 13) % 1)) * r, steps = Math.max(3, Math.round(len * 1.4)), ca = Math.cos(g), sa = Math.sin(g);
    for (let s = 0; s <= steps; s++) {
      const u = s / steps, rr = r0 + len * u, al = Math.sin(u * Math.PI) ** 0.8 * a;
      const x = cx + ca * rr, y = cy + sa * rr * sy;
      tdot(p, x, y, u > 0.6 ? C[6] : u > 0.25 ? C[5] : C[4], al);
      if (u > 0.3 && u < 0.8) p.light(x, y, C[4], 0.12 * al);
    }
  }
}
