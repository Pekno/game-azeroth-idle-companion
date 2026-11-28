import { fit, burst, seg, ease, TAU } from "../../core/index.js";
import { tdot } from "./_lib.js";
import { floorGlow, dotEllipse } from "./_areas.js";

// A violet gathering at the feet (Scorpid Sting's landing: the client gives the sting corruption_impactdot_med_base.m2, on the base of
// the target): two sprites of 30 a second each (shockwave4white rings and flares, deep blue #160085 to violet #5300ba to #7000b7,
// 16.7 px shrinking to 3.3 px, drifting out at 20 px/s for 1.5 s, the light never thinning until they end), and, from a sphere of 27 px
// round the feet, dark violet flares (25 a second, 1.7 px, #250052 to #7000b7) pulled in towards the body at 47 px/s for 0.8 s.
// On purpose: the rings are flat on the floor and a handful (four, one after the other, each closing from 11 px to 2), the flares a
// score of streaks drawn in with a light on each, and a pale-violet flash at the start (the model has none).

const D = 1.6;

/** The violet's tones, dark to bright: the model's #160085, #5300ba and #7000b7, with the pale violet of its lights. */
export const VIOLET = ["#08003a", "#160085", "#34009f", "#5300ba", "#7000b7", "#9a4ae0", "#cba2f6", "#f3e6ff"];

export const meta = {
  name: "Corruption (violet gathering at the feet)",
  desc: "A violet gathering on the floor at the feet: rings closing in one after the other, dark violet flares pulled in from all round, a glow on the ground. Scorpid Sting.",
  tags: ["classic", "hunter", "scorpid sting", "corruption", "dot", "violet", "ground", "impact", "character", "one-shot"],
  size: [72, 56],
  origin: [36, 40],
  duration: D,
  loop: false,
  fps: 30,
  bg: "ground",
  // origin = the feet
  options: { palette: VIOLET, seed: 17 },
};

export function drawBack(p, t, o) {
  const C = fit(o.palette, 8);
  // the far half of each ring, closing
  for (let k = 0; k < 4; k++) {
    const q = seg(t, 0.05 + k * 0.22, 0.05 + k * 0.22 + 0.75);
    if (q <= 0 || q >= 1) continue;
    const r = 14 - 12 * ease.outQuad(q), a = Math.sin(q * Math.PI) * 0.9;
    dotEllipse(p, 0, 0, r, r * 0.38, k % 2 ? C[5] : C[4], a * 0.85, true);
  }
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8), S = o.seed;
  // the pool of violet light on the floor, and a flash as it lands
  floorGlow(p, 0, 0, 18, 7, C[4], 0.7 * Math.min(1, t / 0.15) * (1 - seg(t, 1.1, D)));
  if (t < 0.1) p.glow(0, -3, 12, C[6], 0.6 * (1 - t / 0.1));
  // the near half of each ring
  for (let k = 0; k < 4; k++) {
    const q = seg(t, 0.05 + k * 0.22, 0.05 + k * 0.22 + 0.75);
    if (q <= 0 || q >= 1) continue;
    const r = 14 - 12 * ease.outQuad(q), a = Math.sin(q * Math.PI) * 0.95;
    dotEllipse(p, 0, 0, r, r * 0.38, q < 0.3 ? C[7] : k % 2 ? C[6] : C[5], a, false);
    p.glow(0, 0, 4 + r * 0.8, C[4], 0.32 * a);
  }
  // the flares drawn in from all round, a streak each, dark at the edge and pale as they reach the feet
  burst(26, S, (R, i) => {
    const born = (i / 26) * 0.8, life = R.range(0.5, 0.8), tt = t - born;
    if (tt < 0 || tt > life) return;
    const q = tt / life, a = R.range(0, TAU), r0 = R.range(15, 26), d = r0 * (1 - ease.inQuad(q) * 0.95);
    const x = Math.cos(a) * d, y = -2 + Math.sin(a) * d * 0.55 - (1 - q) * 3;
    const dx = Math.cos(a), dy = Math.sin(a) * 0.55, L = 1 + (1 - q) * 3.5;
    p.line(x, y, x + dx * L, y + dy * L, (w) => (w < 0.5 ? (q > 0.6 ? C[6] : C[5]) : C[4]), Math.sin(Math.min(1, q * 1.3) * Math.PI) * 0.95);
    p.light(x, y, C[4], 0.2 * (1 - q));
  });
  // a few violet motes lifting off where they meet
  burst(6, S + 5, (R, i) => {
    const born = 0.45 + i * 0.1, life = R.range(0.45, 0.6), tt = t - born;
    if (tt < 0 || tt > life) return;
    const q = tt / life, x = R.range(-5, 5) + Math.sin(q * 5 + i) * 1.2, y = -q * R.range(10, 18);
    tdot(p, x, y, q < 0.4 ? C[7] : C[5], Math.sin(q * Math.PI));
    tdot(p, x, y + 1, C[4], Math.sin(q * Math.PI) * 0.7);
    p.light(x, y, C[4], 0.3 * (1 - q));
  });
}
