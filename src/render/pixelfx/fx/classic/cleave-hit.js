import { fit, burst, fly, flyV, seg, ease, TAU, WHITE } from "../../core/index.js";
import { tdot } from "./_lib.js";
import { CLEAVE } from "./_warrior-area.js";

// Cleave landing on a chest, read from the classic client's own impact (spells/cleave_impact_chest.m2): a shockringcrescent ring (a thin
// bright ring, brightest on its two sides) swells out of the chest, flare sparks (white going to #c2f300 and #8bf700, a pixel and a
// half, 30 a second for a third of a second, 47 px/s, all round) are shot out, and a yellow_glow3a glow (white, 3 to 7 px across)
// flashes and dies in 0.2 s.
// On purpose: the ring is drawn brightest on its sides and the sparks are streaks with a heart; a short white flash is added on the
// first frames so it reads as a hit.

const D = 0.5;

export const meta = {
  name: "Cleave hit",
  desc: "A cleaving blow on a chest: a thin lime ring swells out of it, bright on its sides, a white flash, lime sparks shot out all round.",
  tags: ["classic", "warrior", "cleave", "impact", "hit", "ring", "green", "physical", "one-shot"],
  size: [60, 52],
  origin: [30, 28],
  duration: D,
  loop: false,
  fps: 30,
  bg: "dark",
  // palette: the client's yellow-green by default; size: scale
  options: { palette: CLEAVE, size: 1, seed: 62 },
};

export function draw(p, t, o) {
  const C = fit(o.palette, 8), z = o.size;
  // the flash
  const f = Math.exp(-t / 0.07);
  p.glow(0, 0, 16 * z, C[5], 0.8 * f);
  p.glow(0, 0, 7 * z, WHITE, 0.6 * f);
  if (t < 0.06) {
    p.circle(0, 0, (4 * (1 - t / 0.06) + 1) * z, C[7]);
    p.circle(0, 0, 2 * z, WHITE);
  }
  // the ring: wide and thin, brighter at its two sides, swelling fast and slowing
  const u = seg(t, 0, 0.3);
  if (u > 0 && u < 1) {
    const rx = (3 + ease.outCubic(u) * 14) * z, ry = rx * 0.82, a = (1 - u) ** 1.2, n = Math.ceil(rx * 7);
    for (let i = 0; i < n; i++) {
      const g = (i / n) * TAU, side = Math.abs(Math.cos(g)), c = side > 0.8 ? C[7] : side > 0.45 ? C[6] : C[5];
      tdot(p, Math.cos(g) * rx, Math.sin(g) * ry, c, a * (0.35 + 0.65 * side));
      if (side > 0.7) tdot(p, Math.cos(g) * (rx - 1), Math.sin(g) * (ry - 1), C[5], a * 0.6);
    }
    p.glowRing(0, 0, rx, 5, C[4], 0.3 * a);
  }
  // the sparks
  burst(22, o.seed, (R) => {
    const tb = R.range(0.02, 0.17), life = R.range(0.2, 0.34), v = t - tb;
    if (v < 0 || v > life) return;
    const g = R.range(0, TAU), sp = R.range(50, 130) * z, vx = Math.cos(g) * sp, vy = Math.sin(g) * sp;
    const [x, y] = fly(0, 0, vx, vy, v, 120, 3), [wx, wy] = flyV(vx, vy, v, 120, 3), s = Math.hypot(wx, wy) || 1, L = Math.min(3.5, s / 24), q = v / life;
    p.line(x, y, x - (wx / s) * L, y - (wy / s) * L, (c) => (c < 0.35 ? WHITE : q < 0.5 ? C[6] : C[5]), 1 - q * q);
    p.light(x, y, C[5], 0.3 * (1 - q));
  });
}
