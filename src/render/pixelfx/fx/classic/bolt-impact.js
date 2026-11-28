// The flame-puff and smoke recipe (fire/_lib.js) is adapted from Sprite Fusion's open-source explosion
// (https://www.spritefusion.com/pixel-art-vfx/explosion), MIT License, Copyright (c) 2026 Hugo Duprez.
import { Particles, Lights, P, Rng, fit, mix, hex, TAU, WHITE, smooth } from "../../core/index.js";
import { hotFirst, firePuff, smokePuff } from "../fire/_lib.js";
import { SCHOOL } from "./_lib.js";

const D = 1.1;
const SMOKE1 = hex("#5b5566");

export const meta = {
  name: "Bolt impact",
  desc: "A bolt bursting on a body, in its school's colors: a hot flash, a ball of the school's flame blown out and cooling into tinted smoke that curls up, sparks thrown off, a thin ring.",
  tags: ["classic", "impact", "hit", "bolt", "school", "one-shot"],
  size: [64, 60],
  origin: [30, 34],
  duration: D,
  loop: false,
  fps: 30,
  bg: "dark",
  options: { palette: SCHOOL.shadow, size: 1, seed: 4 },
};

export function create(o) {
  const C = fit(o.palette, 9), H = hotFirst(C), R = new Rng(o.seed), s = o.size;
  const ps = new Particles({ rng: R, ground: () => 13, sparks: [WHITE, C[7], C[6], C[5]] });
  const lights = new Lights();
  const SMOKE = mix(SMOKE1, H[6], 0.35);
  // flame puffs blown out of the hit (mostly away from the caster, to the right), slowing hard
  const puffs = Array.from({ length: 11 }, (_, i) => {
    const a = (i / 11) * TAU + R.range(-0.3, 0.3), sp = R.range(22, 46) * s;
    return { vx: Math.cos(a) * sp + 8, vy: Math.sin(a) * sp * 0.75 - 6, size: R.range(1.6, 2.6) * s, fl: R.range(0.2, 0.38), sl: R.range(0.4, 0.65), f: R.next(), sm: R.chance(0.7) };
  });
  lights.add(0, 0, 26 * s, C[5], 0.9, 0.3);
  lights.add(0, 0, 10 * s, C[8], 0.8, 0.09);
  for (let i = 0; i < 12; i++) {
    const a = R.range(0, TAU), sp = R.range(60, 130) * s;
    ps.spawn(P.SPARK, 0, 0, Math.cos(a) * sp + 20, Math.sin(a) * sp - 30, R.range(0.15, 0.4));
  }
  let t = 0;
  const at = (q, tt) => {
    const k = 1 - Math.exp(-tt * 7);
    return [(q.vx / 7) * k, (q.vy / 7) * k - tt * 6];
  };
  return {
    update(dt) {
      t += dt;
      ps.update(dt);
      lights.update(dt);
    },
    drawBack(p) {
      // the smoke the flame leaves, rising and curling
      for (const q of puffs) {
        if (!q.sm || t < q.fl || t > q.fl + q.sl) continue;
        const [x, y] = at(q, q.fl), u = (t - q.fl) / q.sl;
        smokePuff(p, x + Math.sin(u * 4 + q.f * 6) * 1.5, y - u * 9, 1 - u, q.size * 1.1, SMOKE);
      }
    },
    draw(p) {
      // the flash: a white heart in a hot rim for two frames
      if (t < 0.07) {
        p.circle(0, 0, 5 * s, C[6]);
        p.circle(0, 0, 3.4 * s, C[8]);
      }
      const fire = puffs.filter((q) => t < q.fl).sort((a, b) => a.fl - b.fl);
      for (const q of fire) {
        const [x, y] = at(q, t), u = t / q.fl;
        firePuff(p, x, y, 1 - u, q.size * (1 + u), q.f, H, 0.12);
      }
      // a thin ring running out and thinning
      const ru = smooth(0.02, 0.3, t);
      if (ru > 0 && ru < 1) p.ring(0, 0, (3 + ru * 11) * s, 1, ru < 0.5 ? C[7] : C[5], 1 - ru);
      ps.draw(p);
      lights.draw(p);
    },
  };
}
