import { fit, burst, fly, sparkle, mix, hex, TAU, WHITE } from "../../core/index.js";
import { tdot } from "./_lib.js";

// A fireball bursting on a body, read from the classic client's own impact (spells/moltenblast_impact_chest.m2, about 1.6 s, on the
// chest): spikes of flame (white-yellow to red, teardrop streaks) shot out all round in the first third of a second, a ring of orange
// light spreading to a body's size, a fountain of white-hot embers thrown up and out and falling slowly, a few big flame clouds
// (orange to brown-red) swelling and a puff of fire-coloured smoke rising, then a dark smoke that lingers for a second.
// Pyroblast's and the Imp's Firebolt burst the same way.

const D = 1.6;

export const meta = {
  name: "Fireball hit",
  desc: "A fireball bursting on a body: flame spikes shot out, an orange ring spreading, white-hot embers fountaining, flame clouds swelling and a dark smoke rising and lingering.",
  tags: ["classic", "fire", "fireball", "pyroblast", "firebolt", "impact", "hit", "one-shot"],
  size: [76, 68],
  origin: [38, 40],
  duration: D,
  loop: false,
  fps: 30,
  bg: "dark",
  options: { palette: ["#1f0b10", "#4a1118", "#8c1d1c", "#cc3a1a", "#f2701f", "#ffae35", "#ffe27a", "#fff8d6"], size: 1, seed: 4 },
};

/** The flame spikes' colours over their life, from the client: white-yellow, then orange-yellow, then red-orange. */
const SPIKE = ["#ffffff", "#ffdf7c", "#ff3c00"].map(hex);
/** The flame clouds: orange-yellow, deeper orange, brown-red. */
const CLOUD = ["#ffc923", "#dd4e00", "#bf3600"].map(hex);
/** The fire-coloured smoke: red, orange, yellow as it thins. */
const GLOWSMOKE = ["#ff2a00", "#ff7e00", "#ffe036"].map(hex);
const lerp3 = (r, q) => (q < 0.5 ? mix(r[0], r[1], q * 2) : mix(r[1], r[2], (q - 0.5) * 2));

export function draw(p, t, o) {
  const C = fit(o.palette, 8), S = o.seed, s = o.size;

  // the flash: a hot pool at the instant of the blow, a small star
  p.glow(0, 0, 18 * s, C[4], 0.7 * Math.exp(-t * 6));
  p.glow(0, 0, 8 * s, C[6], 0.7 * Math.exp(-t * 10));
  if (t < 0.18) sparkle(p, 0, 0, (8 * (1 - t / 0.18) + 2) * s, C[7], C[5], 0.6);

  // the ring: orange light spreading round the heart, five waves in the first 0.3 s, each 0.5 s, thinning as they widen
  burst(5, S, (R, i) => {
    const t0 = i * 0.07 + R.range(0, 0.03), life = 0.5;
    if (t < t0 || t > t0 + life) return;
    const q = (t - t0) / life, r = (3 + 8.5 * Math.sqrt(q)) * s, a = Math.sin(Math.min(1, q * 1.25) * Math.PI) * 0.7;
    const n = Math.ceil(r * TAU * 1.2);
    for (let k = 0; k < n; k++) {
      const g = (k / n) * TAU + i;
      tdot(p, Math.cos(g) * r, Math.sin(g) * r * 0.92, q < 0.35 ? C[5] : q < 0.7 ? C[4] : C[2], a);
    }
    p.glowRing(0, 0, r, 2.2, C[3], 0.28 * (1 - q));
  });

  // the spikes: teardrops of flame shot out all round, quick, white-yellow at the root and red at the tip
  burst(14, S + 1, (R, i) => {
    const t0 = 0.05 + R.range(0, 0.3), life = 0.3 + R.range(-0.04, 0.05);
    if (t < t0 || t > t0 + life) return;
    const q = (t - t0) / life, a = R.range(0, TAU), d1 = (4 + R.range(15, 25) * Math.sqrt(q)) * s, d0 = Math.max(1.5, d1 - (7 + 11 * (1 - q)) * s);
    const cx = Math.cos(a), cy = Math.sin(a), al = 1 - q * q;
    const c = lerp3(SPIKE, q);
    p.line(cx * d0, cy * d0, cx * d1, cy * d1, c, al);
    // a thicker root
    p.line(cx * d0 - cy, cy * d0 + cx, cx * (d0 + d1) * 0.5, cy * (d0 + d1) * 0.5, mix(c, C[4], 0.5), al * 0.9);
    p.line(cx * d0 + cy, cy * d0 - cx, cx * (d0 + d1) * 0.5, cy * (d0 + d1) * 0.5, mix(c, C[4], 0.5), al * 0.9);
    p.light(cx * d1, cy * d1, C[4], 0.3 * al);
  });

  // the flame clouds: orange puffs swelling on the heart and drifting out, over half a second
  burst(7, S + 2, (R) => {
    const t0 = R.range(0, 0.22), life = 0.5;
    if (t < t0 || t > t0 + life) return;
    const u = t - t0, q = u / life, a = R.range(0, TAU), d = R.range(0, 3) * s + u * 13 * s;
    const r = (3 + 3 * Math.min(1, q * 1.5)) * s;
    p.disc(Math.cos(a) * d, Math.sin(a) * d - u * 4, r, lerp3(CLOUD, q), 0.5 * (1 - q * q));
    if (q < 0.5) p.disc(Math.cos(a) * d, Math.sin(a) * d - u * 4, r * 0.55, C[6], 0.5 * (1 - q * 2));
  });

  // the fire-coloured smoke: red to yellow, rising and swelling, in the first half second
  burst(9, S + 3, (R) => {
    const t0 = 0.07 + R.range(0, 0.35), life = 0.8;
    if (t < t0 || t > t0 + life) return;
    const u = t - t0, q = u / life, a = R.range(-Math.PI * 0.85, -Math.PI * 0.15), d = R.range(0, 3) * s + u * 16 * s;
    p.disc(Math.cos(a) * d, Math.sin(a) * d, (2 + 2.6 * q) * s, lerp3(GLOWSMOKE, q), 0.55 * Math.sin(Math.min(1, q * 1.3) * Math.PI));
  });

  // the embers: a fountain of white-hot sparks thrown up and out, falling slowly as they cool
  burst(28, S + 4, (R, i) => {
    const t0 = R.range(0, 0.4), life = R.range(0.6, 1.0);
    if (t < t0 || t > t0 + life) return;
    const u = t - t0, q = u / life, a = -Math.PI / 2 + R.range(-1.45, 1.45), sp = R.range(38, 72) * s;
    const [x, y] = fly(0, -2, Math.cos(a) * sp, Math.sin(a) * sp, u, 110, 1.7);
    const c = q < 0.25 ? WHITE : q < 0.55 ? C[6] : q < 0.8 ? C[5] : C[3];
    tdot(p, x, y, c, (1 - q * q) * (i % 3 ? 1 : 0.7));
    if (q < 0.4) p.light(x, y, C[5], 0.25 * (1 - q * 2));
  });

  // the dark smoke: brown-grey puffs lingering, rising and swelling, thinning over a second
  burst(8, S + 5, (R) => {
    const t0 = 0.15 + R.range(0, 0.45), life = 0.95;
    if (t < t0 || t > t0 + life) return;
    const u = t - t0, q = u / life, a = R.range(-Math.PI * 0.95, -Math.PI * 0.05), d = R.range(0, 4) * s + u * R.range(6, 14) * s;
    p.disc(Math.cos(a) * d, Math.sin(a) * d - u * 6, (2.4 + 2.4 * q) * s, mix(hex("#7a4a22"), hex("#4a4448"), q), 0.3 * Math.sin(Math.min(1, q * 1.15) * Math.PI));
  });
}
