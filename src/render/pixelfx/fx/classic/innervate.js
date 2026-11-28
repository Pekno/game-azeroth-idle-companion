import { fit, burst, seg, smooth, ease, TAU, WHITE } from "../../core/index.js";
import { floorRing, twinkle, tdot } from "./_lib.js";

// Innervate landing on its receiver: a blue mana effect (the owner, 2026-11-25: "no butterflies, rather a blue effect"). The client plays the
// restoration butterflies on it, which the druid's lane borrowed; here, what the spell gives: blue light. A ring of blue light spreads on the
// floor, two strands of blue motes wind up the body round it (mana flowing in), a soft blue glow pulses at the chest and a star glints over the head.

const D = 1.5;

export const meta = {
  name: "Innervate",
  desc: "Innervate: a blue ring spreads on the floor and two strands of blue motes wind up the body, a pale blue glow pulsing at the chest and a star over the head.",
  tags: ["classic", "druid", "innervate", "mana", "blue", "buff", "aura", "character", "one-shot"],
  size: [64, 80],
  origin: [32, 70],
  duration: D,
  loop: false,
  fps: 30,
  bg: "ground",
  actor: 2,
  // palette: blue, dark to bright; h: the body's height
  options: { palette: ["#020c24", "#06205a", "#0e44a8", "#2a78e8", "#58acff", "#98d4ff", "#d0eeff", "#ffffff"], h: 28, seed: 6 },
};

export function drawBack(p, t, o) {
  const C = fit(o.palette, 8), ru = seg(t, 0, 0.6);
  if (ru > 0 && ru < 1) floorRing(p, 0, 0, 3 + ease.outCubic(ru) * 15, 0.3, ru < 0.3 ? C[6] : C[4], 1 - ru, true);
  p.glow(0, 0, 14, C[3], 0.3 * smooth(0, 0.2, t) * (1 - smooth(1, D, t)));
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8), h = o.h, env = smooth(0, 0.15, t) * (1 - smooth(1.05, D, t));
  const ru = seg(t, 0, 0.6);
  if (ru > 0 && ru < 1) floorRing(p, 0, 0, 3 + ease.outCubic(ru) * 15, 0.3, ru < 0.3 ? C[6] : C[4], 1 - ru, false);
  // the chest glow, pulsing
  p.glow(0, -h * 0.5, 16 + 3 * Math.sin(t * 9), C[3], 0.42 * env);
  p.glow(0, -h * 0.5, 7, C[5], 0.3 * env);
  // two strands of motes winding up the body, each mote rising from the feet to the head and fading
  for (let s = 0; s < 2; s++) {
    for (let i = 0; i < 9; i++) {
      const u = (((t * 0.75 + i / 9) % 1) + 1) % 1, y = -u * (h + 4), ang = u * TAU * 1.6 + s * Math.PI + t * 2;
      const x = Math.sin(ang) * (7 - 2 * u), front = Math.cos(ang) > 0, a = Math.sin(u * Math.PI) * env * (front ? 1 : 0.55);
      tdot(p, x, y, u < 0.3 ? C[4] : u < 0.7 ? C[5] : C[6], a);
      if (front) p.light(x, y, C[4], 0.25 * a);
    }
  }
  // the star over the head
  burst(3, o.seed, (R, i) => {
    const t0 = 0.1 + i * 0.25 + R.range(0, 0.1), life = 0.35, q = (t - t0) / life;
    if (q < 0 || q > 1) return;
    twinkle(p, R.range(-8, 8), -h - 4 + R.range(-5, 3), 1 + 1.4 * Math.sin(q * Math.PI), C, Math.sin(q * Math.PI));
  });
  if (t < 0.2) p.glow(0, -h, 10, WHITE, 0.4 * (1 - t / 0.2));
}
