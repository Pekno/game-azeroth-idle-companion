import { fit, burst, fly, seg, sparkle, mix, hex, TAU, WHITE } from "../../core/index.js";
import { tdot } from "./_lib.js";

// A Soul Fire bursting on a body, read from the classic client's own impact (spells/moltenblast_impact_chest.m2, on the chest):
// a flash of white-gold plume streaks snapping out all round (78 px/s, a third of a second), an orange shockwave ring opening to
// 23 px, lumps of molten rock thrown up and falling back (gravity, white at first), flame clouds (gold, orange, dark red) swelling
// where it hit, and a column of orange-grey smoke rising for a second.

const D = 1.35;

export const meta = {
  name: "Soul Fire (hit)",
  desc: "A molten blast on a body: white-gold streaks snapping out, an orange shockwave ring opening wide, molten lumps thrown up and falling, flame clouds, smoke rising.",
  tags: ["classic", "fire", "soul fire", "molten blast", "warlock", "impact", "hit", "one-shot"],
  size: [108, 96],
  origin: [54, 46],
  duration: D,
  loop: false,
  fps: 30,
  bg: "dark",
  options: { palette: ["#1f0b10", "#4a1118", "#8c1d1c", "#cc3a1a", "#f2701f", "#ffae35", "#ffe27a", "#fff8d6"], size: 1, seed: 6 },
};

const SMOKE = ["#f9b117", "#a38e72", "#4a4650"].map(hex);
const lerp3 = (r, q) => (q < 0.5 ? mix(r[0], r[1], q * 2) : mix(r[1], r[2], (q - 0.5) * 2));

export function draw(p, t, o) {
  const C = fit(o.palette, 8), S = o.seed, s = o.size;

  // the flash: a white-gold star, a pool of orange light
  p.glow(0, 0, 22 * s, C[4], 0.7 * Math.exp(-t * 8));
  p.glow(0, 0, 9 * s, C[6], 0.7 * Math.exp(-t * 13));
  if (t < 0.22) sparkle(p, 0, 0, (11 * (1 - t / 0.22) + 2) * s, C[6], C[5], 0.8);
  if (t < 0.07) {
    p.circle(0, 0, (5 * (1 - t / 0.07) + 1.5) * s, C[5]);
    p.circle(0, 0, (2.6 * (1 - t / 0.07) + 0.5) * s, WHITE);
  }

  // the shockwave: an orange ring opening from the heart to 23 px, thinning
  const ru = seg(t, 0.02, 0.5);
  if (ru > 0 && ru < 1) {
    const r = (4 + 18 * (1 - (1 - ru) * (1 - ru))) * s;
    const n = Math.ceil(r * TAU * 1.4);
    for (let i = 0; i < n; i++) {
      const g = (i / n) * TAU;
      tdot(p, Math.cos(g) * r, Math.sin(g) * r * 0.9, ru < 0.3 ? C[6] : ru < 0.6 ? C[5] : C[3], 0.95 * (1 - ru));
    }
    p.glow(0, 0, r + 4, C[4], 0.14 * (1 - ru));
  }

  // the plume streaks: white-gold lines snapping out, cooling to red
  burst(26, S, (R, i) => {
    const t0 = R.range(0.02, 0.18), life = R.range(0.16, 0.28);
    if (t < t0 || t > t0 + life) return;
    const q = (t - t0) / life, a = R.range(0, TAU), d1 = (3 + R.range(9, 18) * Math.min(1, q * 2.4)) * s, tip = d1 * (0.3 + 0.7 * q);
    const c = q < 0.3 ? WHITE : q < 0.55 ? C[6] : q < 0.8 ? C[5] : C[3], al = 1 - q * q;
    p.line(Math.cos(a) * tip * 0.5, Math.sin(a) * tip * 0.5, Math.cos(a) * d1, Math.sin(a) * d1, c, al);
    p.light(Math.cos(a) * d1, Math.sin(a) * d1, C[4], 0.3 * al);
  });

  // the molten lumps: thrown up in a wide cone, white then gold, falling back, shrinking
  burst(18, S + 1, (R) => {
    const t0 = R.range(0.04, 0.2), life = R.range(0.6, 0.95);
    if (t < t0 || t > t0 + life) return;
    const u = t - t0, q = u / life, a = -Math.PI / 2 + R.range(-1.45, 1.45), sp = R.range(55, 105) * s;
    const [x, y] = fly(0, 0, Math.cos(a) * sp, Math.sin(a) * sp, u, 170, 1.2);
    const c = q < 0.25 ? WHITE : q < 0.5 ? C[6] : q < 0.75 ? C[5] : C[4];
    tdot(p, x, y, c, 1 - q * q);
    tdot(p, x + 1, y, c, (1 - q * q) * 0.8);
    tdot(p, x, y + 1, C[4], (1 - q) * 0.7);
    if (q < 0.5) p.light(x, y, C[5], 0.25 * (1 - q));
  });

  // the flame clouds: swelling where it hit, gold, orange, dark red
  burst(22, S + 2, (R) => {
    const t0 = R.range(0.03, 0.22), life = R.range(0.35, 0.55);
    if (t < t0 || t > t0 + life) return;
    const u = t - t0, q = u / life, a = R.range(0, TAU), d = (R.range(0, 6) + u * R.range(14, 36)) * s;
    const x = Math.cos(a) * d, y = Math.sin(a) * d * 0.85 - u * 4, r = (2 + 3 * q) * s;
    p.disc(x, y, r, q < 0.3 ? C[6] : q < 0.6 ? C[4] : C[2], 0.7 * (1 - q * q));
    p.glow(x, y, r + 3, C[4], 0.2 * (1 - q));
  });

  // the smoke: orange-grey puffs rising off the scorch, swelling, turning grey
  burst(9, S + 3, (R) => {
    const t0 = R.range(0.1, 0.5), life = R.range(0.6, 0.95);
    if (t < t0 || t > t0 + life) return;
    const u = t - t0, q = u / life, x = R.range(-6, 6) * s + Math.sin(u * 4 + R.range(0, 6)) * 2, y = -u * R.range(12, 20) + 2, r = (3.4 + 4 * q) * s;
    p.disc(x, y, r, lerp3(SMOKE, q), 0.38 * Math.sin(Math.min(1, q * 1.2) * Math.PI));
  });
}
