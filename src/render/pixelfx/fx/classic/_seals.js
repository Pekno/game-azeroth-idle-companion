// Shared by the paladin's seals and blessings (blessing-rune, blessing-bubble, seal-crown, seal-strike): an elliptical pool of
// light on the floor, a rune circle on the floor plane, and the blessing impact's looks (the client's colours, one per model).
// Local coordinates as in _lib.js: feet at (0, 0), body `h` px tall.

import { TAU, WHITE, mix, hex } from "../../core/index.js";
import { tdot } from "./_lib.js";

/**
 * The five blessing impacts of the classic client (spells/seal*_impact_base.m2: one model, five colourings), each as the ramp its
 * column and floor glow are drawn in (dark to bright), the ring's two tones and the sparks' three stops (the particle's colour over
 * its life). The client's colours: Might's column is the orange flame texture (ribbonblur1d) and its glow red (red_glow3), its sparks
 * yellow to orange to red; Wisdom's (and Kings') column the blue one (ribbonblur1b), its glow dark blue (blue_glow2), its sparks white
 * going green (#0de70d); Sanctuary's purple (mesh #bc22ee, purple_glow, sparks white to #d740f2); Protection's the grey-white column
 * (ribbonblur1), a yellow glow (yellow_glow3a) and sparks white to orange (#f4a11f); Righteous Fury's the red mesh (#e32323) with red
 * sparks (#f03319 to #ff3131).
 */
export const LOOKS = {
  might: {
    ramp: ["#2a0606", "#5a0e0a", "#9a1a10", "#d83a18", "#f17531", "#f8b020", "#f8f019", "#fffbd0"],
    spark: ["#f8f019", "#f17531", "#fb431f"],
  },
  wisdom: {
    ramp: ["#04103a", "#0a2270", "#1640b8", "#2f78e8", "#5cb4ff", "#a0e0ff", "#e0f8ff", "#ffffff"],
    spark: ["#ffffff", "#ffffff", "#0de70d"],
  },
  sanctuary: {
    ramp: ["#10041e", "#2a0a50", "#4e1090", "#7a1cc0", "#bc22ee", "#d740f2", "#ee9cfa", "#ffffff"],
    spark: ["#ffffff", "#d740f2", "#bc1fe3"],
  },
  protection: {
    ramp: ["#2c2408", "#6a5a1a", "#a89430", "#d8c850", "#f0e68a", "#faf4b8", "#fffde8", "#ffffff"],
    spark: ["#ffffff", "#ffffff", "#f4a11f"],
  },
  fury: {
    ramp: ["#240404", "#580a0a", "#9a1010", "#e32323", "#ff3131", "#ff7a5a", "#ffc0a0", "#ffffff"],
    spark: ["#f03319", "#ff3131", "#fb431f"],
  },
};

/** A colour along a ramp of three stops (t 0..1). */
export const stops = (s, t) => (t < 0.5 ? mix(hex(s[0]), hex(s[1]), t / 0.5) : mix(hex(s[1]), hex(s[2]), (t - 0.5) / 0.5));

/** An elliptical pool of light on the floor: k at its centre falling to 0 at the rim (rx wide, ry tall). */
export function pool(p, cx, cy, rx, ry, c, k) {
  if (k <= 0.004 || rx < 1 || ry < 0.5) return;
  p.each(cx - rx, cy - ry, cx + rx, cy + ry, (x, y, sx, sy) => {
    const dx = (x - cx) / rx, dy = (y - cy) / ry, d = dx * dx + dy * dy;
    if (d >= 1) return;
    const f = 1 - Math.sqrt(d);
    p.add(sx, sy, c, f * f * k);
  });
}

/**
 * A rune circle lying on the floor plane (a flat ellipse, `sy` its squash) round (cx, cy), radius r, turned by `turn` radians: a thin
 * bright rim, a dimmer inner ring, and `marks` runes round it (a tick out of the rim and a lit dot just inside it, the glyph's
 * stand-in at 1 px; `solid` makes the inner ring whole, at `inner` of the radius). Drawn in two halves (`back` the far one, behind the body). c0 the rim, c1 the runes, a the alpha.
 */
export function runeCircle(p, cx, cy, r, sy, turn, c0, c1, a, back, marks = 8, inner = 0.7, solid = false) {
  if (r < 1 || a <= 0.01) return;
  const n = Math.max(16, Math.ceil(r * TAU * 1.3));
  for (let i = 0; i < n; i++) {
    const g = (i / n) * TAU, far = Math.sin(g) < 0;
    if (far !== back) continue;
    const x = cx + Math.cos(g) * r, y = cy + Math.sin(g) * r * sy;
    tdot(p, x, y, c0, a * (back ? 0.7 : 1));
  }
  // the inner ring, fainter and dashed
  const ni = Math.max(12, Math.ceil(r * inner * TAU));
  for (let i = 0; i < ni; i++) {
    if (!solid && i % 3 === 2) continue;
    const g = (i / ni) * TAU - turn * 0.6, far = Math.sin(g) < 0;
    if (far !== back) continue;
    tdot(p, cx + Math.cos(g) * r * inner, cy + Math.sin(g) * r * inner * sy, c1, a * (solid ? 0.9 : 0.55));
  }
  // the runes: a tick standing out of the rim, a dot inside it
  for (let k = 0; k < marks; k++) {
    const g = turn + (k / marks) * TAU, far = Math.sin(g) < 0;
    if (far !== back) continue;
    const ca = Math.cos(g), sa = Math.sin(g), big = k % 2 === 0;
    tdot(p, cx + ca * (r + 1), cy + sa * (r + 1) * sy, big ? WHITE : c1, a);
    if (big) tdot(p, cx + ca * (r + 2), cy + sa * (r + 2) * sy, c1, a * 0.8);
    tdot(p, cx + ca * (r - 1.5), cy + sa * (r - 1.5) * sy, c1, a * 0.8);
  }
}
