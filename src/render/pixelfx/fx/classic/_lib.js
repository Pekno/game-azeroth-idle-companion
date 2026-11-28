// Shared by the classic effects (files starting with _ are helpers, not effects): the schools' ramps, sized for a
// 320 x 200 fight scene where a body is about 28 px tall (feet at 0, chest at -13, head at -22, hand at (9, -12)).
// Classic-era spell visuals are additive particle sprites: soft glows, swirling motes, school-colored smoke, white
// cores only at the hottest moment. These helpers keep that vocabulary small and shared.

import { clamp, TAU, WHITE, ease } from "../../core/index.js";

/** The schools, dark to bright (8 steps), keyed like the game's DRAWN.schools. */
export const SCHOOL = {
  shadow: ["#06030c", "#140a24", "#2a1248", "#4a1f7a", "#6e34b0", "#9a62e0", "#c8a2f6", "#f0e2ff"],
  fire: ["#1f0b10", "#4a1118", "#8c1d1c", "#cc3a1a", "#f2701f", "#ffae35", "#ffe27a", "#fff8d6"],
  frost: ["#0c1430", "#162c5c", "#1f4f94", "#2f7fcc", "#58b4ec", "#9bdcff", "#d8f4ff", "#ffffff"],
  holy: ["#2a1c08", "#5a3e10", "#9a6c18", "#d8a428", "#ffd84a", "#fff09a", "#fffbe6", "#ffffff"],
  nature: ["#08200c", "#103a14", "#1d5e1e", "#33882a", "#58b23a", "#94dc5a", "#d2f6a0", "#ffffff"],
  arcane: ["#140a26", "#2b1252", "#481c88", "#7a3ac8", "#b070f0", "#dca8ff", "#f6e0ff", "#ffffff"],
  storm: ["#0a0f2e", "#172a78", "#2550d0", "#3f8cff", "#7cc8ff", "#b8e4ff", "#e8f8ff", "#ffffff"],
  // moonlight: silver blue with a violet shade, the druid's Moonfire and Starfire
  moon: ["#0c0a24", "#1c1a4a", "#2e3278", "#4658a8", "#6e8ed4", "#a8c6f0", "#e0ecff", "#ffffff"],
  // the hearthstone's cold blue light
  hearth: ["#081428", "#12305a", "#1e5490", "#3a84c8", "#68b4ec", "#a8dcff", "#e2f4ff", "#ffffff"],
};

/** Where a body's parts sit from its feet, for a body `h` px tall (the game's are 26 to 30). */
export const body = (h = 28) => ({ head: -h * 0.8, chest: -h * 0.47, top: -h });

/**
 * A flat ring on the floor round (x, y) of radius r, `sy` its squash, only its far half (back) or its near half:
 * dotted 1 px, color c (may be a function of the angle), alpha a.
 */
export function floorRing(p, x, y, r, sy, c, a, back) {
  if (r <= 0.5 || a <= 0.01) return;
  const n = Math.max(12, Math.ceil(r * TAU * 1.3));
  for (let i = 0; i < n; i++) {
    const g = (i / n) * TAU, far = Math.sin(g) < 0;
    if (far !== back) continue;
    tdot(p, x + Math.cos(g) * r, y + Math.sin(g) * r * sy, typeof c === "function" ? c(g) : c, a);
  }
}

/** A pixel at alpha a: solid when a is 1, truly translucent below (never a dither checkerboard). */
export function tdot(p, x, y, c, a = 1) {
  if (a <= 0.01) return;
  if (a >= 0.99) p.px(x, y, c);
  else p.blend(x, y, c, a);
}

/** A twinkle: a cross of arm `L` with a white heart, for the holy and arcane glints. */
export function twinkle(p, x, y, L, C, a = 1) {
  if (a <= 0.02) return;
  const l = Math.max(1, Math.round(L));
  for (let k = 1; k <= l; k++) {
    const c = k === l ? C[5] : C[6];
    p.dot(x - k, y, c, a);
    p.dot(x + k, y, c, a);
    p.dot(x, y - k, c, a);
    p.dot(x, y + k, c, a);
  }
  p.dot(x, y, WHITE, a);
  p.glow(x, y, 3 + L * 1.5, C[5], 0.35 * a);
}

/** A soft round puff of smoke or vapour, lit on top: radius r, its color c, alpha a. */
export function puff(p, x, y, r, c, top, a) {
  if (a <= 0.01 || r <= 0.3) return;
  p.disc(x, y, r, c, a);
  if (top && r > 1.2) p.disc(x - r * 0.25, y - r * 0.35, r * 0.55, top, a * 0.7);
}

/** 0 → 1 → 0 envelope over [t0, t1] with fast attack and a slower release. */
export const envelope = (t, t0, t1, attack = 0.15) => {
  if (t <= t0 || t >= t1) return 0;
  const u = (t - t0) / (t1 - t0);
  return u < attack ? ease.outQuad(u / attack) : 1 - ease.inQuad((u - attack) / (1 - attack));
};

export { clamp };
