import { fit, cycle, WHITE, rand } from "../../core/index.js";
import { SCHOOL } from "./_lib.js";

const D = 0.4;

export const meta = {
  name: "Bullet",
  desc: "A gun's shot in flight, game scale: a white-hot slug with a short tracer burning behind it, white to gold to red, shedding a few sparks.",
  tags: ["classic", "projectile", "bullet", "gun", "hunter", "dwarf", "shot", "directional", "loop"],
  size: [40, 16],
  origin: [32, 8],
  duration: D,
  loop: true,
  fps: 30,
  bg: "dark",
  // origin = the slug's nose, flying right
  options: { palette: SCHOOL.fire, length: 15, seed: 4 },
};

export function draw(p, t, o) {
  const C = fit(o.palette, 8), L = o.length, S = o.seed, f = Math.floor(t * 30 + 1e-6);
  // the tracer: a tapering band of burning gas, hot near the slug, its tail cooling to red and breaking into dashes
  for (let d = 4; d <= L + 4; d++) {
    const u = (d - 4) / L, x = -d;
    if (u > 0.55 && rand(d, f, S) < (u - 0.55) * 1.7) continue;
    const c = u < 0.15 ? WHITE : u < 0.3 ? C[7] : u < 0.5 ? C[6] : u < 0.72 ? C[5] : u < 0.88 ? C[4] : C[3];
    p.px(x, 0, c);
    if (u < 0.5) {
      p.px(x, -1, u < 0.2 ? C[6] : C[5]);
      p.px(x, 1, u < 0.2 ? C[5] : C[4]);
    }
    if (u < 0.2) (p.px(x, -2, C[4]), p.px(x, 2, C[3]));
  }
  p.glowLine(-3, 0, -L, 0, 4, C[5], 0.3);
  // sparks of burning powder shed off the tail, dropping as they cool
  cycle(t, D, 5, S + 1, (g) => g.range(0.1, 0.2), (age, life, R) => {
    const q = age / life, x = -R.range(5, L * 0.8) - age * 40, y = R.range(-1, 1) + age * age * 90 * (R.chance(0.5) ? 1 : -0.4) + R.range(-0.5, 0.5) * age * 20;
    p.px(x, y, q < 0.4 ? C[7] : q < 0.75 ? C[5] : C[3]);
    p.light(x, y, C[5], 0.25 * (1 - q));
  });
  // the slug: a small white-hot round in a pale rim, its nose a point of light
  p.px(-1, -1, C[6]);
  p.px(-2, -1, C[6]);
  p.px(-1, 1, C[5]);
  p.px(-2, 1, C[5]);
  for (let x = -3; x <= 0; x++) p.px(x, 0, WHITE);
  p.px(-3, -1, C[5]);
  p.glow(-1, 0, 11, C[5], 0.5);
  p.glow(-1, 0, 4, WHITE, 0.5);
}
