import { fit, burst, seg, ease, TAU, WHITE } from "../../core/index.js";
import { ROOT } from "./_feral.js";
import { tdot } from "./_lib.js";

// What Feral Charge's second spell does to the foe it lands on (a slow that holds it), read from the classic client's own model
// (spells/slow_impact_base.m2, at the base of caster and target): spiky rings of light (shockwave1bgrey: a ring of short rays, additive,
// yellow #ffde00 -> violet #bd3bf9 -> #ae59fd) let off at the feet 14 times a second for the first third of a second, each swelling from 3
// to 18 px across 0.4 s, then the held state's streaks (tail_dust3: long streaks of dust, violet, 65 a second, sinking at 11 px/s) at the
// feet. This is the impact: the rings on the floor (squashed to the ground plane) and the streaks gathered in at the start. The held part is
// slow-root-loop.js. At the target's feet.

const D = 1.0;

export const meta = {
  name: "Slow root (impact)",
  desc: "A foe held fast: spiky rings of yellow-to-violet light burst out on the ground at its feet, violet streaks drawn in to the spot. At the feet.",
  tags: ["classic", "druid", "feral charge", "root", "slow", "snare", "hamstring", "ground", "impact", "one-shot"],
  size: [80, 40],
  origin: [40, 28],
  duration: D,
  loop: false,
  fps: 30,
  bg: "ground",
  // size: scale, palette: the client's violet (dark to a yellow-white hot step)
  options: { palette: ROOT, size: 1, seed: 14 },
};

const SY = 0.42;

export function draw(p, t, o) {
  const C = fit(o.palette, 8), k = o.size, S = o.seed;
  // the flash on the ground
  p.glow(0, 0, 16 * k, C[4], 0.4 * Math.exp(-t / 0.18));
  p.glow(0, 0, 7 * k, C[7], 0.5 * Math.exp(-t / 0.07));
  // the rings: four, 0.08 s apart, each spiky, yellow-hot at birth and violet as it spreads (the client lets off 14 a second for a third of a second)
  for (let i = 0; i < 4; i++) {
    const t0 = i * 0.08, u = (t - t0) / 0.5;
    if (u < 0 || u > 1) continue;
    const r = (3 + 15 * ease.outCubic(u)) * k, n = Math.ceil(r * TAU * 0.9), a = (1 - u * u) * 0.95;
    burst(n, S + i * 17, (R, j) => {
      const g = (j / n) * TAU + R.range(-0.05, 0.05), spike = R.next() < 0.5 ? 1 : 2.2 + R.range(0, 1.4);
      const c = u < 0.22 ? C[7] : u < 0.5 ? C[6] : C[4];
      for (let d = 0; d < spike; d += 0.5) tdot(p, Math.cos(g) * (r + d), Math.sin(g) * (r + d) * SY, d > 1.2 ? C[3] : c, a * (1 - d / (spike + 1)));
    });
    if (i < 2) {
      const n2 = Math.ceil(r * TAU * 1.2);
      for (let j = 0; j < n2; j++) { const g = (j / n2) * TAU; tdot(p, Math.cos(g) * r * 0.82, Math.sin(g) * r * 0.82 * SY, C[5], a * 0.5); }
    }
  }
  // streaks drawn in to the spot from the sides, low on the floor: long dashes, violet, brightening as they arrive
  burst(12, S + 90, (R) => {
    const t0 = R.range(0.05, 0.5), life = R.range(0.3, 0.45), u = (t - t0) / life;
    if (u < 0 || u > 1) return;
    const dir = R.next() < 0.5 ? -1 : 1, d0 = R.range(16, 30) * k, x = dir * d0 * (1 - ease.inQuad(u)), y = R.range(-5, 1) * k * (1 - u * 0.5);
    const L = (3 + 5 * (1 - u)) * k;
    for (let i = 0; i < L; i++) tdot(p, x + dir * i, y, i < 2 ? C[6] : C[4], Math.sin(Math.PI * u) * (1 - i / (L + 1)));
    p.light(x, y, C[4], 0.2 * Math.sin(Math.PI * u));
  });
  // motes lifting off as it ends
  burst(8, S + 50, (R) => {
    const t0 = 0.15 + R.range(0, 0.4), life = R.range(0.3, 0.5), u = (t - t0) / life;
    if (u < 0 || u > 1) return;
    const x = R.range(-9, 9) * k, y = -R.range(0, 4) - 10 * u * k;
    tdot(p, x, y, u < 0.5 ? C[6] : C[5], Math.sin(Math.PI * u));
  });
}
