import { fit, rng, TAU, WHITE } from "../../core/index.js";
import { ZAP, knot, softLine } from "./_zap.js";

// The shaman's Lightning Bolt in flight, read from the classic client's own missile (spells/lightningbolt_missile.m2, 20 yd/s): a
// crackling ball (the lightningball sprite: a white heart with violet-blue arcs, about 0.6 yd across) in a blue glow, its zap1 sprites
// (forked white-blue strips) flicking round it, every 70 to 130 ms at a new angle, the whole mesh dropping out for a moment a few times
// a second; and three white ribbons (zap1b, 2 to 2.7 px wide) that spin round the flight's axis, each on a bone that turns once in
// 0.30, 0.40 and 0.43 s on a parent that tips, so three trails of lightning wind round the missile as a corkscrew.
// On purpose: the corkscrew turns three times a second (a loop with no seam), its radius is 3 to 4 px (the client's 0.3 yd), and the
// trails are jagged lines; the director moves the loop and cuts what trails behind the hand it left.
// The owner, 2026-11-25 ("the projectile's trail should be smaller"): the three ribbons are half as long (a 15 to 20 px tail, 2.4 to 3 px wide).

const D = 1.0;

export const meta = {
  name: "Lightning missile",
  desc: "A Lightning Bolt flying right, head at the origin: a crackling ball in a glow, forked zaps flicking round it, three white ribbons winding round its path.",
  tags: ["classic", "lightning", "storm", "shaman", "lightning bolt", "projectile", "bolt", "missile", "directional", "loop"],
  size: [100, 36],
  origin: [84, 18],
  duration: D,
  loop: true,
  fps: 30,
  bg: "dark",
  // speed: how fast the trail falls behind (px/s); size: the ball's scale
  options: { palette: ZAP, speed: 120, size: 1, seed: 5 },
};

// the model's mesh dropouts (ms)
const OFF = [[134, 234], [467, 500], [534, 600], [934, 967]];

export function draw(p, t, o) {
  const C = fit(o.palette, 8), S = o.seed, V = o.speed, z = o.size, tick = Math.floor(t * 15) % 15;
  const dark = OFF.some(([a, b]) => t * 1000 >= a && t * 1000 < b), k = dark ? 0.45 : 1;

  // the three ribbons: helices behind the head (the head's own turn adds to the age it has been running)
  const spec = [
    { n: 3, ph: 0.3, r: 2.4, life: 0.12 },
    { n: -3, ph: 2.5, r: 2.7, life: 0.14 },
    { n: 2, ph: 4.4, r: 3, life: 0.16 },
  ];
  spec.forEach((s, i) => {
    let prev = null;
    const N = 14;
    for (let j = 0; j <= N; j++) {
      const q = j / N, age = q * s.life, ph = s.ph + (TAU * s.n * (t - age)) / D;
      const R = rng(S + i, tick, j), jit = j > 0 ? R.range(-0.6, 0.6) : 0;
      const x = -age * V - (j > 0 ? R.range(0, 0.8) : 0), y = Math.sin(ph) * s.r * z * Math.min(1, 0.4 + q * 2) + jit, back = Math.cos(ph) < 0;
      if (prev) {
        const a = (1 - q) ** 1.1 * (back ? 0.65 : 1) * (0.5 + 0.5 * k);
        p.glowLine(prev[0], prev[1], x, y, 1.6, C[3], 0.35 * a);
        softLine(p, prev[0], prev[1], x, y, q < 0.15 ? WHITE : q < 0.5 ? C[5] : C[4], Math.min(1, a * 1.3));
        if (q < 0.5) softLine(p, prev[0], prev[1] + 1, x, y + 1, C[3], a * 0.8);
        if (j % 3 === 0) p.light(x, y, C[4], 0.22 * a);
      }
      prev = [x, y];
    }
  });

  // the glow round the ball
  p.glow(0, 0, 14 * z, C[3], 0.4 * k + 0.12);
  p.glow(0, 0, 6 * z, C[5], 0.35 * k + 0.1);

  // the ball: a knot of crackle, a white heart
  knot(p, 0, 0, 5.2 * z, tick, S + 9, C, { n: 7, k, glow: 0.22, heart: 1.15 });
}
