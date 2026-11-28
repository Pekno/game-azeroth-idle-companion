import { fit, burst, fly, seg, ease, sparkle, TAU, WHITE, hex } from "../../core/index.js";
import { tdot, puff } from "./_lib.js";

// Polymorph taking hold (or letting go) of a body, read from the classic client's own impact (spells/polymorph_impact_base.m2,
// played at the base of the target, 3.4 s, particles only): a burst of cartoon smoke (toonsmoke16, blue-white #94c4df to white, a
// puff 9 px wide, 30 a second for the first 0.23 s from two emitters, rising 16 to 22 px/s, alpha-blended not additive, each
// curling away over a second), a fan of violet stars shot up and out fast (star6, white to #6900eb to #b554d9, 119 px/s for 0.28 s,
// 140 a second for 0.4 s) and, from 0.13 s to 0.83 s, blue-to-yellow-to-white sparkles drifting out while their emitter turns once
// every 0.7 s. The game swaps the body for the sheep (or back) in the first frame of this effect, so the smoke has to cover it:
// on purpose, the first five puffs are already as big as the body is wide, and a violet-white flash (the stars' birth) lights the
// first 0.14 s; the puffs are scaled to the body (`h`), the client's being drawn for a 2 yard sheep or a man alike.

const D = 1.5;

/** The smoke, dark (its underside) to bright (its lit top): the client's blue-white to white. */
export const POLY_SMOKE = ["#243a64", "#4a6c9c", "#94c4df", "#c4d4e4", "#e4ecf4", "#ffffff"];
/** The violet stars and the flash, dark to bright. */
export const POLY_STAR = ["#1a0a3e", "#3a12a0", "#6900eb", "#8c3cf0", "#b554d9", "#dcb4ff", "#f2e4ff", "#ffffff"];

export const meta = {
  name: "Polymorph",
  desc: "Polymorph taking hold of a body or letting go: white-blue cartoon smoke swallows it, a fan of violet stars shoots up and out, blue and yellow sparkles drift off.",
  tags: ["classic", "arcane", "polymorph", "sheep", "transform", "smoke", "puff", "impact", "one-shot"],
  size: [112, 112],
  origin: [56, 92],
  duration: D,
  loop: false,
  fps: 30,
  bg: "ground",
  // h: the body's height (feet at the origin), the smoke and the stars scale with it; palette: the smoke; star: the violet stars
  options: { palette: POLY_SMOKE, star: POLY_STAR, h: 28, seed: 6 },
};

const SPARKLE = ["#59aff2", "#e7ff43", "#ffffff"].map(hex);

export function draw(p, t, o) {
  const C = fit(o.palette, 6), V = fit(o.star, 8), h = o.h, S = o.seed;
  const w = Math.max(8, h * 0.34); // half the width the smoke covers
  const mid = -h * 0.5;

  // the flash of the burst's birth: violet then white, over the whole body
  const f = seg(t, 0, 0.16);
  if (f < 1) {
    p.glow(0, mid, h * 1.0, V[3], 0.8 * (1 - f));
    p.glow(0, mid, h * 0.5, WHITE, 0.3 * (1 - f) * (1 - f));
  }

  // the smoke: a dozen puffs born in the first 0.23 s, the first five already covering the body, rising and curling away
  const PUFFS = 17;
  burst(PUFFS, S, (R, i) => {
    const t0 = i < 6 ? 0 : R.range(0.03, 0.23);
    const life = R.range(0.99, 1.15), age = t - t0;
    if (age < 0 || age >= life) return;
    const q = age / life;
    // across the body's width and height, spreading out as it rises (the client's 34 degrees cone and its flat half)
    const x0 = R.range(-1, 1) * w * (i < 6 ? 0.8 : 1), y0 = -R.range(0.08, 0.85) * h;
    const [x, y] = fly(x0 * 0.7, y0, x0 * 1.1, -R.range(16, 22), age, 0, 0.25);
    const r = h * (q < 0.3 ? 0.17 + 0.06 * (q / 0.3) : 0.23 - 0.13 * ((q - 0.3) / 0.7)) * (0.85 + 0.3 * R.next());
    const a = q < 0.5 ? 1 : 1 - ease.inQuad((q - 0.5) / 0.5);
    // cartoon smoke: a blue shade under a pale lit top, going whiter as it ages
    const body = q < 0.25 ? C[2] : q < 0.6 ? C[3] : C[4];
    p.disc(x + r * 0.12, y + r * 0.2, r, C[1], a * 0.55);
    puff(p, x, y, r, body, C[5], a);
  });

  // the violet stars: a fan up and out, fast, for 0.4 s (the client's 100 degree cone, 119 px/s over 0.28 s), each a cross of
  // light with a short streak behind it so the speed reads over the smoke
  burst(34, S + 1, (R, i) => {
    const t0 = R.range(0, 0.4), life = R.range(0.24, 0.32), age = t - t0;
    if (age < 0 || age >= life) return;
    const q = age / life, g = -Math.PI / 2 + R.range(-0.95, 0.95), sp = R.range(105, 140) * (h / 28);
    const e = ease.outQuad(q), reach = sp * life * 0.95 * e;
    const cx = Math.cos(g), cy = Math.sin(g), x = cx * reach, y = -h * 0.2 + cy * reach;
    const a = q < 0.15 ? q / 0.15 : 1 - ((q - 0.15) / 0.85) ** 2;
    const c = q < 0.3 ? WHITE : q < 0.6 ? V[6] : V[5];
    for (let k = 1; k <= 4; k++) tdot(p, x - cx * k * 1.3, y - cy * k * 1.3, k < 3 ? V[4] : V[3], a * (1 - k / 5));
    sparkle(p, x, y, 1.6 + 1.6 * (1 - q), c, V[4], 0.6 * a);
    p.dot(x, y, WHITE, a);
    p.light(x, y, V[3], 0.5 * a);
  });

  // the sparkles drifting off, their emitter turning once every 0.7 s: blue, then yellow-green, then white
  burst(12, S + 2, (R, i) => {
    const t0 = 0.13 + (i / 12) * 0.7, life = 0.43, age = t - t0;
    if (age < 0 || age >= life) return;
    const q = age / life, a0 = R.range(0, TAU) + (t / 0.7) * TAU, d = 3 + 20 * age * (h / 28) + R.range(0, 4);
    const x = Math.cos(a0) * d * 1.25, y = mid + Math.sin(a0) * d * 0.9 - 6 * q;
    const a = Math.sin(q * Math.PI);
    const c = q < 0.3 ? SPARKLE[0] : q < 0.65 ? SPARKLE[1] : SPARKLE[2];
    tdot(p, x, y, c, a);
    if (q > 0.15 && q < 0.85) {
      tdot(p, x + 1, y, c, a * 0.6);
      tdot(p, x - 1, y, c, a * 0.6);
      tdot(p, x, y + 1, c, a * 0.6);
      tdot(p, x, y - 1, c, a * 0.6);
    }
    p.light(x, y, c, 0.35 * a);
  });
}
