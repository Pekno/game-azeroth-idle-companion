// Shared by the rogue's strikes (sinister-strike, backstab-hit, ghostly-strike, riposte; a helper, not an effect): the client's
// spiky ring (shockwave10c / shockwave10d: a ring of short radial streaks round a dark hole), a glint (a bright star and a vertical
// sliver of light, the model's red_star2 quad and its tall thin plane), and a drifting mote with a soft light. Sized for a fight
// scene where a body is about 28 px tall.

import { TAU, WHITE, rng } from "../../core/index.js";
import { tdot } from "./_lib.js";
import { starFlash } from "./_strikes.js";

/**
 * A ring of short radial streaks: centre (cx, cy), radius r to the inner end of each streak, streaks `len` px long (uneven), `n` of
 * them turned by `rot`. cOf(u, k) gives the colour along a streak (u 0 inner end to 1 tip) for streak k's brightness 0..1; a the alpha.
 */
export function spikeRing(p, cx, cy, r, len, n, rot, cOf, a, seed = 1) {
  if (a <= 0.02 || r < 0.5) return;
  for (let i = 0; i < n; i++) {
    const R = rng(seed, i), g = rot + (i / n) * TAU + R.range(-0.12, 0.12), L = len * R.range(0.55, 1.35), k = R.range(0.35, 1);
    const cx_ = Math.cos(g), cy_ = Math.sin(g), steps = Math.max(1, Math.round(L));
    for (let s = 0; s <= steps; s++) {
      const u = s / steps;
      tdot(p, cx + cx_ * (r + L * u), cy + cy_ * (r + L * u), cOf(u, k), a * k * (1 - u * 0.55));
    }
  }
}

/**
 * The glint: a star of radius R with a white heart (the client's red_star2) and a tall thin sliver of light through it, half-height
 * `tall` px (the model's second plane), colour ramp C (dark to bright), alpha a.
 */
export function glint(p, x, y, R, tall, a, C, rot = 0.2) {
  if (a <= 0.02) return;
  starFlash(p, x, y, R, a, C, rot);
  if (tall > 1) {
    const n = Math.ceil(tall);
    for (let i = 1; i <= n; i++) {
      const u = i / n, al = a * (1 - u) ** 1.2;
      for (const sg of [-1, 1]) {
        tdot(p, x, y + sg * i, u < 0.35 ? WHITE : C[6], al);
        if (u < 0.5) tdot(p, x - 1, y + sg * i, C[5], al * 0.35);
        if (u < 0.5) tdot(p, x + 1, y + sg * i, C[5], al * 0.35);
      }
    }
  }
}

/** A drifting mote: a pixel with a one-pixel tail behind it along (dx, dy), a soft light round it; c its colour, a the alpha. */
export function mote(p, x, y, dx, dy, c, a, lightC, light = 0.3) {
  if (a <= 0.02) return;
  const v = Math.hypot(dx, dy) || 1;
  tdot(p, x, y, c, a);
  tdot(p, x - dx / v, y - dy / v, c, a * 0.5);
  if (lightC !== undefined) p.light(x, y, lightC, light * a);
}
