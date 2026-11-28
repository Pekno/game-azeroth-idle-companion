// Shared by the rogue's finishers and bleeds (eviscerate, bloody-explosion, bloodlust-hand, expose-armor; a helper, not an effect):
// the client's own colours for them and the small drawing pieces they have in common. Read from the client's models
// (eviscerate_cast_hands, feint_impact_chest, bloodlust_state_hand, bloodyexplosion, exposearmor_head), sized for a 320 x 200 scene
// where a body is about 28 px tall (feet at 0, chest at -13, head at -22, hand at (9, -12)).

import { clamp, cycle, smooth, TAU, WHITE } from "../../core/index.js";
import { BLOOD } from "./_blows.js";
import { tdot } from "./_lib.js";

export { BLOOD };

/** The finisher's fire, dark to bright (8 steps): the client's red -> orange -> yellow of the gathering hands and the cut's flare. */
export const EVISC = ["#240308", "#560a0c", "#9a1210", "#e01e18", "#ff5a14", "#ff9a1f", "#f9f11f", "#ffffff"];

/** The bloodlust hand's smoulder, dark to bright: gold at the heart of the glow cooling to the cloud's red. */
export const LUST = ["#1a0204", "#4a0606", "#8a0a08", "#d40d06", "#ff2a08", "#ff7a10", "#ffd800", "#fff4b0"];

/** Expose Armor's crest: the silver shield lit gold then blue, and the stars gold -> white -> cyan, dark to bright. */
export const CREST = ["#0a1236", "#1a3480", "#2f5cc8", "#51a0ff", "#8cc8ff", "#c6e6ff", "#f0fbff", "#ffffff"];

/** One drop of blood at (x, y) travelling (vx, vy): a lit head and, when it is fast, a darker stretched tail. q is its age 0..1. */
export function bloodDrop(p, C, x, y, vx, vy, q, big = false) {
  const a = q < 0.6 ? 1 : 1 - (q - 0.6) / 0.4;
  if (a <= 0.05) return;
  const sp = Math.hypot(vx, vy) || 1, L = clamp(sp / 45, 0, 2.2), ux = vx / sp, uy = vy / sp;
  if (L > 0.8) tdot(p, x - ux * L, y - uy * L, C[2], a * 0.8);
  tdot(p, x, y, q < 0.35 ? C[5] : C[4], a);
  if (big) {
    tdot(p, x + 1, y, C[3], a);
    tdot(p, x, y + 1, C[3], a);
    tdot(p, x - 1, y - 1, C[6], a * 0.9);
  }
}

export { WHITE };

/**
 * The bloodlust hand at (0, 0), a cycle of 1 s (the model's Stand): a red glow billboard breathing on the hand, red cloud wisps
 * (clouds8x8) curling off it and shrinking, and a few slow gold motes (shockwave4white) that cool to red. `env` 0..1 is how much of
 * it is there (a one-shot's fade in and out, 1 for the held state); `C` is LUST.
 */
export function lustHand(p, t, C, S, env) {
  if (env <= 0.01) return;
  const breath = 0.85 + 0.15 * Math.sin(t * TAU);
  p.glow(0, 0, 11, C[3], 0.6 * env * breath);
  p.glow(0, 0, 6, C[4], 0.55 * env * breath);
  p.glow(0, 0, 1.8, C[5], 0.4 * env);
  // the cloud wisps: red, born at the hand, drifting out and shrinking (3.3 px to a speck in 0.7 s)
  cycle(t, 1, 14, S, 0.7, (age, life, r) => {
    const q = age / life, a = r.range(0, TAU), d = r.range(2.5, 7) * q + 0.5, r0 = (2.4 - 1.9 * q) * (0.8 + 0.4 * r.next());
    if (r0 < 0.5) return;
    p.disc(Math.cos(a) * d, Math.sin(a) * d * 0.8 - 2.5 * q, r0, q < 0.5 ? C[4] : C[3], 0.6 * env * (1 - q * q));
  });
  // the gold motes: bigger, slower, rising a little, cooling from gold to red
  cycle(t, 1, 4, S + 5, 1, (age, life, r) => {
    const q = age / life, a = r.range(0, TAU), d = r.range(1, 4) * q;
    const s = 1 + 1.6 * smooth(0, 1, q), c = q < 0.3 ? C[6] : q < 0.6 ? C[5] : C[4];
    p.disc(Math.cos(a) * d, Math.sin(a) * d * 0.7 - 5 * q, s, c, 0.5 * env * (1 - q) * Math.min(1, q * 6));
  });
}
