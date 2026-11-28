import { fit, burst, smooth, seg, ease, sparkle, TAU, WHITE } from "../../core/index.js";
import { SCHOOL, floorRing, tdot } from "./_lib.js";

const FORM = 0.16, HOLD = 1.38, D = 1.75;

export const meta = {
  name: "Ward bubble",
  desc: "An absorb ward round a body, in its school's light: a flash, a bright rim snapping out into a translucent bubble with slow meridians, a glint running round it while it holds, then it thins and fades. Origin at the feet.",
  tags: ["classic", "shield", "ward", "absorb", "bubble", "barrier", "buff", "character", "one-shot"],
  size: [64, 72],
  origin: [32, 58],
  duration: D,
  loop: false,
  fps: 30,
  bg: "ground",
  actor: 2,
  options: { palette: SCHOOL.holy, h: 28, seed: 7 },
};

const TILT = 0.3, N = 3;

// the bubble's strength: it forms, holds, then thins out
const alive = (t) => smooth(0, 0.07, t) * (1 - smooth(HOLD, D - 0.08, t));

// the bubble's size at t: it snaps out a touch too big, then settles
const grow = (t) => 0.45 + 0.55 * ease.outBack(Math.min(1, t / FORM), 2.4);

// a point of the ellipsoid (lat, lon) seen from a little above: screen x, y and depth z (> 0 faces us)
function onBubble(rx, ry, cy, k, lat, lon) {
  const X = rx * k * Math.cos(lat) * Math.sin(lon), Y = ry * k * Math.sin(lat), Z = Math.cos(lat) * Math.cos(lon);
  return [X, cy - (Y * Math.cos(TILT) - Z * ry * k * Math.sin(TILT)), Y * Math.sin(TILT) + Z * Math.cos(TILT)];
}

function geom(o, t) {
  const h = o.h, rx = h * 0.58, ry = h * 0.64, cy = -h * 0.5 - 1, k = grow(t);
  return { h, rx, ry, cy, k, A: alive(t) };
}

// the thin wash of light: faint across the face, brightening towards the rim, strongest where the light hits
function film(p, t, C, g, back) {
  const { rx, ry, cy, k, A } = g;
  if (A <= 0.01) return;
  const sw = ((t * 1.1) % 1) * 3 - 1.5;
  p.each(-rx * k - 1, cy - ry * k - 1, rx * k + 1, cy + ry * k + 1, (x, y, sx, sy) => {
    const d = Math.hypot(x / (rx * k), (y - cy) / (ry * k));
    if (d >= 1) return;
    const q = (x / rx - (y - cy) / ry) / 1.414, hot = Math.max(0, 1 - Math.abs(q - sw) / 0.3), lit = Math.max(0, -(x / rx) * 0.6 - ((y - cy) / ry) * 0.8);
    const a = ((back ? 0.025 : 0.008) + 0.26 * Math.pow(d, 5) + 0.05 * lit * d * d + 0.16 * hot * (back ? 0.3 : 1)) * A;
    p.blendPx(sx, sy, hot > 0.6 && !back ? C[6] : C[5], a);
  });
}

function lattice(p, t, C, g, back) {
  const { rx, ry, cy, k, A } = g;
  if (A <= 0.05 || t < FORM * 0.5) return;
  const phi = t * 0.9, seen = new Map();
  const dot = (x, y, z) => {
    if (z < 0 !== back) return;
    const key = Math.floor(x) * 1000 + Math.floor(y), f = Math.abs(z), v = seen.get(key);
    if (!v || f < v[2]) seen.set(key, [x, y, f]);
  };
  const step = 0.7 / Math.max(rx, ry);
  for (let m = 0; m < 2 * N; m++) {
    const lon = phi + (m * Math.PI) / N;
    for (let lat = -Math.PI / 2; lat <= Math.PI / 2; lat += step) dot(...onBubble(rx, ry, cy, k, lat, lon));
  }
  for (let lon = 0; lon < TAU; lon += step) dot(...onBubble(rx, ry, cy, k, 0, lon));
  const form = smooth(FORM * 0.5, FORM * 1.6, t);
  for (const [x, y, f] of seen.values()) {
    if (back) tdot(p, x, y, C[4], 0.22 * A * form);
    else tdot(p, x, y, f < 0.5 ? C[6] : C[5], (f < 0.5 ? 0.5 : 0.28) * A * form);
  }
}

export function drawBack(p, t, o) {
  const C = fit(o.palette, 8), g = geom(o, t), { rx, ry, cy, A } = g;
  if (t >= D) return;
  p.glow(0, cy, rx * 1.5, C[4], 0.13 * A);
  film(p, t, C, g, true);
  lattice(p, t, C, g, true);
  // the seal where it meets the floor, far half
  floorRing(p, 0, 0, rx * 0.8 * g.k, 0.3, C[5], 0.7 * A, true);
  void ry;
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8), g = geom(o, t), { h, rx, ry, cy, k, A } = g;
  // the flash it springs from: a white heart on the chest and a star
  if (t < 0.22) {
    const u = t / 0.22;
    p.glow(0, cy, 22, C[5], 0.9 * Math.exp(-u * 3.2));
    p.glow(0, cy, 11, WHITE, 0.8 * Math.exp(-u * 7));
    if (u < 0.5) sparkle(p, 0, cy, 8 * (1 - u * 2) + 1, C[6], C[5], 0.6);
  }
  film(p, t, C, g, false);
  lattice(p, t, C, g, false);
  // the rim: bright where the light sits (top left), white-hot as it forms; the sweep crosses it
  if (A > 0.02) {
    const n = Math.ceil(Math.max(rx, ry) * k * TAU * 1.3), sw = (t * 1.1) % 1, form = 1 - smooth(FORM * 0.4, FORM * 1.6, t);
    for (let j = 0; j < n; j++) {
      const a = (j / n) * TAU, x = Math.cos(a) * rx * k, y = cy + Math.sin(a) * ry * k, lit = Math.cos(a + 2.36);
      const hot = Math.abs(((a / TAU - sw + 1.5) % 1) - 0.5) < 0.03;
      const c = form > 0.3 || hot || lit > 0.8 ? WHITE : lit > -0.1 ? C[6] : C[5];
      tdot(p, x, y, c, (lit > 0 || hot || form > 0.3 ? 1 : 0.8) * A);
      tdot(p, Math.cos(a) * (rx * k - 1), cy + Math.sin(a) * (ry * k - 1), C[4], (0.2 + 0.2 * lit + 0.3 * form) * A);
    }
    p.glowRing(0, cy, (rx + ry) * 0.5 * k, 5, C[4], 0.3 * A);
  }
  if (t >= FORM && A > 0.03) {
    // a glint runs round the rim, then a second one, smaller, opposite
    for (const [off, L, kk] of [[0, 1, 0.5], [Math.PI, 0, 0.3]]) {
      const a = (t * 1.1) * TAU + off - 1.2;
      sparkle(p, Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k, L + Math.round(Math.sin(t * 20) * 0.5 + 0.5) + 1, WHITE, C[6], kk * A);
    }
    // the bubble's shine: a bright curl up on the left, a faint one low on the right
    for (let a = 3.55; a < 4.15; a += 0.05) tdot(p, Math.cos(a) * rx * k * 0.76, cy + Math.sin(a) * ry * k * 0.76, a > 3.7 && a < 4.0 ? WHITE : C[6], 0.85 * A);
    for (let a = 0.5; a < 0.85; a += 0.06) tdot(p, Math.cos(a) * rx * k * 0.8, cy + Math.sin(a) * ry * k * 0.8, C[5], 0.5 * A);
  }
  // the pop: a ring of light running out over the floor, and a few motes thrown off the rim
  const ru = seg(t, 0.02, 0.4);
  if (ru > 0 && ru < 1) floorRing(p, 0, 0, 5 + ease.outCubic(ru) * 15, 0.3, ru < 0.3 ? WHITE : C[6], 1 - ru, false);
  if (t >= FORM * 0.6) {
    const u = t - FORM * 0.6;
    burst(9, o.seed, (R) => {
      const life = R.range(0.25, 0.5);
      if (u > life) return;
      const a = R.range(0, TAU), q = u / life, d = 1 + q * R.range(0.1, 0.25);
      const x = Math.cos(a) * rx * d, y = cy + Math.sin(a) * ry * d;
      tdot(p, x, y, q < 0.3 ? WHITE : C[6], (1 - q) * (1 - q));
      p.light(x, y, C[5], 0.3 * (1 - q));
    });
  }
  // the near half of the floor seal
  floorRing(p, 0, 0, rx * 0.8 * k, 0.3, (a) => (Math.sin(a) > 0.6 ? WHITE : C[6]), 0.6 * A, false);
  // motes rising inside, slowly, while it holds
  const hold = smooth(FORM, FORM + 0.15, t) * (1 - smooth(HOLD - 0.1, HOLD + 0.15, t));
  if (hold > 0.02)
    for (let i = 0; i < 4; i++) {
      const q = (((t - FORM) * 0.7 + i / 4) % 1 + 1) % 1, x = Math.sin(i * 2.3 + 0.5) * rx * 0.5 + Math.sin(q * 6 + i) * 1.5, y = -2 - q * (h - 4);
      const a = Math.sin(q * Math.PI) * hold;
      tdot(p, x, y, C[6], a * 0.85);
      p.light(x, y, C[5], 0.3 * a);
    }
}
