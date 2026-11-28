// Shared by the Priest's heals (priest-heal.js, renew-chest.js, renew-loop.js), read from the classic client's own models
// (spells/lesserheal_base.m2, heal_low_base.m2, greaterheal_low_base.m2, flashheal_base.m2, renew_chest.m2, renew_base.m2): the client's
// golds as a ramp, the model's 3D (x forward, y left, z up, in yards) projected the way the holy hand's is, the birth times of an
// emitter whose rate changes, the light streak of a "tail" particle, a glint, a soft cone of light.
// Files starting with _ are helpers, not effects.

import { mix, WHITE } from "../../core/index.js";
import { tdot } from "./_lib.js";

/** The client's heal gold, dark to bright: orange #ff9c00 at birth, #ffc840, the cream-yellow #feff9c, then white at the heart. */
export const HEAL_GOLD = ["#2a1604", "#5e3406", "#a8620a", "#ff9c00", "#ffc840", "#feff9c", "#fffbe0", "#ffffff"];

/** The lens flare's cyan (#41d9ff) that Flash and Greater Heal tint their ring with. */
export const HEAL_CYAN = "#41d9ff";

/** The pixels a yard is drawn at, for a body `h` px tall (the game's are about 28: a yard is 12 px). */
export const pxOf = (h) => (h * 12) / 28;

/** A model point (x forward, y left, z up, in yards) on the scene: [x, y, depth], the left side (y > 0) being the far one. */
export const scr = (px, f, l, u) => [f * px, -u * px + l * px * 0.3, l];

/** The axis an emitter points along after it has turned `th` rad about x (the forward axis): straight up turned into the depth. */
export const axisOf = (th) => [0, -Math.sin(th), Math.cos(th)];

/** A particle's travel after `age` s at speed `v` with drag `d`: the distance along its direction. */
export const travel = (v, d, age) => (d > 0 ? (v * (1 - Math.exp(-d * age))) / d : v * age);

/** A piecewise-linear value over time: keys [[t, v], ...], held outside them. */
export function keyed(keys, t) {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    if (t <= keys[i][0]) {
      const [t0, a] = keys[i - 1], [t1, b] = keys[i];
      return a + ((b - a) * (t - t0)) / (t1 - t0);
    }
  }
  return keys[keys.length - 1][1];
}

/** The birth times (s) of an emitter whose rate (per second) follows keys [[t, rate], ...] over [t0, t1], scaled by k: the rate's integral reaching each whole number. */
export function births(keys, t0, t1, k = 1) {
  const out = [], dt = 0.004;
  let acc = 0;
  for (let t = t0; t < t1; t += dt) {
    acc += keyed(keys, t) * k * dt;
    while (acc >= 1) {
      out.push(t);
      acc -= 1;
    }
  }
  return out;
}

/**
 * A light streak (the client's "tail" particles: sparks drawn as a streak behind their head): `pts` the head first and then back
 * along its path, colours white at the head, cream, gold, orange at the tail, alpha a, fading to the tail.
 */
export function streak(p, pts, C, a) {
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const q = i / Math.max(1, n - 1), [x, y] = pts[i];
    const c = i === 0 ? WHITE : q < 0.3 ? C[6] : q < 0.6 ? C[5] : q < 0.85 ? C[4] : C[3];
    tdot(p, x, y, c, a * (1 - q * q * 0.9));
  }
  p.light(pts[0][0], pts[0][1], C[4], 0.22 * a);
}

/**
 * A glint: the client's little star (star5a, yellow_star_dim, star8b), drawn as a cross of arm `s` px with a white heart, a short
 * diagonal when it is big, and a pool of light. `eight` adds the diagonals always (star8b's eight rays). The pixels are solid while the glint
 * is bright and fall away by steps as it fades (a dithered cross is speckle).
 */
export function glint(p, x, y, s, C, a, eight = false) {
  if (a <= 0.08 || s <= 0.3) return;
  const l = Math.max(1, Math.round(s)), full = a > 0.6;
  // the heart: white while bright, cream as it fades
  p.dot(x, y, a > 0.3 ? WHITE : C[6], a > 0.3 ? 1 : a * 2.5);
  const arm = (k) => (k === 1 ? C[6] : k === l ? C[4] : C[5]);
  const reach = full ? l : a > 0.3 ? Math.min(l, 2) : 1;
  for (let k = 1; k <= reach; k++) {
    const al = full ? 1 : 0.75;
    tdot(p, x - k, y, arm(k), al);
    tdot(p, x + k, y, arm(k), al);
    tdot(p, x, y - k, arm(k), al);
    tdot(p, x, y + k, arm(k), al);
  }
  if ((eight || s >= 2.6) && full) {
    const d = Math.max(1, Math.round(s * 0.55));
    for (let k = 1; k <= d; k++) for (const [sx, sy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) tdot(p, x + sx * k, y + sy * k, k === d ? C[3] : C[5], 0.8);
  }
  p.light(x, y, C[4], 0.2 * a);
  if (s >= 1.8) p.glow(x, y, 2 + s * 1.2, C[4], 0.1 * a);
}

/**
 * A soft cone of light from (x0, y0) along (ux, uy) (unit), `L` px long and as wide as `w` of its length at the tip, bright at the apex and
 * fading out (the client's grad6 rays: a gradient with a wavy end), truly translucent, a thin hot line down its middle.
 */
export function cone(p, x0, y0, ux, uy, L, w, C, a) {
  if (L < 1 || a <= 0.02) return;
  const nx = -uy, ny = ux, x1 = x0 + ux * L, y1 = y0 + uy * L, pad = L * w * 0.5 + 1;
  p.each(Math.min(x0, x1) - pad, Math.min(y0, y1) - pad, Math.max(x0, x1) + pad, Math.max(y0, y1) + pad, (lx, ly, sx, sy) => {
    const rx = lx - x0, ry = ly - y0, along = (rx * ux + ry * uy) / L;
    if (along < 0 || along > 1) return;
    const across = Math.abs(rx * nx + ry * ny), half = Math.max(0.8, L * w * 0.5 * along);
    if (across > half) return;
    const fall = (1 - along) ** 1.05, edge = 1 - (across / half) ** 2;
    const f = a * fall * (0.35 + 0.65 * edge);
    if (f < 0.04) return;
    p.blendPx(sx, sy, along < 0.3 ? mix(C[6], WHITE, 0.3) : along < 0.65 ? C[4] : C[3], Math.min(0.9, f * 1.05));
  });
  // the hot line
  const n = Math.max(2, Math.round(L * 0.7));
  for (let i = 0; i <= n; i++) {
    const q = i / n, f = (1 - q) ** 1.3;
    if (f < 0.1) continue;
    tdot(p, x0 + ux * L * q * 0.85, y0 + uy * L * q * 0.85, q < 0.25 ? WHITE : q < 0.55 ? C[6] : C[5], a * f);
  }
}

