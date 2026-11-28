import { TAU, WHITE, hex, mix } from "../../core/index.js";
import { tdot } from "./_lib.js";

// Shared by the rogue's control effects (a helper, not an effect): the pale steel of the client's crescents, the ring of radial
// streaks its shockwave textures draw, and a swept crescent on a tilted orbit. Sized for a body 28 px tall (feet at 0, chest at -13,
// head at -22, hand at (9, -12)).

/** The crescent's pale steel, dark to bright: the client's gradientcrescent is plain white on an additive blend. */
export const BLADE = ["#10131c", "#262c3c", "#4a5368", "#7a859e", "#a9b4cc", "#d3dbec", "#eef2fb", "#ffffff"];
/** The cheap shot's flash, dark to bright: the client's gold (#ffa200, #f8c600) cooling to white. */
export const FLASH = ["#2a1604", "#5a3008", "#a05a0c", "#e08a12", "#ffa200", "#ffd24a", "#fff0a8", "#ffffff"];

/** Seeded float in [0, 1) from two integers (stable per frame). */
export function hash(a, b = 0) {
  let h = (a * 374761393 + b * 668265263 + 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/**
 * A swept crescent on the tilted ellipse (cx, cy, R, sy): its bright leading tip at angle `g`, the body trailing back `span`
 * radians (the way it came), `W` px thick at its fattest, tapering to a hair at both ends. The outer rim is white-hot, the inner
 * side fades. `half` draws only the far half ("back": the side behind the body, sin g < 0) or the near one ("front").
 */
export function crescent(p, cx, cy, R, sy, g, span, W, C, a, half = null) {
  if (a <= 0.02 || W < 0.4) return;
  const n = Math.max(8, Math.ceil(R * span * 1.7));
  for (let i = 0; i <= n; i++) {
    const v = i / n, ang = g - v * span;
    const far = Math.sin(ang) < 0;
    if (half === "back" && !far) continue;
    if (half === "front" && far) continue;
    const bell = Math.pow(Math.sin(Math.PI * Math.pow(1 - v, 0.6)), 0.9);
    const th = Math.max(0.6, W * bell), steps = Math.max(1, Math.round(th));
    const heat = 1 - v * 0.65;
    for (let j = 0; j < steps; j++) {
      const u = steps === 1 ? 1 : j / (steps - 1), rr = R - th + th * u + 0.5;
      const x = cx + Math.cos(ang) * rr, y = cy + Math.sin(ang) * rr * sy;
      const k = u > 0.75 ? 7 : u > 0.45 ? 6 : u > 0.2 ? 5 : 4;
      const c = u > 0.75 && heat > 0.7 ? WHITE : C[Math.max(2, Math.round(k * (0.55 + 0.45 * heat)))];
      tdot(p, x, y, c, a * (0.3 + 0.7 * u) * (0.45 + 0.55 * bell));
    }
    if (i % 4 === 0) p.light(cx + Math.cos(ang) * R, cy + Math.sin(ang) * R * sy, C[4], 0.3 * a * bell * heat);
  }
}

/**
 * The client's shockwave ring: a circle of radial streaks, each its own length (the shockwave10 / shockwave8 textures). Centre
 * (x, y), mean radius r, `len` how long the streaks are, `n` of them, alpha a; `c` the streak color (a function of its length share).
 */
export function streakRing(p, x, y, r, len, n, a, c, seed = 1, sy = 1) {
  if (a <= 0.02 || r < 0.5) return;
  for (let i = 0; i < n; i++) {
    const g = (i / n) * TAU + hash(seed, i) * 0.4, L = len * (0.45 + 0.8 * hash(seed + 7, i)), r0 = Math.max(0, r - L * 0.4);
    const ca = Math.cos(g), sa = Math.sin(g), steps = Math.max(2, Math.ceil(L));
    for (let k = 0; k <= steps; k++) {
      const u = k / steps, rr = r0 + u * L;
      // brightest at the outer end of the streak, a hair at the root
      const w = 0.35 + 0.65 * u;
      tdot(p, x + ca * rr, y + sa * rr * sy, typeof c === "function" ? c(u) : c, Math.min(1, a * w));
    }
  }
}

/** A four-point star flare, arm `L`, a white heart: color ramp C (dark to bright). */
export function flare4(p, x, y, L, C, a = 1, diag = true) {
  if (a <= 0.02 || L < 0.5) return;
  const arms = (l, dx, dy, col) => {
    for (let k = 1; k <= l; k++) {
      const u = k / l;
      tdot(p, x + dx * k, y + dy * k, u < 0.4 ? C[6] : u < 0.75 ? C[5] : C[4], a * (1 - u * 0.5));
    }
  };
  const l = Math.round(L);
  arms(l, 1, 0); arms(l, -1, 0); arms(l, 0, 1); arms(l, 0, -1);
  if (diag && l >= 4) {
    const d = Math.round(l * 0.45);
    for (const [dx, dy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) arms(d, dx, dy);
  }
  p.px(x, y, WHITE);
  p.dot(x + 1, y, C[7] ?? WHITE, a);
  p.dot(x - 1, y, C[7] ?? WHITE, a);
  p.dot(x, y + 1, C[7] ?? WHITE, a);
  p.dot(x, y - 1, C[7] ?? WHITE, a);
  p.glow(x, y, 3 + L * 1.1, C[5], 0.4 * a);
}

export { mix, hex };
