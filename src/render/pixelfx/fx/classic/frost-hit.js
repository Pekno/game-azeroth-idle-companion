import { fit, burst, fly, seg, sparkle, hex, mix, TAU, WHITE } from "../../core/index.js";
import { tdot } from "./_lib.js";

// A frostbolt bursting on a body, read from the classic client's own impact (spells/ice_impactdd_med_chest.m2, about a second):
// first a big cyan star flash, then short streaks of ice light snapping out all round with blue glow balls (violet at their
// birth, cyan, then deep blue), a few chips of ice thrown off, and last waves of snow and frost dust drifting out slowly
// and fading. It plays where the bolt lands, on the chest.

const D = 1.15;

export const meta = {
  name: "Frost hit",
  desc: "A frostbolt bursting on a body: a cyan star flash, ice streaks snapping out with blue glows, ice chips thrown off, then snow and frost dust drifting away.",
  tags: ["classic", "frost", "frostbolt", "ice", "impact", "hit", "one-shot"],
  size: [64, 60],
  origin: [30, 32],
  duration: D,
  loop: false,
  fps: 30,
  bg: "dark",
  options: { palette: ["#0c0a30", "#1e1a78", "#2d27b0", "#2f6fe0", "#3b9ce0", "#97d2ff", "#d5f5ff", "#ffffff"], size: 1, seed: 4 },
};

/** The streaks' colours over their life, from the client: violet, cyan, deep blue. */
const STREAK = ["#c79cff", "#69cfff", "#1d4fa0"].map(hex);
const lerp3 = (ramp, q) => (q < 0.5 ? mix(ramp[0], ramp[1], q * 2) : mix(ramp[1], ramp[2], (q - 0.5) * 2));

export function draw(p, t, o) {
  const C = fit(o.palette, 8), S = o.seed, s = o.size;

  // the flash: a big cyan star that shrinks fast, a white heart, a pool of blue light
  p.glow(0, 0, 22 * s, C[4], 0.8 * Math.exp(-t * 7));
  p.glow(0, 0, 9 * s, C[6], 0.7 * Math.exp(-t * 12));
  if (t < 0.22) sparkle(p, 0, 0, (11 * (1 - t / 0.22) + 2) * s, C[6], C[5], 0.8);
  if (t < 0.06) {
    p.circle(0, 0, (4 * (1 - t / 0.06) + 1.5) * s, C[6]);
    p.circle(0, 0, (2 * (1 - t / 0.06) + 0.5) * s, WHITE);
  }

  // the streaks: short lines of ice light snapping out from the heart in three waves, each quick, violet → cyan → deep blue
  burst(26, S, (R, i) => {
    const t0 = [0.02, 0.1, 0.2][i % 3] + R.range(0, 0.05), life = R.range(0.18, 0.3);
    if (t < t0 || t > t0 + life) return;
    const q = (t - t0) / life, a = R.range(0, TAU), d0 = R.range(2, 4) * s, d1 = d0 + R.range(5, 11) * s * Math.min(1, q * 3);
    const tip = d1 * (0.4 + 0.6 * q);
    const c = lerp3(STREAK, q), al = 1 - q * q;
    p.line(Math.cos(a) * tip * 0.5, Math.sin(a) * tip * 0.5, Math.cos(a) * d1, Math.sin(a) * d1, c, al);
    p.light(Math.cos(a) * d1, Math.sin(a) * d1, C[4], 0.35 * al);
  });
  // the glow balls: soft blue lights blooming round the heart and thinning
  burst(8, S + 1, (R) => {
    const t0 = R.range(0.04, 0.3), life = R.range(0.3, 0.45);
    if (t < t0 || t > t0 + life) return;
    const q = (t - t0) / life, a = R.range(0, TAU), d = R.range(3, 8) * s * (0.6 + 0.4 * q);
    p.glow(Math.cos(a) * d, Math.sin(a) * d, (3 + 4 * Math.sin(q * Math.PI)) * s, C[3], 0.6 * (1 - q));
  });
  // the chips: a few bits of ice thrown off, falling, glinting
  burst(9, S + 2, (R) => {
    const life = R.range(0.35, 0.55);
    if (t > life) return;
    const q = t / life, a = R.range(-Math.PI, 0.2), sp = R.range(40, 80) * s;
    const [x, y] = fly(0, 0, Math.cos(a) * sp, Math.sin(a) * sp, t, 260, 2);
    tdot(p, x, y, q < 0.4 ? WHITE : C[6], 1 - q);
    if (q < 0.5) tdot(p, x - Math.cos(a), y - Math.sin(a), C[5], (1 - q) * 0.7);
  });
  // the snow and frost dust: drifting out slowly in two late waves, fading in then out
  burst(34, S + 3, (R, i) => {
    const t0 = (i % 2 ? 0.28 : 0.45) + R.range(0, 0.1), life = R.range(0.4, 0.55);
    if (t < t0 || t > t0 + life) return;
    const q = (t - t0) / life, a = R.range(0, TAU), d = R.range(0, 10) * s + (t - t0) * R.range(4, 18) * s;
    const x = Math.cos(a) * d, y = Math.sin(a) * d * 0.85 + (t - t0) * R.range(3, 9), al = Math.sin(q * Math.PI);
    if (i % 3) tdot(p, x, y, q < 0.5 ? C[6] : C[5], al * (i % 5 ? 1 : 0.6));
    else p.glow(x, y, (2.5 + q * 2) * s, mix(C[3], C[4], 0.5), 0.35 * al);
  });
}
