import { fit, burst, stream, fly, smooth, seg, ease, noise2, hash, TAU, WHITE, mix, hex, clamp } from "../../core/index.js";
import { smokePuff } from "../fire/_lib.js";
import { tdot } from "./_lib.js";
import { floorGlow, dotEllipse } from "./_areas.js";

// Flamestrike, read from the classic client's own impact model (spells/flamestrike_impact_base.m2, a mesh with no particles):
// a disc of cracked lava on the ground (lavaground, its rim torn in dark spikes) lights up in half a second and keeps pulsing
// while the ground burns; three open cylinders of streaked flame (ribbonblur1d), each on a bone that spins round the vertical
// and stretches it up to ~15 yd tall, erupt from it between 0.2 s and 1.3 s, peach → white at 0.55 s → deep red at 1.1 s;
// a vortex of gold flame streaks (ribbonblur1bea_gold) grows and rises, a turn a second; a red glow flares at 0.6 s.
// Here the pillar is shorter than the client's (a fight scene is 216 px tall) and spins faster so it reads; the burn that
// lasts 8 s in the client gutters out within the effect (the burning bodies have their own damage-over-time mark).

const D = 2.3;
/** Pillar turns a second (the client's bones turn once in 1 to 2.3 s), the vortex's. */
const SPIN = 1.1, VSPIN = 1.6;

export const meta = {
  name: "Flamestrike (pillar from the ground)",
  desc: "Cracked lava lights up under a pack, a spinning pillar of streaked flame erupts from it in a rising gold vortex, white-hot cooling to red, and the ground smoulders out.",
  tags: ["classic", "area", "flamestrike", "pillar", "column", "eruption", "ground", "fire", "school", "one-shot"],
  size: [176, 156],
  origin: [88, 138],
  duration: D,
  loop: false,
  fps: 30,
  bg: "ground",
  // w: the area's width in px (the pack's); h: the pillar's height
  options: { palette: null, w: 56, h: 92, seed: 7 },
};

/** The client's Flamestrike colours, dark to bright: soot red, blood red, red, orange, gold, pale gold, white. */
export const FLAME = ["#1c0606", "#4a0b08", "#8e1208", "#d02a0a", "#f2621a", "#ffa632", "#ffe48a", "#fffbe6"];
meta.options.palette = FLAME;

const CLIENT_GOLD = [hex("#b8661a"), hex("#e8a028"), hex("#ffd25a"), hex("#fff2b0")];
const ASH = hex("#160806"), SOOT = hex("#2a1714");

/** The ramp's colour at heat h (0 dark .. 1 white). */
const heatC = (C, h) => C[clamp(Math.floor(h * 8), 0, 7)];

/** The disc's radius on the floor (px) and its squash. */
const SY = 0.3;
const discR = (o) => o.w * 0.62 + 10;

/** Cracks: a cell pattern's edges (distance to the nearest cell centre against the second nearest), on the unsquashed floor. */
function crack(x, y, seed) {
  const S = 7, cx = Math.floor(x / S), cy = Math.floor(y / S);
  let f1 = 1e9, f2 = 1e9;
  for (let j = -1; j <= 1; j++)
    for (let i = -1; i <= 1; i++) {
      const h = hash(cx + i, cy + j, seed);
      const px = (cx + i + 0.15 + 0.7 * ((h & 1023) / 1023)) * S, py = (cy + j + 0.15 + 0.7 * (((h >>> 10) & 1023) / 1023)) * S;
      const d = Math.hypot(x - px, y - py);
      if (d < f1) [f1, f2] = [d, f1];
      else if (d < f2) f2 = d;
    }
  return f2 - f1;
}

// ---- the lava disc on the ground: comes up by 0.5 s, pulses, smoulders out
function lava(p, t, o, C) {
  const R = discR(o), grow = ease.outCubic(seg(t, 0, 0.45)), k = smooth(0, 0.35, t) * (1 - smooth(1.5, 2.2, t));
  if (k <= 0.01) return;
  const pulse = 0.78 + 0.22 * Math.sin((t - 0.5) * TAU * 0.8), r = R * (0.55 + 0.45 * grow);
  // the heat: white-hot under the pillar, cooling to red as the burn goes on
  const hot = 0.55 + 0.3 * smooth(0.2, 0.55, t) - 0.35 * smooth(0.9, 1.8, t);
  p.shade(-r - 6, -r * SY - 3, r + 6, r * SY + 3, (x, y, out) => {
    const fy = y / SY, d = Math.hypot(x, fy) / r, g = Math.atan2(fy, x);
    // the rim torn in spikes, as the client's texture
    const rim = 1 + 0.12 * noise2(g * 5, 0.5, o.seed) + 0.08 * Math.sin(g * 19 + o.seed);
    if (d > rim) return;
    const edge = clamp((rim - d) / 0.3);
    // cracks on a floor squashed less than the disc, so the cells read at 1x
    const c0 = crack(x + 40, y / 0.55 + 40, o.seed + 1);
    const glow = hot * pulse * (1 - d * 0.5);
    if (c0 < 1.3 && d < rim - 0.1) {
      const h = glow + 0.25 + 0.1 * noise2(x * 0.2, fy * 0.2 + t * 3, o.seed + 2);
      tdot(p, x, y, heatC(C, h), Math.min(1, k * 1.4) * edge);
      out.l = C[4];
      out.k = 0.2 * k * pulse * (1 - d * 0.6);
    } else {
      // the molten crust between the cracks: dark red, hotter towards the middle, soot at the torn rim
      const c = d > rim - 0.22 ? ASH : mix(SOOT, heatC(C, glow * 0.6 + 0.1), 0.45 + 0.4 * (1 - d));
      tdot(p, x, y, c, 0.8 * k * edge);
    }
  });
  floorGlow(p, 0, 0, r * 1.05, r * SY * 1.2, C[3], 0.55 * k * pulse);
}

/**
 * One cylinder of flame streaks: n strands round the axis at radius r, h tall, turning; the far half (back) or the near half.
 * heat: how hot it burns now (1 white .. 0 red), a its alpha.
 */
function cylinder(p, t, o, C, n, r, h, heat, a, back, seed, spin) {
  if (a <= 0.02 || h < 2) return;
  for (let i = 0; i < n; i++) {
    const g = (i / n) * TAU + t * spin * TAU + Math.sin(i * 7.7) * 0.25, s = Math.sin(g);
    if ((s < 0) !== back) continue;
    const x = Math.cos(g) * r, yb = s * r * SY, near = 0.5 + 0.5 * s;
    // the strand's own height and brightness; edges of the cylinder (seen edge-on) read brighter
    const hi = h * (0.72 + 0.28 * ((hash(i, seed) & 255) / 255)), edgeOn = 1 - Math.abs(s) * 0.55, wide = near > 0.6 && r > 6 ? 2 : 1;
    for (let j = 0; j < hi; j++) {
      const u = j / hi;
      // the streaks scroll up, as the client's ribbon texture does
      const nz = noise2(i * 3.1 + seed, (j + t * 150) * 0.09, seed);
      if (nz < -0.35 + u * 0.5) continue;
      const fade = Math.pow(1 - u, 0.7) * (u < 0.06 ? 0.6 + u * 6 : 1);
      const hh = heat * (1 - u * 0.6) + 0.18 * nz + 0.12 * edgeOn - 0.1;
      const c = heatC(C, hh), al = a * fade * (back ? 0.55 : 0.95) * (0.55 + 0.45 * edgeOn);
      const wob = Math.sin(j * 0.21 - t * 9 + i) * 0.6 * u;
      for (let k = 0; k < wide; k++) tdot(p, x + wob + k * (x < 0 ? 1 : -1), yb - j, c, al);
    }
  }
}

// ---- the pillar: three cylinders that erupt, widen and cool
function pillar(p, t, o, C, back) {
  const R = o.w * 0.4 + 4, H = o.h;
  const env = smooth(0.1, 0.22, t) * (1 - smooth(0.95, 1.4, t));
  if (env <= 0.01) return;
  // up fast, then wider as it cools (the client's bones stretch tall first, then wide)
  const up = ease.outQuart(seg(t, 0.12, 0.5)), wide = 0.3 + 0.7 * ease.outCubic(seg(t, 0.15, 1.0));
  const heat = 0.62 + 0.4 * smooth(0.15, 0.5, t) - 0.62 * smooth(0.6, 1.25, t);
  // the outer, the inner (taller, peaks later), the skirt at the foot
  cylinder(p, t, o, C, 26, R * wide, H * up, heat, env, back, o.seed, SPIN);
  cylinder(p, t, o, C, 14, R * 0.45 * (0.5 + 0.5 * wide), H * 1.1 * ease.outQuart(seg(t, 0.15, 0.55)), heat + 0.1, env, back, o.seed + 5, -SPIN * 1.4);
  cylinder(p, t, o, C, 22, R * 1.2 * wide, H * 0.28 * up, heat - 0.05, env * 0.9, back, o.seed + 9, SPIN * 0.8);
  if (back) return;
  // its light: a column of glow, a white heart at the foot while it's hottest
  const lk = env * (0.4 + 0.4 * heat);
  p.glowLine(0, -2, 0, -H * up * 0.75, R * 1.1, C[4], 0.32 * lk);
  p.glow(0, -6, R * 1.6, C[5], 0.5 * lk);
  if (heat > 0.8) p.glow(0, -4, R * 0.8, WHITE, 0.35 * (heat - 0.8) * 5 * env);
}

// ---- the gold vortex: flame streaks spiralling round the pillar, growing and rising, a turn every ~0.6 s
function vortex(p, t, o, C, back) {
  const env = smooth(0.15, 0.35, t) * (1 - smooth(0.9, 1.45, t));
  if (env <= 0.01) return;
  const R = o.w * 0.48 + 6, grow = 0.25 + 0.75 * ease.outCubic(seg(t, 0.1, 1.0)), rise = 10 * ease.inOutQuad(seg(t, 0.2, 1.4));
  // the client's gold ribbon: pale gold at the head, amber along the body
  // (another school spirals in its own ramp)
  const GOLD = String(o.palette) === String(FLAME) ? CLIENT_GOLD : [C[4], C[5], C[6], C[7]];
  const n = 5;
  for (let i = 0; i < n; i++) {
    const g0 = (i / n) * TAU + t * VSPIN * TAU, len = 0.4 + 0.2 * ((hash(i, o.seed + 3) & 255) / 255), lift = (i % 3) * 0.22;
    const steps = 60;
    for (let k = 0; k < steps; k++) {
      const s = lift + (k / steps) * len;
      const g = g0 - s * 3.2, sn = Math.sin(g);
      if ((sn < 0) !== back) continue;
      const rr = R * grow * (0.6 + 0.55 * s), x = Math.cos(g) * rr, y = sn * rr * SY - s * o.h * 0.8 * grow - rise;
      // a streak: thick and bright at its head (k high), thin and amber at its tail
      const q = k / steps, a = env * Math.min(1, q * 2.5) * (q > 0.92 ? (1 - q) * 12 : 1) * (back ? 0.35 : 0.9);
      const c = GOLD[clamp(Math.floor(q * 4), 0, 3)];
      tdot(p, x, y, c, a);
      if (q > 0.45) tdot(p, x, y + 1, GOLD[Math.max(0, Math.floor(q * 4) - 1)], a * 0.8);
      if (!back && q > 0.75) p.light(x, y, GOLD[2], 0.12 * a);
    }
  }
}

// ---- the red flare (the client's red glow planes), embers flung up, smoke off the top
function flare(p, t, o, C) {
  const k = Math.sin(Math.PI * seg(t, 0.25, 1.4)) ** 2;
  if (k > 0.01) {
    p.glow(0, -o.h * 0.4, o.h * 0.55, C[3], 0.45 * k);
    floorGlow(p, 0, 0, discR(o) * 1.25, discR(o) * SY * 1.5, C[3], 0.35 * k);
  }
  // the burst at the foot as it erupts
  const u = t - 0.12;
  if (u > 0 && u < 0.1) {
    const q = u / 0.1;
    p.glow(0, -4, 30 * (1 - q) + 8, C[6], 0.9 * (1 - q));
    dotEllipse(p, 0, 0, 6 + q * discR(o) * 0.9, (6 + q * discR(o) * 0.9) * SY, WHITE, 0.9 * (1 - q), false);
  }
}

function embers(p, t, o, C) {
  // flung up and out of the pillar as it erupts
  burst(22, o.seed + 11, (R) => {
    const t0 = R.range(0.14, 0.5), life = R.range(0.5, 0.95), u = t - t0;
    if (u < 0 || u > life) return;
    const q = u / life, a = R.range(-Math.PI * 0.85, -Math.PI * 0.15), sp = R.range(60, 150);
    const [x, y] = fly(R.range(-o.w * 0.3, o.w * 0.3), -R.range(4, o.h * 0.5), Math.cos(a) * sp * 0.6, Math.sin(a) * sp, u, 240, 2.4);
    if (y > 0) return;
    tdot(p, x, y, q < 0.3 ? C[7] : q < 0.65 ? C[5] : C[3], 1 - q * q);
    if (q < 0.4) tdot(p, x, y + 1, C[4], 0.6 * (1 - q));
    p.light(x, y, C[4], 0.3 * (1 - q));
  });
  // and rising off the burning ground
  stream(t, 0.4, 1.45, 26, o.seed + 6, (g) => g.range(0.45, 0.75), (age, life, R) => {
    const q = age / life, r = discR(o) * Math.sqrt(R.next()) * 0.9, g = R.range(0, TAU);
    const x = Math.cos(g) * r + Math.sin(q * 6 + g) * 1.5, y = Math.sin(g) * r * SY - q * R.range(14, 30);
    tdot(p, x, y, q < 0.3 ? C[6] : q < 0.65 ? C[5] : C[3], 1 - q * q);
    p.light(x, y, C[4], 0.2 * (1 - q));
  });
}

function smoke(p, t, o, C) {
  // thin, low smoke off the cooling pillar and the scorched ground
  stream(t, 0.9, 1.5, 14, o.seed + 4, (g) => g.range(0.5, 0.75), (age, life, R) => {
    const q = age / life, x = R.range(-o.w * 0.45, o.w * 0.45) + Math.sin(q * 3 + R.range(0, TAU)) * 3, y = -R.range(2, o.h * 0.35) - q * R.range(16, 28);
    smokePuff(p, x, y, 1 - q, R.range(2.2, 3.4), mix(SOOT, C[2], 0.3), false, 0.55);
  });
}

export function drawBack(p, t, o) {
  const C = fit(o.palette, 8);
  lava(p, t, o, C);
  pillar(p, t, o, C, true);
  vortex(p, t, o, C, true);
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8);
  smoke(p, t, o, C);
  pillar(p, t, o, C, false);
  vortex(p, t, o, C, false);
  flare(p, t, o, C);
  embers(p, t, o, C);
}
