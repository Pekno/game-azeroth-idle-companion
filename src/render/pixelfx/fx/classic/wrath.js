import { fit, cycle, fly, TAU, WHITE } from "../../core/index.js";
import { tdot } from "./_lib.js";
import { WRATH, zap, soft, starflash } from "./_balance.js";

// Wrath in flight, read from the classic client's own missile (spells/wrath_missile.m2, 20 yd/s): a crackling ball of yellow-green
// lightning (lightningball_green, a spiky starburst) in a green glow, seven short bolts of lightning (lightning_green) flickering
// on and off round it on bones that turn 100 to 560° in 70 to 130 ms, and three ribbons of lightning (2 to 2.7 px wide, 50 edges a
// second) left behind three bones that circle the ball, a turn every 0.3 to 0.43 s: together a helix of green lightning streaming
// behind it. Changes on purpose: the helix's turns are whole numbers a second so it loops, the ribbons are drawn thinner and shorter.

const D = 1;

export const meta = {
  name: "Wrath",
  desc: "A Wrath bolt flying right, head at the origin: a crackling yellow-green lightning ball, short bolts flickering round it, three ribbons of lightning braided behind it.",
  tags: ["classic", "nature", "wrath", "druid", "projectile", "bolt", "missile", "lightning", "directional", "loop"],
  size: [68, 36],
  origin: [52, 18],
  duration: D,
  loop: true,
  fps: 30,
  bg: "dark",
  // speed: how fast the ribbons stream back (px/s); size: the ball's scale
  options: { palette: WRATH, speed: 150, size: 1, seed: 6 },
};

// The model's mesh alpha (the lightning bolts flicker): on 0 to 134 ms, 234 to 467, 500 to 534, 600 to 934, 967 to 1000.
const ON = [[0, 0.134], [0.234, 0.467], [0.5, 0.534], [0.6, 0.934], [0.967, 1]];
const lit = (t) => ON.some(([a, b]) => t >= a && t < b);

export function draw(p, t, o) {
  const C = fit(o.palette, 8), S = o.seed, V = o.speed, z = o.size, f = Math.floor(t * 20);

  // the ribbons: three helices left behind bones circling the ball (3, 2 and 3 turns a loop), their head at the ball, a jagged centre
  const turns = [3, 2, 3], amp = [4.6, 5.2, 4];
  const strands = [];
  for (let i = 0; i < 3; i++) {
    const L = 36 + i * 3, N = 18, pts = [[0, Math.sin((t / D) * turns[i] * TAU + i * 2.1) * amp[i] * z]];
    for (let k = 1; k <= N; k++) {
      const u = k / N, age = u * (L / V);
      const ph = ((t - age) / D) * turns[i] * TAU + i * 2.1;
      const jit = (((k * 7 + i * 3 + f) % 5) - 2) * 0.35;
      pts.push([-u * L, Math.sin(ph) * amp[i] * z * (1 - u * 0.25) + jit]);
    }
    strands.push(pts);
  }
  // all the green first, then the white-hot cores over them
  for (const pts of strands)
    for (let k = 1; k < pts.length; k++) {
      const u = k / (pts.length - 1), a = (1 - u) ** 1.3;
      soft(p, pts[k - 1][0], pts[k - 1][1], pts[k][0], pts[k][1], C[4], a * 0.85, u < 0.6 ? 1 : 0);
      if (k % 3 === 0) p.light(pts[k][0], pts[k][1], C[4], 0.28 * a);
    }
  for (const pts of strands)
    for (let k = 1; k < pts.length; k++) {
      const u = k / (pts.length - 1), a = (1 - u) ** 1.3;
      soft(p, pts[k - 1][0], pts[k - 1][1], pts[k][0], pts[k][1], u < 0.5 ? WHITE : C[6], a);
    }

  // sparks of lightning shed behind, fading as they fall back
  cycle(t, D, 14, S + 1, (g) => g.range(0.2, 0.35), (age, life, R) => {
    const q = age / life, a = R.range(0, TAU), sp = R.range(10, 24);
    const [x, y] = fly(-3, 0, -V * 0.7 + Math.cos(a) * sp * 0.4, Math.sin(a) * sp, age, 0, 1);
    tdot(p, x, y, q < 0.3 ? WHITE : C[5], 1 - q);
  });

  // the glow: a wide green pool, a tight bright heart
  p.glow(0, 0, 15 * z, C[3], 0.5);
  p.glow(0, 0, 7 * z, C[5], 0.5);

  // the seven short bolts round the ball, flickering with the model's alpha, each thrown to a new angle every time it lights
  if (lit(t)) {
    const on = ON.findIndex(([a, b]) => t >= a && t < b);
    for (let i = 0; i < 7; i++) {
      const a = (((i * 0.8 + on * 1.9 + Math.floor(t * 12) * 0.6) % 7) / 7) * TAU, r0 = 2.2 * z, r1 = (5 + (i % 3) * 1.2) * z;
      zap(p, Math.cos(a) * r0, Math.sin(a) * r0, Math.cos(a) * r1, Math.sin(a) * r1, S + i, t, { n: 3, jag: 1.4, c: C[5], a: 0.9, pin: false });
    }
  }

  // the ball: a spiky starburst turning slowly, white-hot heart
  starflash(p, 0, 0, 5.2 * z, C, 1, (t / D) * TAU * 0.5);
  p.circle(0, 0, 1.6 * z, C[6]);
  p.px(0, 0, WHITE);
}
