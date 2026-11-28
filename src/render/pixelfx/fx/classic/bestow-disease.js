import { fit, burst, fly, flyV, seg, ease, mix, hex, TAU, WHITE, sparkle } from "../../core/index.js";
import { puff, tdot } from "./_lib.js";

// Serpent Sting's landing on the chest (Bestow Disease's model: the client gives the sting the same impact on caster and target),
// read from the classic client's spells/bestowdisease_impact_chest.m2: a burst of 150 a second for the first 0.17 s of small green
// flares (#316601 to #739801) thrown out of the chest at 40 px/s; star glints (stargradient64, 10 a second, #007726 to #abd600 to
// #c2c400) swelling from a point to 6.7 px and thinning again in 1.5 s; and a sickly cloud (clouds8x8fade, 20 a second, dark green
// #123700 to olive #6a9200 to yellow-green #a3c440, 2.7 px growing to 8.3 px, rising 3 px/s) that keeps on for 2.5 s. bestow-disease-loop.js
// holds the cloud while the poison lasts.
// On purpose: the flares are streaks with a white-lime flash and a light at their start (the model has none and they are under a pixel).

const D = 1.5;

/** The disease's tones, dark to bright: the model's #123700 to #a3c440 cloud, its #007726 to #c2c400 stars. */
export const DISEASE = ["#06150a", "#123700", "#1f5a04", "#3f7e0a", "#6a9200", "#a3c440", "#d4ea7a", "#f6ffd0"];

export const meta = {
  name: "Bestow disease (landing)",
  desc: "A poison landing on the chest: a lime flash, green sparks thrown out, star glints swelling and thinning, and an olive cloud rising off the body. Serpent Sting.",
  tags: ["classic", "hunter", "serpent sting", "poison", "disease", "dot", "impact", "character", "one-shot"],
  size: [56, 64],
  origin: [28, 40],
  duration: D,
  loop: false,
  fps: 30,
  bg: "dark",
  // origin = the chest
  options: { palette: DISEASE, seed: 21 },
};

export function draw(p, t, o) {
  const C = fit(o.palette, 8), S = o.seed;

  // the flash: a white-lime heart for two frames, a pool of light that falls away
  if (t < 0.07) {
    p.disc(0, 0, 3 * (1 - t / 0.07) + 1, C[6], 0.85);
    p.px(0, 0, WHITE);
  }
  p.glow(0, 0, 15, C[5], 0.55 * Math.exp(-t / 0.12));

  // the sparks: 150 a second for the first 0.17 s in the client, thrown out at 40 px/s and slowing, here a score of streaks
  burst(30, S, (R, i) => {
    const born = (i / 30) * 0.17, life = R.range(0.35, 0.6), tt = t - born;
    if (tt < 0 || tt > life) return;
    const a = R.range(0, TAU), sp = R.range(30, 64), vx = Math.cos(a) * sp, vy = Math.sin(a) * sp * 0.9;
    const [x, y] = fly(0, 0, vx, vy, tt, 0, 3.2), [wx, wy] = flyV(vx, vy, tt, 0, 3.2), v = Math.hypot(wx, wy) || 1, L = Math.min(3.5, v / 12), q = tt / life;
    p.line(x, y, x - (wx / v) * L, y - (wy / v) * L, (w) => (w < 0.5 ? C[7] : C[5]), 1 - q * q * 0.8);
    p.light(x, y, C[4], 0.2 * (1 - q));
  });

  // the star glints: three of them breathing in and out of the chest at different places, a point swelling to 6 px
  for (let k = 0; k < 4; k++) {
    const R = [[0, 0], [-4, -3], [4, -4], [1, 3]][k], t0 = 0.04 + k * 0.17, q = seg(t, t0, t0 + 0.7);
    if (q <= 0 || q >= 1) continue;
    const s = Math.sin(q * Math.PI), arm = 1 + s * (k === 0 ? 3 : 2);
    sparkle(p, R[0], R[1], arm, s > 0.7 ? C[6] : C[5], C[4], 0.3 * s);
    p.glow(R[0], R[1], 4 + arm * 2, C[4], 0.45 * s);
  }

  // the cloud: 20 puffs a second in the client; here nine, born at the chest, rising and swelling into olive, thinning out
  burst(9, S + 3, (R, i) => {
    const born = 0.03 + (i / 9) * 0.6, life = R.range(0.7, 0.95), tt = t - born;
    if (tt < 0 || tt > life) return;
    const q = tt / life, x = R.range(-5, 5) + Math.sin(q * 3 + i) * 1.8, y = R.range(-2, 3) - ease.outQuad(q) * R.range(9, 16);
    const c = q < 0.4 ? mix(C[2], C[4], q / 0.4) : mix(C[4], C[5], (q - 0.4) / 0.6);
    puff(p, x, y, 1.6 + q * 3.4, c, C[5], Math.sin(Math.min(1, q * 1.1) * Math.PI) * 0.4);
  });
}
