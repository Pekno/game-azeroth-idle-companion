import { TAU, WHITE, hex, mix, rng } from "../../core/index.js";
import { tdot } from "./_lib.js";

// Shared by Psychic Scream's fear (fear.js, fear-loop.js): the pieces of the client's fear state (spells/fear_state_base.m2 and
// fear_state_head.m2): the skull that hovers over a feared head, the spinning rune circle round it, and the tendril star that pulses
// at the head. Files starting with _ are helpers, not effects.

/** The fear's tones, dark to bright: the skull's #9578ff in shade and in light, the rings' #c123fb / #ab22eb, a pale lilac, white. */
export const FEAR = ["#08031a", "#1c0c52", "#3c1f9a", "#6a47e6", "#9578ff", "#b8a2ff", "#e2d8ff", "#ffffff"];
/** The rune circle's colours (the client's blue runes under the model's #90008b tint), dark to bright. */
export const RUNE = ["#12003a", "#2a0670", "#4a10b0", "#7218d8", "#a428e8", "#d070ff"];
/** The tendril star's: the client's #c123fb and #ab22eb, ending in its #f5e428 gold. */
export const STAR_FEAR = ["#c123fb", "#ab22eb", "#f5e428"].map(hex);

const WHITE_RUNE = hex("#ecc8ff");

const CRANIUM = [
  "..ooooo..",
  ".oBBBBBo.",
  "oBHHBBBBo",
  "oBBBBBBBo",
  "oB#BBB#Bo",
  "oB#BBB#Bo",
  ".oBBnBBo.",
  "..oTTTo..",
];
const JAW = ["..oTtTo..", "...ooo..."];

/**
 * The client's skull, 9 px wide: a violet skull with a pale lit left cheek, dark sockets with blue glows in them, and a jaw that drops
 * by `open` px. Centred on (cx, cy); `a` its alpha. C is the FEAR ramp resolved with fit(…, 8).
 */
export function skull(p, cx, cy, open, a, C) {
  const x0 = Math.round(cx) - 4, y0 = Math.round(cy) - 5;
  const col = { o: C[1], B: C[4], H: C[6], "#": C[0], n: C[2], T: C[6], t: C[5] };
  CRANIUM.forEach((row, j) => {
    for (let i = 0; i < 9; i++) {
      const ch = row[i];
      if (ch === ".") continue;
      let c = col[ch];
      // the right side of the face in shade
      if (ch === "B" && i > 5) c = C[3];
      tdot(p, x0 + i, y0 + j, c, a);
    }
  });
  JAW.forEach((row, j) => {
    for (let i = 0; i < 9; i++) {
      const ch = row[i];
      if (ch === ".") continue;
      tdot(p, x0 + i, y0 + 8 + j + open, ch === "o" ? C[1] : ch === "T" ? C[6] : C[5], a);
    }
  });
  // the blue glows in the sockets
  for (const ex of [2, 6]) {
    p.glow(x0 + ex + 0.5, y0 + 4.5, 4, hex("#2a8cff"), 0.5 * a);
    tdot(p, x0 + ex, y0 + 5, hex("#7cd2ff"), a);
  }
  p.glow(cx, cy, 10, C[3], 0.15 * a);
}

/**
 * The rune circle standing round the skull, seen at an angle: a thin dim ring, a brighter inner one, and a dozen glyphs of different
 * lengths running round the rim (`ph` 0..1 is one whole turn: the client's rune quad turns once in 1.07 s). Only the far half
 * (`back`) or the near half is drawn.
 */
export function runeRing(p, cx, cy, rx, ry, ph, a, back) {
  const R = RUNE.map(hex);
  const pts = (rrx, rry, n, fn) => {
    for (let i = 0; i < n; i++) {
      const g = (i / n) * TAU, far = Math.sin(g) < 0;
      if (far !== back) continue;
      fn(cx + Math.cos(g) * rrx, cy + Math.sin(g) * rry, g, i);
    }
  };
  // the rim and the inner ring, dim
  pts(rx, ry, Math.ceil(ry * TAU * 1.2), (x, y) => tdot(p, x, y, R[2], a * 0.7));
  pts(rx * 0.66, ry * 0.66, Math.ceil(ry * TAU * 0.8), (x, y) => tdot(p, x, y, R[3], a * 0.6));
  // the glyphs: short bright dashes along the rim, turning with the circle
  const N = 11;
  for (let k = 0; k < N; k++) {
    const R0 = rng(7, k), len = R0.range(0.12, 0.3) * TAU * 0.5, g0 = ((k + R0.range(-0.3, 0.3)) / N + ph) * TAU;
    const steps = Math.max(2, Math.round(len * ry * 0.5));
    for (let s = 0; s <= steps; s++) {
      const g = g0 + (s / steps) * len, far = Math.sin(g) < 0;
      if (far !== back) continue;
      const x = cx + Math.cos(g) * rx, y = cy + Math.sin(g) * ry;
      tdot(p, x, y, s === 0 || s === steps ? R[5] : WHITE_RUNE, a);
      if (k % 2 === 0) tdot(p, x - Math.cos(g) * 1, y - Math.sin(g) * 1, R[4], a * 0.9);
      if (k % 3 === 0) tdot(p, x + Math.cos(g) * 0.9, y + Math.sin(g) * 0.9, R[3], a * 0.8);
    }
  }
  p.glowRing(cx, cy, (rx + ry) * 0.5, 2.4, R[3], 0.14 * a);
}

/**
 * The tendril star at the head, face-on: `n` curved arms growing from radius r0 out to r1 as `q` (0..1) runs, spinning slowly, shining
 * #c123fb and #ab22eb and going gold at the very end of their life.
 */
export function tendrils(p, cx, cy, q, r0, r1, rot, a, n = 9) {
  if (a <= 0.02) return;
  const r = r0 + (r1 - r0) * (1 - (1 - q) ** 2), gold = Math.max(0, (q - 0.78) / 0.22);
  const base = q < 0.5 ? STAR_FEAR[0] : STAR_FEAR[1], c = mix(base, STAR_FEAR[2], gold);
  p.glow(cx, cy, r + 4, STAR_FEAR[1], 0.32 * a);
  for (let k = 0; k < n; k++) {
    const R0 = rng(11, k), g0 = rot + (k / n) * TAU + R0.range(-0.15, 0.15), len = r * R0.range(0.75, 1), bend = R0.range(-0.7, 0.7);
    const steps = Math.max(3, Math.round(len * 1.3));
    for (let s = 1; s <= steps; s++) {
      const u = s / steps, d = len * u, g = g0 + bend * u * u;
      const x = cx + Math.cos(g) * d, y = cy + Math.sin(g) * d;
      tdot(p, x, y, u < 0.35 ? mix(c, WHITE, 0.45) : c, a * (1 - u * 0.65));
      if (u < 0.5 && s % 2) tdot(p, cx + Math.cos(g + 0.18) * d, cy + Math.sin(g + 0.18) * d, c, a * 0.5);
    }
  }
}
