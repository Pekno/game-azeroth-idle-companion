// Shared by the druid's Balance and nature debuff effects (Wrath, Moonfire, Starfire, Faerie Fire, Insect Swarm): the client's
// own colours as ramps, a jagged lightning stroke, the client's starflash and a butterfly. Files starting with _ are helpers.
// Local coordinates as in _lib.js (a body about 28 px, feet at 0, chest at -13, head at -22).

import { rng, TAU, WHITE, hex, mix } from "../../core/index.js";
import { tdot } from "./_lib.js";

/** Wrath's yellow-green lightning (lightning_green, lightningball_green), dark to bright. */
export const WRATH = ["#061804", "#0e3608", "#1d6410", "#3f9d18", "#86d824", "#c4f23c", "#eeff9a", "#ffffff"];
/** Moonfire's flame on the target (ribbonblur1bea_gold over blue_glow2, the gradient's #2f0090), dark to bright. */
export const MOONFLAME = ["#0c0630", "#2f0090", "#5a2cc0", "#b67a1c", "#f2b02c", "#ffd861", "#fff1b0", "#ffffff"];
/** Starfire's blue-violet star (the model's #45bbe6 ring, the flares' #9443f0 to #3c77f1 to white), dark to bright. */
export const STARFIRE = ["#0a0a38", "#241a7c", "#4a2ab8", "#6a3ee8", "#3c77f1", "#48d7e4", "#b7ecff", "#ffffff"];
/** Faerie Fire's gold (the butterfly's #f9bb36 wings, star7b's #e1c241), dark to bright. */
export const FAERIE = ["#2a1a08", "#5c3a10", "#a86a14", "#e09a24", "#f9bb36", "#ffd870", "#fff0b0", "#ffffff"];
/** Insect Swarm's green (green_glow2a's #317b36 to #409458, the ribbons' #2da100), dark to bright. */
export const SWARM = ["#06160a", "#0e2e14", "#1a5a22", "#317b36", "#409458", "#7ac488", "#b5cfb9", "#e8f4ea"];

/**
 * A jagged stroke from (x0, y0) to (x1, y1): `n` segments, each point thrown off the line by up to `jag` px (a fresh throw every
 * 20th of a second, the client's ribbons run 50 edges a second), tapering to nothing at both ends when `pin` is true.
 * Core colour `core` (white-hot), halo colour `c`, alpha `a`. Returns nothing.
 */
export function zap(p, x0, y0, x1, y1, seed, t, { n = 4, jag = 1.6, c, core = WHITE, a = 1, pin = true, glow = 0.25 } = {}) {
  const f = Math.floor(t * 20), R = rng(seed, f, 77), dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L;
  let px = x0, py = y0;
  for (let i = 1; i <= n; i++) {
    const u = i / n, off = i === n && pin ? 0 : (R.next() * 2 - 1) * jag * (pin ? Math.sin(Math.PI * u) : 1);
    const qx = x0 + dx * u + nx * off, qy = y0 + dy * u + ny * off;
    p.line(px, py, qx, qy, c, a);
    p.line(px, py - 0.6, qx, qy - 0.6, core, a * 0.9);
    if (glow) p.light((px + qx) / 2, (py + qy) / 2, c, glow * a);
    px = qx;
    py = qy;
  }
}

/** The client's starflash: eight uneven rays (the long ones on the diagonals) round a white heart, slowly turning. */
export function starflash(p, x, y, r, C, a, rot = 0) {
  if (a <= 0.02 || r < 1) return;
  p.glow(x, y, r * 2.1, C[4], 0.42 * a);
  p.glow(x, y, r * 0.9, C[6], 0.5 * a);
  for (let k = 0; k < 8; k++) {
    const g = rot + (k * TAU) / 8, len = r * (k % 2 ? 0.5 : 1) * (0.85 + 0.15 * Math.sin(k * 2.7 + rot * 3));
    for (let i = 1; i <= len; i++) {
      const u = i / len, c = u < 0.4 ? C[7] : u < 0.72 ? C[6] : C[5];
      tdot(p, x + Math.cos(g) * i, y + Math.sin(g) * i, c, a * (1 - u * 0.55));
    }
  }
  p.circle(x, y, Math.max(1, r * 0.22), C[6], a);
  p.px(x, y, WHITE);
}

/**
 * A small butterfly seen a little from above, wings flapping: `flap` 0..1 is how open they are, `s` its size (1 = about 5 px across),
 * wings colour C[4] with a C[6] spot, body C[2]. Alpha `a`.
 */
export function butterfly(p, x, y, flap, C, a = 1, s = 1) {
  if (a <= 0.02) return;
  const w = Math.max(0.5, 2.6 * s * (0.35 + 0.65 * flap)), h = 1.9 * s;
  // upper and lower wings on each side of the body
  for (const sx of [-1, 1]) {
    p.tri(x, y - 0.3, x + sx * w, y - h, x + sx * w * 0.8, y + 0.2, C[4], a);
    p.tri(x, y, x + sx * w * 0.8, y + 0.4, x + sx * w * 0.45, y + h * 0.9, C[3], a);
    if (w > 1.5) tdot(p, x + sx * w * 0.6, y - h * 0.45, C[6], a);
  }
  p.px(x, y - 0.4, C[2]);
  p.px(x, y + 0.6, C[2]);
  p.light(x, y, C[5], 0.3 * a);
}

/** A colour from a three-stop ramp at q in 0..1 (the client's particles fade through three colours over their life). */
export function ramp3(stops, q) {
  const s = stops.map(hex);
  return q < 0.5 ? mix(s[0], s[1], q * 2) : mix(s[1], s[2], (q - 0.5) * 2);
}

/**
 * A continuous 1 px stroke from (x0, y0) to (x1, y1) with true translucency (a plain line at alpha < 1 comes out as a dither):
 * colour c, alpha a, `w` extra pixels of thickness above and below. Each pixel is drawn once.
 */
export function soft(p, x0, y0, x1, y1, c, a, w = 0) {
  if (a <= 0.02) return;
  const n = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
  const seen = new Set();
  for (let i = 0; i <= n; i++) {
    const x = Math.round(x0 + ((x1 - x0) * i) / n), y = Math.round(y0 + ((y1 - y0) * i) / n);
    for (let d = -w; d <= w; d++) {
      const key = x * 4096 + (y + d);
      if (seen.has(key)) continue;
      seen.add(key);
      tdot(p, x, y + d, c, a);
    }
  }
}
