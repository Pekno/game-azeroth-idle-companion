// Shared by the Priest's shadow utility effects (silence-loop, vampiric-embrace, mana-burn, shadowform-loop), read from the classic
// client's own models (spells/shadowwordsilence_breath.m2, soothingkiss_impact_head.m2, manaburn_chest.m2, shadow_precast_med_base.m2):
// the client's colours as ramps, a keyed ramp lookup, the flame tongue of the violet flame flipbooks, and the light streak of the
// "tail" particles. (The hand's green smoke and green and violet rings that open these spells are shadow-hand.js's, played by the
// precast: they are not repeated here.) Files starting with _ are helpers, not effects.

import { mix, hex } from "../../core/index.js";
import { tdot } from "./_lib.js";

/** Mana Burn's and Shadowburn's violet flames, dark to bright: #4f37ff at the root, #7e37ff, then #d200ff's pink at the tips. */
export const FLAME_VIOLET = ["#06030c", "#140a24", "#2a1a8a", "#4f37ff", "#7e37ff", "#b24bff", "#e08cff", "#ffe8ff"];

/** The Vampiric Embrace streaks, dark to bright: blue #0000c4 at birth, violet #6516c6, magenta #d405c3 at their end. */
export const KISS = ["#0a0640", "#0000c4", "#3a0cc8", "#6516c6", "#a010c8", "#d405c3", "#ff7ae8", "#ffe8ff"];

/** Silence's breath, dark to bright: the model's #6500e2 violet at the middle, #c079ed lilac at the bright end. */
export const BREATH = ["#08031c", "#240a6a", "#4a10b8", "#6500e2", "#9200ee", "#c079ed", "#e6c4ff", "#ffffff"];

/** Shadowform's flames and smoke: indigo #220077 and #180056, blue #2d1fb3 and #2f8bd2, purple #550587; brightened to read. */
export const FORM = ["#05030f", "#12093a", "#220077", "#3a20b8", "#5a3cf0", "#7a6cff", "#b0a8ff", "#eae6ff"];

/** The smoke Mana Burn's model rises: #3c00ff over #3a2354, thinning to #b4a2c0. */
export const SMOKE_VIOLET = ["#3c00ff", "#3a2354", "#b4a2c0"].map(hex);

/** A three-stop ramp (colour numbers) read at q in 0..1. */
export const lerp3 = (r, q) => (q < 0.5 ? mix(r[0], r[1], q * 2) : mix(r[1], r[2], (q - 0.5) * 2));

/**
 * One tongue of violet flame, a teardrop standing at (x, y) (its base), `w` its half-width and `ht` its height, leaning `lean` px at
 * the tip, `q` how far it has burnt (0 root-bright, 1 tip), alpha a, over the ramp C: a dark rim, a violet body, a pale heart low.
 */
export function tongue(p, x, y, w, ht, lean, q, a, C) {
  if (a <= 0.02 || w <= 0.2) return;
  // solid while it burns (a dithered body reads as speckle), dithering out only as it dies
  a = a > 0.55 ? 1 : a / 0.55;
  const mid = q < 0.3 ? C[4] : q < 0.65 ? C[5] : C[6];
  p.ellipse(x + lean * 0.3, y - ht * 0.42, w + 0.7, ht * 0.5 + 0.7, C[2], a);
  p.ellipse(x + lean * 0.3, y - ht * 0.42, w, ht * 0.5, mid, a);
  // the tip: a thinner flame bent over by `lean`
  p.ellipse(x + lean * 0.85, y - ht * 0.82, w * 0.5, ht * 0.28, q < 0.5 ? C[5] : C[6], a);
  // the heart, lower and pale
  if (q < 0.55 && w > 1.6) p.ellipse(x, y - ht * 0.22, w * 0.45, ht * 0.22, C[6], a);
}

/**
 * A light streak: from (x0, y0) to its head (x1, y1), fading from the tail, colours c0 (tail) to c1 (head), alpha a, with a point
 * of light on the head. A 1 px line, the head's last pixels brightest.
 */
export function streak(p, x0, y0, x1, y1, c0, c1, a, light = 0.25) {
  if (a <= 0.02) return;
  const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0)));
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    tdot(p, x0 + (x1 - x0) * u, y0 + (y1 - y0) * u, mix(c0, c1, u), a * (0.25 + 0.75 * u));
  }
  p.light(x1, y1, c1, light * a);
}
