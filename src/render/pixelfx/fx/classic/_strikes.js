// Shared by the paladin's strikes (holy-impact, hammer-justice-*, hammer-wrath, stun-swirl, repentance*): the client's star flash
// and its lens flare, drawn with lines and light. Files starting with _ are helpers, not effects.

import { clamp, lerp, WHITE } from "../../core/index.js";
import { tdot } from "./_lib.js";

/**
 * The client's star flash (starflashyellow / starflashyellowa: a hot core with eight thin rays, the four cardinal ones long and the
 * diagonals about half as long, turned a little off the axes): arm R px, alpha a, `C` the holy ramp. A white heart, gold rays.
 */
export function starFlash(p, x, y, R, a, C, rot = 0.2) {
  if (a <= 0.02 || R < 1) return;
  for (let k = 0; k < 8; k++) {
    const g = rot + (k * Math.PI) / 4, major = k % 2 === 0, L = R * 1.2 * (major ? 1 : 0.5) * (k === 2 || k === 6 ? 0.8 : 1), cx = Math.cos(g), cy = Math.sin(g);
    const n = Math.ceil(L);
    // each ray fades from white at the core through pale gold to the deep gold of its tip, translucent, a little thicker near the core
    for (let i = 1; i <= n; i++) {
      const u = i / n, al = a * (1 - u * u) ** 0.9, c = u < 0.3 ? WHITE : u < 0.6 ? C[6] : u < 0.85 ? C[5] : C[4];
      tdot(p, x + cx * i, y + cy * i, c, al);
      if (major && u < 0.6) { tdot(p, x + cx * i - cy * 0.9, y + cy * i + cx * 0.9, C[5], al * 0.6); tdot(p, x + cx * i + cy * 0.9, y + cy * i - cx * 0.9, C[5], al * 0.6); }
      if (major && i % 3 === 0) p.light(x + cx * i, y + cy * i, C[4], 0.14 * al);
    }
  }
  p.glow(x, y, R * 0.7, C[4], 0.55 * a);
  p.glow(x, y, R * 0.32, C[6], 0.7 * a);
  if (R > 3) p.circle(x, y, Math.max(0.6, R * 0.1), WHITE, a);
}

/**
 * The client's lens flare (flare1_tc: a razor-thin bright line across a wide soft halo): half-width w px, half-height h px, alpha a,
 * color c, its heart `hot`. Drawn translucent, the halo falling off in both directions, the line staying a pixel thick.
 */
export function lensFlare(p, x, y, w, h, a, c, hot) {
  if (a <= 0.02 || w < 2) return;
  // the halo: a row of soft lights along the line, brightest in the middle (light only, so it stays soft)
  const step = Math.max(2, h * 0.55);
  for (let xi = -w; xi <= w; xi += step) {
    const u = Math.abs(xi) / w;
    p.glow(x + xi, y, h * 1.15 * (1 - u * 0.35), c, 0.3 * a * (1 - u) ** 1.4);
  }
  // the line itself: a pixel thick across the whole width, translucent at the ends, white-hot in the middle
  for (let xi = -w; xi <= w; xi++) {
    const u = Math.abs(xi) / w, al = a * (1 - u) ** 0.5;
    tdot(p, x + xi, y, u < 0.35 ? hot : c, al);
    if (u < 0.5) tdot(p, x + xi, y - 1, c, al * 0.45 * (1 - u * 2));
    if (u < 0.5) tdot(p, x + xi, y + 1, c, al * 0.45 * (1 - u * 2));
  }
  p.glow(x, y, h * 1.2, hot, 0.5 * a);
}

/** A spark: a pixel with a one-pixel trail behind it along (tx, ty), fading. */
export function spark(p, x, y, tx, ty, c, tail, a) {
  tdot(p, x, y, c, a);
  if (tail) tdot(p, x - tx, y - ty, c, a * 0.6);
}

/** Linear interpolation over keyed values [[t, v], ...] (t ascending), clamped at both ends. */
export function keys(k, t) {
  if (t <= k[0][0]) return k[0][1];
  for (let i = 1; i < k.length; i++) if (t <= k[i][0]) return lerp(k[i - 1][1], k[i][1], (t - k[i - 1][0]) / (k[i][0] - k[i - 1][0]));
  return k[k.length - 1][1];
}
