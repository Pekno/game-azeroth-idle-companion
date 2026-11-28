// Shared by the classic blows, shots and status effects (a helper, not an effect): the physical ramps, the swing's
// crescent smear and a few small marks, sized for a 320 x 200 fight scene where a body is about 28 px tall.
// The crescent (a thin smear thickest just behind its leading edge, cooling towards the tail) is adapted from Sprite
// Fusion's open-source slash (https://www.spritefusion.com/pixel-art-vfx/slash), MIT License, Copyright (c) 2026 Hugo Duprez.

import { clamp, TAU, WHITE } from "../../core/index.js";

/** Cold steel, dark to bright (8 steps): the plain swing's smear, whatever the class. */
export const STEEL = ["#10141c", "#252c3a", "#414c60", "#667690", "#92a2bc", "#c0cce0", "#e6edf8", "#ffffff"];
/** Struck metal and flesh-and-bone sparks, dark to bright: the physical hit's default colors. */
export const PHYS = ["#1a120c", "#3e2a1a", "#7a4a26", "#b8742e", "#e8a43c", "#ffd070", "#fff0b8", "#ffffff"];
/** Blood, dark to bright. */
export const BLOOD = ["#1c0408", "#3e0812", "#6e0e1c", "#9c1626", "#c8222f", "#e84a4a", "#ff8c82", "#ffd4cc"];

/** The point of an ellipse (center cx, cy; x radius r, y radius r * sy; tilted by rot) at angle a. */
export function ellipsePt(s, r, a) {
  const lx = Math.cos(a) * r, ly = Math.sin(a) * r * s.sy, c = Math.cos(s.rot), n = Math.sin(s.rot);
  return [s.cx + lx * c - ly * n, s.cy + lx * n + ly * c];
}

/**
 * A smear on the ellipse `s` ({ cx, cy, R, sy, rot }): from angle `ta` over `L` radians (signed), `W` px thick at
 * its fattest, tapering to a hair at the tail. `ramp` is dark to bright: white-hot on the outer rim while young,
 * darker steps inward, with age and towards the tail. `age` is 0 to 1, `dither` melts the tail through the dither.
 */
export function crescent(p, s, ta, L, W, ramp, age, dither = true) {
  if (Math.abs(L) < 0.02 || W < 0.4) return;
  const n = ramp.length, dir = Math.sign(L), span = Math.abs(L), c = Math.cos(s.rot), sn = Math.sin(s.rot), B = s.R + 2;
  p.shade(s.cx - B, s.cy - B, s.cx + B, s.cy + B, (x, y, out) => {
    const dx = x - s.cx, dy = y - s.cy, lx = dx * c + dy * sn, ly = (-dx * sn + dy * c) / s.sy, r = Math.hypot(lx, ly);
    if (r > s.R + 0.5 || r < s.R - W - 1) return;
    let u = (dir * (Math.atan2(ly, lx) - ta)) % TAU;
    if (u < 0) u += TAU;
    if (u > span) return;
    const v = u / span, w = W * Math.pow(Math.sin(Math.PI * Math.pow(v, 2)), 0.6);
    if (w < 0.55) return;
    const q = (s.R - r) / w;
    if (q < 0 || q > 1) return;
    const ci = q < 0.3 && age < 0.55 ? 0 : Math.round(q * (n - 1) * 0.7 + age * 2.4 - v * 0.9 + 0.5);
    out.c = ramp[n - 1 - clamp(ci, 0, n - 1)];
    out.a = dither ? Math.min(1, v / 0.3) : 1;
  });
}

/** A short streak along (dx, dy) from (x, y): c a color, or (u) => color; a is its alpha. */
export function streak(p, x, y, dx, dy, c, a = 1) {
  p.line(x, y, x + dx, y + dy, c, a);
}

export { WHITE };

/** One ray of a hit's cross from (x, y) along angle a: fat at the root, a hair at the tip, white cooling outward. */
export function ray(p, x, y, a, L, w, C, from = 0) {
  const c = Math.cos(a), s = Math.sin(a), n = C.length;
  for (let d = from * L; d <= L; d += 0.5) {
    const u = d / L, hw = w * Math.pow(1 - u, 1.5);
    const col = u < 0.3 ? WHITE : u < 0.6 ? C[n - 2] : u < 0.85 ? C[n - 3] : C[n - 4];
    p.px(x + c * d, y + s * d, col);
    for (let o = 0.5; o <= hw; o += 0.5) for (const e of [-o, o]) p.px(x + c * d - s * e, y + s * d + c * e, u < 0.3 && o < 1 ? C[n - 2] : C[n - 4]);
  }
}

/** A crisp white diamond of radius r with a pale rim. */
export function diamond(p, x, y, r, C) {
  const n = C.length;
  for (let dy = -r - 1; dy <= r + 1; dy++)
    for (let dx = -r - 1; dx <= r + 1; dx++) {
      const m = Math.abs(dx) + Math.abs(dy);
      if (m <= r) p.px(x + dx, y + dy, WHITE);
      else if (m === r + 1) p.px(x + dx, y + dy, C[n - 3]);
    }
}

/** Anger red to white-hot, dark to bright: the taunts and shouts. */
export const RAGE = ["#2a0608", "#5a0e10", "#921818", "#cc2a22", "#f04a34", "#ff8a68", "#ffd4b4", "#ffffff"];
