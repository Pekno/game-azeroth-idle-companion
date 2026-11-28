// Helpers shared by the area, nova and channel effects (rain, ground-burst, nova, drain, missiles, channel-beam):
// light on the floor, flame tongues, a wavering path between two bodies, a stretched streak, a dotted ellipse.
// Files starting with _ are helpers, not effects.

import { clamp, TAU, WHITE, hex, mix } from "../../core/index.js";
import { tdot } from "./_lib.js";

/** A pool of light on the floor: an ellipse of glow (rx, ry), k at its middle falling to 0 at its rim. */
export function floorGlow(p, x, y, rx, ry, c, k) {
  if (k <= 0.004 || rx < 1 || ry < 0.5) return;
  p.shade(x - rx, y - ry, x + rx, y + ry, (px, py, out) => {
    const dx = (px - x) / rx, dy = (py - y) / ry, d = dx * dx + dy * dy;
    if (d >= 1) return;
    const f = 1 - Math.sqrt(d);
    out.l = c;
    out.k = f * f * k;
  });
}

/** A dotted ellipse on the floor of radii (rx, ry), only its far half (back) or near half, 1 px, alpha a. */
export function dotEllipse(p, x, y, rx, ry, c, a, back) {
  if (rx <= 0.5 || a <= 0.01) return;
  const n = Math.max(16, Math.ceil(rx * TAU * 1.3));
  for (let i = 0; i < n; i++) {
    const g = (i / n) * TAU, far = Math.sin(g) < 0;
    if (far !== back) continue;
    tdot(p, x + Math.cos(g) * rx, y + Math.sin(g) * ry, typeof c === "function" ? c(g) : c, a);
  }
}

/** A band on the floor: dotted ellipses from radius r down to r - th, colored by cols (outer edge first). */
export function floorBand(p, r, sy, th, cols, a, back, cy = 0) {
  if (r <= 0.5 || a <= 0.01) return;
  const steps = Math.max(1, Math.round(th));
  for (let s = 0; s < steps; s++) {
    const u = steps === 1 ? 0 : s / (steps - 1), c = cols[Math.min(cols.length - 1, Math.floor(u * cols.length))];
    dotEllipse(p, 0, cy, Math.max(0.5, r - s), Math.max(0.3, (r - s) * sy), c, a * (1 - u * 0.35), back);
  }
}

/**
 * A flame tongue standing on (x, base), height h, half-width w, leaning `lean` px at the tip, swaying with
 * `ph`: three layers of the ramp C (dark to bright), the core white at its heart. k is its alpha.
 */
export function tongue(p, x, base, h, w, lean, ph, C, k = 1) {
  if (h < 1.2 || k <= 0.02) return;
  for (let j = 0; j < h; j++) {
    const u = j / h, half = Math.max(0.35, w * Math.pow(1 - u, 0.8)), cx = x + lean * u * u + Math.sin(ph + u * 3.4) * 0.9 * u;
    const y = base - j;
    for (let d = -Math.ceil(half); d <= Math.ceil(half); d++) {
      const e = Math.abs(d) / Math.max(0.5, half);
      if (e > 1.02) continue;
      const hot = (1 - e) * 0.75 + (1 - u) * 0.45;
      const c = hot > 1.05 ? C[7] : hot > 0.8 ? C[6] : hot > 0.55 ? C[5] : hot > 0.32 ? C[4] : C[3];
      tdot(p, cx + d, y, c, k * (u > 0.8 ? 1.1 - u : 1));
    }
  }
  p.glow(x, base - h * 0.45, h * 0.9 + 4, C[4], 0.22 * k);
}

/**
 * A straight run from the origin to (dx, dy) with a sideways wave: at(s, off, wave) gives the point at share
 * s (0 origin, 1 target), `off` px to the side of the line plus `wave` times the current swing.
 */
export function run(o) {
  let dx = o.dx ?? 46, dy = o.dy ?? 0;
  const len = Math.hypot(dx, dy);
  if (len < 1) dx = 1;
  const L = Math.max(1, len), ux = dx / L, uy = dy / L, nx = -uy, ny = ux;
  return {
    L, ux, uy, nx, ny, dx, dy,
    at(s, off = 0) {
      return [dx * s + nx * off, dy * s + ny * off];
    },
  };
}

/** A streak: a tail fading from color c2 to c1 into a hot head c0 at (x, y), heading (ux, uy), `len` long. */
export function streak(p, x, y, ux, uy, len, c0, c1, c2, a = 1) {
  const n = Math.max(2, Math.round(len));
  for (let i = n; i >= 0; i--) {
    const u = i / n, px = x - ux * i, py = y - uy * i, c = u < 0.2 ? c0 : u < 0.55 ? c1 : c2;
    tdot(p, px, py, c, a * (1 - u * u));
  }
}

/** A dust color for a school: a warm grey lifted toward the palette's pale step. */
export const dustOf = (C) => mix(hex("#8b8274"), C[6], 0.22);

export { clamp, WHITE };

/** A soft translucent ellipse of mist (rx, ry), alpha a at its middle falling smoothly to 0 at its rim. */
export function hazeEllipse(p, x, y, rx, ry, c, a) {
  if (a <= 0.01 || rx < 1 || ry < 0.5) return;
  for (let py = Math.floor(y - ry); py <= Math.ceil(y + ry); py++)
    for (let px = Math.floor(x - rx); px <= Math.ceil(x + rx); px++) {
      const dx = (px + 0.5 - x) / rx, dy = (py + 0.5 - y) / ry, d = Math.sqrt(dx * dx + dy * dy);
      if (d >= 1) continue;
      p.blend(px, py, c, a * (1 - d) * (1 - d) * 1.6);
    }
}
