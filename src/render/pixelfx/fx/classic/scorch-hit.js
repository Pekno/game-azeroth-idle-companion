import { fit, burst, fly, seg, sparkle, mix, hex, TAU, WHITE } from "../../core/index.js";
import { tdot } from "./_lib.js";

// Searing Pain on a body, read from the classic client's own impact (spells/scorch_low_chest.m2, on the chest, a bit over a second):
// a red-orange glow that blooms to a body's size in 0.4 s and is gone, a yellow-red star of light flaring and shrinking, thin
// yellow and red sparks thrown off that fall, small red streaks left drifting, and a brown-orange dust of ash and smoke that
// swells and lingers for two seconds. A scorch, not an explosion: no ring, no shock.

const D = 1.4;

export const meta = {
  name: "Searing Pain (hit)",
  desc: "A scorch on a body: a red-orange glow blooming to body size and fading, a yellow star flaring, thin sparks falling, ash-brown smoke swelling and lingering.",
  tags: ["classic", "fire", "searing pain", "scorch", "warlock", "impact", "hit", "one-shot"],
  size: [64, 64],
  origin: [32, 36],
  duration: D,
  loop: false,
  fps: 30,
  bg: "dark",
  options: { palette: ["#1f0b10", "#4a1118", "#8c1d1c", "#cc3a1a", "#f2701f", "#ffae35", "#ffe27a", "#fff8d6"], size: 1, seed: 2 },
};

const ASH = ["#969100", "#8b5810", "#d4833a"].map(hex);
const lerp3 = (r, q) => (q < 0.5 ? mix(r[0], r[1], q * 2) : mix(r[1], r[2], (q - 0.5) * 2));

export function draw(p, t, o) {
  const C = fit(o.palette, 8), S = o.seed, s = o.size;

  // the bloom: a red-orange glow that swells to a body's size in 0.4 s and drains away, a hot heart
  const bl = seg(t, 0, 0.4), bloom = bl < 1 ? Math.sin(bl * Math.PI * 0.5) : 1, fade = Math.exp(-Math.max(0, t - 0.2) * 5);
  p.glow(0, 0, (7 + 17 * bloom) * s, C[3], 0.8 * fade);
  p.glow(0, 0, (4 + 8 * bloom) * s, C[5], 0.55 * fade);
  if (t < 0.4) {
    const k = 1 - t / 0.4;
    p.disc(0, 0, (3 + 9 * bloom) * s, C[2], 0.5 * k);
    p.disc(0, 0, (2 + 5 * bloom) * s, C[4], 0.55 * k);
  }
  // the star: yellow-red, flaring, shrinking to a point
  if (t < 0.5) sparkle(p, 0, 0, (14 * Math.sin(Math.min(1, t / 0.12) * Math.PI * 0.5) * (1 - t / 0.5) + 2) * s, C[6], C[4], 0.8);
  if (t < 0.1) p.circle(0, 0, (3.5 * (1 - t / 0.1) + 1) * s, WHITE);

  // the sparks: thin yellow and red lines thrown off, falling under gravity
  burst(20, S, (R, i) => {
    const t0 = R.range(0, 0.15), life = R.range(0.45, 0.75);
    if (t < t0 || t > t0 + life) return;
    const u = t - t0, q = u / life, a = R.range(-Math.PI * 0.95, Math.PI * 0.1), sp = R.range(35, 85) * s;
    const [x, y] = fly(0, 0, Math.cos(a) * sp, Math.sin(a) * sp, u, 150, 1.5);
    const [x2, y2] = fly(0, 0, Math.cos(a) * sp, Math.sin(a) * sp, Math.max(0, u - 0.05), 150, 1.5);
    p.line(x2, y2, x, y, i % 2 ? (q < 0.5 ? C[6] : C[5]) : q < 0.5 ? C[5] : C[3], 1 - q * q);
    if (q < 0.5) p.light(x, y, C[4], 0.22 * (1 - q));
  });

  // the ash: brown-orange dust swelling slowly and lingering, drifting up and out
  burst(12, S + 1, (R) => {
    const t0 = R.range(0.05, 0.5), life = R.range(0.7, 1.1);
    if (t < t0 || t > t0 + life) return;
    const u = t - t0, q = u / life, a = R.range(0, TAU), d = R.range(0, 7) * s + u * R.range(3, 9);
    const x = Math.cos(a) * d, y = Math.sin(a) * d * 0.8 - u * R.range(4, 9), r = (2 + 3.2 * q) * s;
    p.disc(x, y, r, lerp3(ASH, q), 0.42 * Math.sin(Math.min(1, q * 1.15) * Math.PI));
  });
  // a few embers left glittering
  burst(8, S + 2, (R) => {
    const t0 = R.range(0.1, 0.45), life = R.range(0.4, 0.7);
    if (t < t0 || t > t0 + life) return;
    const u = t - t0, q = u / life, a = R.range(0, TAU), d = R.range(3, 11) * s;
    tdot(p, Math.cos(a) * d, Math.sin(a) * d - u * 10, q < 0.5 ? C[6] : C[4], Math.sin(q * Math.PI) * (Math.sin(u * 30 + a) > -0.3 ? 1 : 0.4));
  });
}
