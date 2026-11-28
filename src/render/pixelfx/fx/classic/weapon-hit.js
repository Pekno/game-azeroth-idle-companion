// The lopsided cross flare and the spark cone are adapted from Sprite Fusion's open-source impact
// (https://www.spritefusion.com/pixel-art-vfx/impact), MIT License, Copyright (c) 2026 Hugo Duprez.
import { fit, burst, fly, flyV, smooth, seg, ease, TAU, WHITE } from "../../core/index.js";
import { PHYS, ray, diamond } from "./_blows.js";
import { tdot } from "./_lib.js";

export const meta = {
  name: "Weapon hit",
  desc: "A blow landing on a body: a lopsided hit flare round a white core, one long ray along the blow, sparks and chips; heavy adds more sparks and a short ring in the palette.",
  tags: ["classic", "melee", "impact", "hit", "crit", "physical", "spark", "one-shot"],
  size: [56, 44],
  origin: [20, 24],
  duration: 0.4,
  loop: false,
  fps: 30,
  bg: "dark",
  // heavy: a crit or an ability (bigger, more sparks, a ring); palette: physical by default, an ability tints its rim
  options: { palette: PHYS, heavy: false, aim: 0, seed: 5 },
};

export function draw(p, t, o) {
  const C = fit(o.palette, 8), heavy = !!o.heavy, A = o.aim, S = o.seed;
  const k = heavy ? 1.5 : 1;
  // the flash: the cross round the core, long along the blow, short behind, two uneven arms across
  const tilt = (((S * 7) % 5) - 2) * 0.05;
  const rays = [
    [A + tilt, 12 * k, 1.6 + 0.4 * (k - 1)],
    [A + Math.PI + tilt, 4.5 * k, 1.4],
    [A - Math.PI / 2 + tilt, 6.5 * k, 1.5],
    [A + Math.PI / 2 + tilt, 4.5 * k, 1.3],
    [A - Math.PI / 4, 3 * k, 0.6],
  ];
  const f = t / 0.033;
  if (f < 1) {
    for (const [a, L, w] of rays) ray(p, 0, 0, a, L, w, C);
    diamond(p, 0, 0, heavy ? 3 : 2, C);
  } else if (f < 2) {
    for (const [a, L, w] of rays) ray(p, 0, 0, a, L * 1.25, w * 0.55, C, 0.12);
    diamond(p, 0, 0, heavy ? 2 : 1, C);
  } else if (f < 3.2) {
    const [a, L] = rays[0];
    ray(p, 0, 0, a, L * 1.35, 0.5, [C[0], C[1], C[2], C[3], C[3], C[4], C[4], C[5]], 0.45);
  }
  const pop = Math.exp(-t / 0.05);
  p.glow(0, 0, (heavy ? 18 : 12), C[5], 0.5 * pop);
  p.glow(0, 0, 5, WHITE, 0.4 * pop);

  // sparks sprayed along the blow, falling
  burst(heavy ? 10 : 6, S, (R, i) => {
    const life = R.range(0.12, heavy ? 0.34 : 0.26);
    if (t > life) return;
    const a = A + R.range(-0.8, 0.8) - 0.1, sp = R.range(60, heavy ? 190 : 140);
    const vx = Math.cos(a) * sp, vy = Math.sin(a) * sp - 25;
    const [x, y] = fly(R.range(0, 2), 0, vx, vy, t, 360, 2.5), [wx, wy] = flyV(vx, vy, t, 360, 2.5);
    const v = Math.hypot(wx, wy) || 1, L = Math.min(heavy ? 3.5 : 2.5, v / 30), q = t / life;
    p.line(x, y, x - (wx / v) * L, y - (wy / v) * L, (u) => (u < 0.4 && q < 0.6 ? WHITE : q < 0.7 ? C[5] : C[4]), 1 - q * q);
    if (q < 0.5) p.light(x, y, C[5], 0.3 * (1 - q * 2));
  });
  // chips knocked off, tumbling down
  burst(heavy ? 3 : 2, S + 3, (R) => {
    const life = R.range(0.22, 0.34);
    if (t > life) return;
    const a = A + R.range(-1.4, 0.6) - 0.4, sp = R.range(30, 80);
    const [x, y] = fly(0, 0, Math.cos(a) * sp, Math.sin(a) * sp - 40, t, 420, 1);
    const q = t / life;
    p.px(x, y, q < 0.5 ? C[5] : C[4]);
    if (q > 0.6) p.px(x, y, C[3]);
  });
  // heavy: a short ring running out, a translucent 1 px line in the palette's rim
  if (heavy) {
    const u = seg(t, 0, 0.15);
    if (u > 0 && u < 1) {
      const r = 2.5 + ease.outCubic(u) * 8, n = Math.ceil(r * TAU * 1.4), c = u < 0.35 ? C[7] : C[5];
      for (let i = 0; i < n; i++) tdot(p, Math.cos((i / n) * TAU) * r, Math.sin((i / n) * TAU) * r * 0.9, c, (1 - u) * 0.9);
    }
  }
}
