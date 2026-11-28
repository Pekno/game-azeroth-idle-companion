import { fit, burst, fly, flyV, smooth, seg, ease, clamp, WHITE } from "../../core/index.js";
import { CLAW, gash, gashes, drop } from "./_claws.js";
import { tdot } from "./_lib.js";

// A cat's or a bear's claws raking the one in front (Claw, Shred, Ravage; Rip and Rake's cut), read from the classic client's
// maulcasterbase.m2, laid at the striker's base: flat streaks of blood (bloodspurtsmall01) in front of him that appear in the first
// 70 ms and fade by half a second, with two spurts of tiny drops thrown forward from them. Here the streaks are three parallel claw
// gashes that run down and forward in 80 ms, white-hot at the head and cooling to dark blood, each a beat after the last, then a
// short flat splash and a spray of drops; `passes` 2 (Shred, Ravage) rakes a second set crossing the first. Origin: the striker's
// feet, facing right; `reach` is the distance of the claws from them.

const D = 0.85, G = 240;

export const meta = {
  name: "Claw strike",
  desc: "Claws raking in front of the striker: three gashes run down and forward and cool from white to dark blood, with a blood spray. `passes` 2 rakes a second, crossing set.",
  tags: ["classic", "druid", "feral", "claw", "rake", "shred", "ravage", "cat", "bear", "melee", "blood", "directional", "one-shot"],
  size: [88, 72],
  origin: [14, 50],
  duration: D,
  loop: false,
  fps: 30,
  bg: "dark",
  // reach: px from the feet to the middle of the claws; passes: 1 or 2 sets of three; palette: blood and a bone-white tip
  options: { palette: CLAW, reach: 26, passes: 1, seed: 5 },
};

export function draw(p, t, o) {
  const C = fit(o.palette, 8), R = o.reach, S = o.seed, passes = o.passes >= 2 ? 2 : 1;
  const cy = -16;

  for (let pass = 0; pass < passes; pass++) {
    const T0 = pass * 0.13, mirror = pass === 1;
    const ang = mirror ? 2.25 : 0.82, len = mirror ? 24 : 27, gap = 5;
    const set = gashes(R + (mirror ? 1 : 0), cy + (mirror ? 1 : 0), ang, len, 3, gap);
    set.forEach(([x0, y0, x1, y1], i) => {
      const u = t - T0 - 0.01 - i * 0.02;
      if (u < 0) return;
      const head = ease.outCubic(clamp(u / 0.085)), age = clamp(u / 0.6);
      gash(p, x0, y0, x1, y1, head, 0, age, C, 2.5);
      // the claw's tip glints at the head of the stroke
      if (u < 0.1) {
        const hx = x0 + (x1 - x0) * head, hy = y0 + (y1 - y0) * head;
        p.px(hx, hy, WHITE);
        p.glow(hx, hy, 6, C[5], 0.55 * (1 - u / 0.1));
      }
    });
    // light along the whole set while it runs
    if (t > T0 && t < T0 + 0.4) {
      const q = (t - T0) / 0.4;
      p.glow(R, cy + 3, 22, C[4], 0.35 * (1 - q) * (1 - q));
    }
    // the splash: short flat blood marks lying where the claws have passed, along the blow, thinning
    burst(5, S + pass * 7, (r, i) => {
      const t0 = T0 + 0.05 + r.range(0, 0.06), life = r.range(0.28, 0.45), u = (t - t0) / life;
      if (u < 0 || u > 1) return;
      const x = R - 6 + r.range(-3, 12), y = cy + r.range(-6, 10), L = Math.round(r.range(3, 7));
      for (let d = 0; d < L; d++) tdot(p, x + d, y, d === 0 ? C[5] : d < L - 1 ? C[4] : C[3], (1 - u) * (1 - u) * (1 - d / (L + 1)));
      tdot(p, x, y + 1, C[2], (1 - u) * 0.7);
    });
    // the spray of drops thrown forward off the claws, falling
    burst(18, S + 20 + pass * 9, (r, i) => {
      const t0 = T0 + 0.03 + r.range(0, 0.12), life = r.range(0.25, 0.5), u = t - t0;
      if (u < 0 || u > life) return;
      const a = r.range(-0.75, 0.6), sp = r.range(35, 105), vx = Math.cos(a) * sp, vy = Math.sin(a) * sp - 15;
      const [x, y] = fly(R - 4 + r.range(-6, 8), cy + r.range(-9, 9), vx, vy, u, G, 0.9), [wx, wy] = flyV(vx, vy, u, G, 0.9);
      drop(p, x, y, u / life, wx, wy, C, i % 6 === 0);
    });
  }
}
