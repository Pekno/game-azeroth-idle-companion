// Shared by the warrior's strike impacts (decisive-strike, bloody-explosion, maim-hit, sunder-hit, disarm-hit): the colours read from the
// client's own models and the few shapes they share. Files starting with _ are helpers, not effects.

import { TAU, WHITE, rng, ease, hex } from "../../core/index.js";
import { tdot } from "./_lib.js";

/**
 * decisivestrike_impact_chest.m2's colours, dark to bright: the violet the plume and the ring end in, then the red the ring starts as.
 * (#3f0086 #510090 #8123bd are the model's own violets, #be0009 #d00000 its reds.)
 */
export const DECISIVE = ["#0c0220", "#2a0560", "#3f0086", "#6a1aa8", "#8123bd", "#be0009", "#e8341e", "#ffd8cc"];
/** sunder_impact_chest.m2's colours, dark to bright: the blue-violet motes (#4e00a6 #6d1dd1 #9e1df0) and the ring's blue (#3a13ff). */
export const SUNDER = ["#0a0030", "#2100b0", "#3a13ff", "#4e00a6", "#6d1dd1", "#9e1df0", "#c8a8ff", "#f4ecff"];
/** disarm_impact_chest.m2's colours, dark to bright: the same motes in red (#a30000 #b70000 #e60202 #ff1d1d). */
export const DISARM = ["#1a0000", "#4a0404", "#7a0000", "#a30000", "#c40000", "#e60202", "#ff1d1d", "#ffd0c8"];
/** maim_impact_chest.m2's colours, dark to bright: the blue ribbons (0,18,192) and the violet they end in (127,107,227). */
export const MAIM = ["#04003a", "#0a0090", "#0012c0", "#2a14d0", "#4301cb", "#7f6be3", "#b4a4f6", "#f2eeff"];

/** A thin 1 px ring of radius r round (x, y), squashed by sy; c may be a function of the angle; a its alpha. */
export function thinRing(p, x, y, r, c, a, sy = 1) {
  if (r < 0.8 || a <= 0.02) return;
  const n = Math.max(14, Math.ceil(r * TAU * 1.5));
  for (let i = 0; i < n; i++) {
    const g = (i / n) * TAU;
    tdot(p, x + Math.cos(g) * r, y + Math.sin(g) * r * sy, typeof c === "function" ? c(g) : c, a);
  }
}

/** A spark with a streak behind it along its velocity (vx, vy): head color c, tail color t, alpha a, length L px at most. */
export function streak(p, x, y, vx, vy, c, t, a, L = 3) {
  const v = Math.hypot(vx, vy) || 1, l = Math.min(L, v / 18);
  if (l > 0.8) p.line(x, y, x - (vx / v) * l, y - (vy / v) * l, (u) => (u < 0.4 ? c : t), a);
  else tdot(p, x, y, c, a);
}

/**
 * The gathering that Sunder Armor and Disarm are made of (their client models are the same, in two colours): motes fly in from a
 * sphere round the chest, then a pop (a small burst, optionally a ring) where they meet. `o.gather` is when the motes arrive.
 * C is the ramp: C[3..5] the motes going in, C[5..7] the burst; `ring` ([dark, bright] colors) draws the shockwave ring.
 */
export function converge(p, t, o, C, ring) {
  const k = o.size, T = o.pop, S = o.seed;
  // the motes going in: born over the first part, each flying straight to the chest (a trail behind it), brightening as it nears
  for (let i = 0; i < 22; i++) {
    const R = rng(S, i), t0 = R.range(0, T * 0.75), life = R.range(0.3, 0.45), u = (t - t0) / life;
    if (u < 0 || u > 1) continue;
    const a0 = R.range(0, TAU), r0 = R.range(14, 21) * k, pos = (w) => [Math.cos(a0) * r0 * (1 - w ** 1.4), Math.sin(a0) * r0 * 0.85 * (1 - w ** 1.4)];
    const [x, y] = pos(u), [px, py] = pos(Math.max(0, u - 0.16));
    const al = Math.min(1, u * 6) * (1 - ease.inCubic(u));
    p.line(px, py, x, y, (w) => (w > 0.5 ? C[6] : C[4]), al * 0.85);
    tdot(p, x, y, u > 0.55 ? C[7] : C[6], al);
    if (u < 0.7) tdot(p, x + 1, y, C[5], al * 0.7);
    p.light(x, y, C[4], 0.3 * al);
  }
  // the pull: a soft light gathering at the chest as they arrive
  const g = ease.inQuad(Math.min(1, t / T));
  if (t < T) p.glow(0, 0, 6 + 6 * k * g, C[4], 0.12 + 0.35 * g);
  // the pop
  const q = t - T;
  if (q < 0) return;
  if (q < 0.034) p.circle(0, 0, 2.4 * k, WHITE, 1);
  else if (q < 0.07) p.circle(0, 0, 1.4 * k, C[7], 0.9);
  p.glow(0, 0, 14 * k, C[5], 0.7 * Math.exp(-q / 0.07));
  p.glow(0, 0, 5 * k, WHITE, 0.45 * Math.exp(-q / 0.04));
  for (let i = 0; i < 9; i++) {
    const R = rng(S, 77, i), life = R.range(0.22, 0.45), u = q / life;
    if (u > 1) continue;
    const a = R.range(0, TAU), sp = R.range(40, 100) * k, drag = 3.2, f = (1 - Math.exp(-drag * q)) / drag;
    const x = Math.cos(a) * sp * f, y = Math.sin(a) * sp * f * 0.9, ve = Math.exp(-drag * q);
    const al = 1 - u * u;
    streak(p, x, y, Math.cos(a) * sp * ve, Math.sin(a) * sp * ve, u < 0.35 ? C[7] : C[6], C[4], al, 3.5);
    p.light(x, y, C[5], 0.3 * (1 - u));
  }
  if (ring) {
    const u = q / 0.45;
    if (u < 1) {
      const r = (2 + ease.outCubic(u) * 9) * k;
      thinRing(p, 0, 0, r, hex(u < 0.3 ? ring[1] : ring[0]), Math.min(1, u * 8) * (1 - u) ** 0.9, 0.95);
      if (u < 0.6) thinRing(p, 0, 0, r * 0.82, hex(ring[0]), 0.45 * (1 - u / 0.6), 0.95);
    }
  }
}
