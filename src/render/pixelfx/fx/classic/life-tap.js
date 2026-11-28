import { fit, rng, TAU, WHITE } from "../../core/index.js";
import { tdot, puff, twinkle } from "./_lib.js";

// The warlock's Life Tap, read from the classic client's lifetap.m2 (the impact on the caster's chest; the hands add
// shadow_precast_low_hand: green smoke motes and green and violet shockwave rings, which the cast cue plays). The model is two
// things: a burst of green cloud puffs (clouds8x8fade, #43b100 fading to a dark red-black) blowing up from the chest in a third of a
// second, each swelling from a pixel to a dozen and thinning out over a second, with a few green flare sparks drifting off; and a
// flat vertical glow (genericglow64, tinted #5165ff) about two yards tall at the chest that fades in over 1.3 s and out over two
// more. Health goes out green, mana comes in blue. Here both are drawn on a 28 px body's chest and the whole is squeezed from 3.3 s
// to 2 s for an idle game's pace. Origin: the feet.

const sm = (u) => u * u * (3 - 2 * u);
const D = 2.0;
const CHEST = -13;

export const meta = {
  name: "Life Tap (chest)",
  desc: "Life Tap on the caster: a burst of green cloud puffs and sparks from the chest, then a blue glow swells there, motes rise, it fades. One-shot, origin at the feet.",
  tags: ["classic", "life tap", "warlock", "shadow", "mana", "buff", "character", "one-shot"],
  size: [72, 80],
  origin: [36, 62],
  duration: D,
  loop: false,
  fps: 30,
  bg: "dark",
  options: { palette: [], glow: [], seed: 5 },
};

/** The client's green clouds, dark to bright (#43b100 in the middle), and the mesh's blue #5165ff. */
export const LIFE_TAP_GREEN = ["#0a0200", "#1e0000", "#1f5a00", "#2f8500", "#43b100", "#7ae01c", "#c4f860", "#f4ffd0"];
export const LIFE_TAP_BLUE = ["#080a2a", "#121a66", "#2a3cc0", "#5165ff", "#7e92ff", "#a8b8ff", "#d6deff", "#ffffff"];
meta.options.palette = LIFE_TAP_GREEN;
meta.options.glow = LIFE_TAP_BLUE;

export function draw(p, t, o) {
  const G = fit(o.palette, 8), B = fit(o.glow, 8), S = o.seed;

  // the green: 30 puffs born in the first 0.4 s, each a second long, blown out and then still (drag 8), swelling and thinning
  for (let i = 0; i < 12; i++) {
    const R = rng(S, i), born = R.range(0, 0.4), life = R.range(0.8, 1.1), age = t - born;
    if (age < 0 || age > life) continue;
    const q = age / life, g = R.range(0, TAU), reach = R.range(4, 12) * (1 - Math.exp(-age * 9));
    const x = Math.cos(g) * reach * 1.15, y = CHEST + Math.sin(g) * reach * 0.8 - q * 3;
    const a = Math.sin(Math.PI * Math.min(1, q * 1.15)) ** 0.8 * 0.42, r = 1.3 + 6.8 * Math.sqrt(q) * R.range(0.7, 1.1);
    puff(p, x, y, r, q < 0.5 ? G[4] : G[3], G[5], a);
    if (q > 0.55) puff(p, x, y, r * 0.8, G[1], null, (q - 0.55) * 0.5 * a);
  }
  // the flash that starts it: the heart of the burst, white-green, a few frames
  if (t < 0.22) {
    const k = 1 - t / 0.22;
    p.glow(0, CHEST, 17, G[5], 0.55 * k);
    p.glow(0, CHEST, 7, G[7], 0.8 * k * k);
    twinkle(p, 0, CHEST, 3.4 * k + 0.6, G, k);
  }
  // green flare sparks drifting off the chest (the client's flares, 17 px/s)
  for (let i = 0; i < 5; i++) {
    const R = rng(S + 9, i), born = R.range(0, 0.5), life = R.range(0.7, 1.0), age = t - born;
    if (age < 0 || age > life) continue;
    const q = age / life, g = R.range(0, TAU), d = 2 + age * R.range(14, 26) * (1 - 0.3 * q), a = Math.sin(Math.PI * q);
    const x = Math.cos(g) * d, y = CHEST + Math.sin(g) * d * 0.8;
    tdot(p, x, y, q < 0.5 ? G[7] : G[6], a);
    p.light(x, y, G[5], 0.35 * a);
  }

  // the blue: a flat glow on the chest, two yards tall, fading in then out
  const env = sm(Math.min(1, Math.max(0, (t - 0.3) / 0.6))) * (1 - sm(Math.min(1, Math.max(0, (t - 1.1) / 0.85))));
  if (env > 0.01) {
    const rx = 9 + 2 * env, ry = 14 + 2 * env;
    p.shade(-rx, CHEST - ry, rx, CHEST + ry, (px, py, out) => {
      const dx = px / rx, dy = (py - CHEST) / ry, d = dx * dx + dy * dy;
      if (d >= 1) return;
      const f = 1 - Math.sqrt(d);
      out.l = f > 0.7 ? B[5] : B[4];
      out.k = f * f * 0.7 * env;
    });
    p.glow(0, CHEST, 17, B[3], 0.4 * env);
    p.glow(0, CHEST, 6, B[6], 0.22 * env * env);
    // blue motes rising off it
    for (let i = 0; i < 10; i++) {
      const R = rng(S + 21, i), born = 0.5 + R.range(0, 0.7), age = t - born;
      if (age < 0 || age > 0.8) continue;
      const q = age / 0.8, x = R.range(-7, 7) + Math.sin(age * 5 + i) * 1.2, y = CHEST - 3 - q * R.range(10, 20), a = Math.sin(Math.PI * q);
      tdot(p, x, y, q < 0.5 ? B[7] : B[5], a);
      tdot(p, x, y + 1, B[4], a * 0.6);
      p.light(x, y, B[5], 0.3 * a);
    }
  }
}
