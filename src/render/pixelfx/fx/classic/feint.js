import { fit, seg, lerp, clamp, ease, burst, fly, TAU, WHITE, hex } from "../../core/index.js";
import { tdot } from "./_lib.js";
import { flare4 } from "./_rogue-control.js";

// Feint, read from the classic client's own impact (spells/blink_impact_chest.m2, 1.6 s of sequence, the Blink's own flash, played
// on the chest): in the first 0.17 s violet-blue sparkles (pixies1, #b848ff through #4aa8f1 to white) are sucked in towards the chest
// from a yard and a half round; a bright blue-white glow (flare, #2591f6 to white, 26 px shrinking to 3) pulses on the chest, and from
// 0.13 s a burst of blue-to-violet sparks (#000096, #54a8f0, #a77cff) is flung out all round at 48 px/s; blue, green and violet
// motes (dust2b) spin out between 0.17 and 0.27 s; small blue-white stars (star5a) drift off for 0.43 s; and four big soft white
// glows (genericglow2c, 40 px shrinking to 3, white at the middle and violet at the rim), staggered at 0, 0.3, 0.57 and 0.8 s, flicker
// on and out in 0.13 s each: a shimmer, the body there and then not.
// On purpose: the glows are 16 px, not 40, so they flicker on the body instead of filling the scene; the sparkles gather from 18 px.

const D = 1.1;
/** The client's blue-violet, dark to bright. */
export const FEINT = ["#06083a", "#10206e", "#1c46b4", "#2591f6", "#54a8f0", "#a3d9ff", "#e0f0ff", "#ffffff"];
const VIOLET = ["#8463f0", "#a77cff", "#b848ff"].map(hex);

export const meta = {
  name: "Feint",
  desc: "Feint on a chest: violet-blue sparkles sucked in, a blue-white flash, a burst of blue and violet sparks, then soft white glows flickering over the body four times.",
  tags: ["classic", "rogue", "feint", "threat", "blink", "flash", "sparkle", "chest", "one-shot"],
  size: [64, 56],
  origin: [32, 32],
  duration: D,
  loop: false,
  fps: 30,
  bg: "dark",
  // palette: blue by default; size: scale
  options: { palette: FEINT, size: 1, seed: 12 },
};

export function draw(p, t, o) {
  const C = fit(o.palette, 8), z = o.size, S = o.seed, cy = -13 * z;
  if (t >= D) return;

  // the sparkles sucked in: 17 of them in the first 0.17 s, accelerating inward from up to 18 px
  burst(17, S, (R, i) => {
    const b = (i / 17) * 0.17, life = 0.38, age = t - b;
    if (age < 0 || age >= life) return;
    const q = age / life, g = R.range(0, TAU), r0 = R.range(10, 18) * z, r = r0 * (1 - ease.inQuad(q));
    const x = Math.cos(g) * r, y = cy + Math.sin(g) * r * 0.8;
    tdot(p, x, y, q < 0.5 ? VIOLET[2] : C[6], Math.min(1, q * 4) * (q > 0.85 ? 1 - (q - 0.85) / 0.15 : 1));
    if (r > 2) tdot(p, x - Math.cos(g) * 1, y - Math.sin(g) * 0.8, VIOLET[0], 0.5 * (1 - q));
    p.light(x, y, C[4], 0.3);
  });

  // the blue-white bloom at the chest: up fast, shrinking away over a third of a second
  const b = t < 0.05 ? t / 0.05 : 1 - seg(t, 0.05, 0.4);
  if (b > 0) {
    p.glow(0, cy, (6 + 10 * (1 - b)) * z, C[3], 0.6 * b);
    p.glow(0, cy, 5 * z, C[6], 0.7 * b * b);
    if (t > 0.1) flare4(p, 0, cy, (2 + 6 * b) * z, C, Math.min(1, b * 1.5), false);
  }

  // the flung sparks: 60 a second from 0.13 s, blue then violet, a short streak each
  burst(14, S + 1, (R, i) => {
    const bn = 0.13 + (i / 14) * 0.2, life = 0.37, age = t - bn;
    if (age < 0 || age >= life) return;
    const q = age / life, g = R.range(0, TAU), sp = R.range(36, 60) * z, ex = Math.cos(g), ey = Math.sin(g) * 0.85;
    const x = ex * sp * age, y = cy + ey * sp * age;
    const c = q < 0.3 ? C[6] : q < 0.65 ? C[4] : VIOLET[1];
    p.line(x, y, x - ex * 3, y - ey * 3, c, (1 - q) * 0.9);
    p.dot(x, y, WHITE, (1 - q) * (q < 0.3 ? 1 : 0.4));
    p.light(x, y, VIOLET[1], 0.35 * (1 - q));
  });

  // motes spinning out: blue, green-blue and violet
  burst(5, S + 2, (R) => {
    const bn = R.range(0.17, 0.27), life = 0.5, age = t - bn;
    if (age < 0 || age >= life) return;
    const q = age / life, g = R.range(0, TAU), sp = 20 * z * R.range(0.9, 1.1), x = Math.cos(g) * sp * age, y = cy + Math.sin(g) * sp * age * 0.8;
    const s = q < 0.5 ? 1.5 : 1, a = Math.sin(q * Math.PI) ** 0.7;
    p.disc(x, y, s, R.next() < 0.5 ? C[4] : VIOLET[0], a * 0.6);
    tdot(p, x, y, C[6], a);
  });

  // small stars drifting off for 0.43 s
  burst(7, S + 3, (R, i) => {
    const bn = (i / 7) * 0.43, life = 0.55, age = t - bn;
    if (age < 0 || age >= life) return;
    const q = age / life, g = R.range(0, TAU), sp = 11 * z, x = Math.cos(g) * (3 + sp * age * 1.4), y = cy + Math.sin(g) * (3 + sp * age * 1.4) * 0.9;
    const a = Math.sin(q * Math.PI) ** 0.7;
    tdot(p, x, y, C[6], a); tdot(p, x + 1, y, C[5], a * 0.7); tdot(p, x - 1, y, C[5], a * 0.7); tdot(p, x, y + 1, C[5], a * 0.7); tdot(p, x, y - 1, C[5], a * 0.7);
  });

  // the four flickers over the body: each a soft white glow, violet at the rim, 16 px shrinking to 3 in 0.13 s
  const OFF = [[0, 0.0, 0.2], [0.3, -3, -3], [0.57, 3, -1], [0.8, -2, 2]];
  for (const [b0, dx, dy] of OFF) {
    const u = (t - b0) / 0.16;
    if (u <= 0 || u >= 1) continue;
    const a = Math.sin(u * Math.PI) ** 0.8, r = lerp(16, 4, u) * z;
    p.glow(dx * z, cy + dy * z, r, VIOLET[0], 0.45 * a);
    p.glow(dx * z, cy + dy * z, r * 0.5, WHITE, 0.4 * a);
  }
}
