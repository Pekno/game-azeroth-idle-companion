import { fit, hex, burst, fly, flyV, seg, ease, TAU, WHITE, sparkle } from "../../core/index.js";
import { PHYS, ray, diamond } from "./_blows.js";
import { SCHOOL, tdot, puff } from "./_lib.js";

export const meta = {
  name: "Shot hit",
  desc: "An arrow or bullet landing: a small thud spark with a short ray thrown back along the shot, a dust puff and splinters; burst adds a small ring and motes in the palette.",
  tags: ["classic", "projectile", "impact", "hit", "arrow", "bullet", "hunter", "shot", "one-shot"],
  size: [40, 52],
  origin: [20, 18],
  duration: 0.36,
  loop: false,
  fps: 30,
  bg: "dark",
  // origin = the struck point (the shot comes from the left). burst 1: an ability shot, a small school burst in `palette`
  options: { palette: SCHOOL.arcane, burst: 0, splinters: ["#6e4422", "#a8723c", "#d8a868"], seed: 6 },
};

export function draw(p, t, o) {
  const C = fit(PHYS, 8), S = o.seed, W = o.splinters.map(hex), ab = o.burst > 0;
  // the thud: a tiny white diamond for two frames, a short ray thrown back along the shot, a stub above and below
  const f = t / 0.033;
  if (f < 1.5) {
    ray(p, 0, 0, Math.PI, 8, 1.3, C);
    ray(p, 0, 0, -Math.PI / 2, 3.5, 1, C);
    ray(p, 0, 0, Math.PI / 2, 3, 1, C);
    diamond(p, 0, 0, 1, C);
  } else if (f < 2.5) {
    ray(p, 0, 0, Math.PI, 10, 0.7, C, 0.2);
    p.px(0, 0, WHITE);
  } else if (f < 3.5) {
    p.px(-1, 0, C[5]);
  }
  const pop = Math.exp(-t / 0.04);
  p.glow(0, 0, 9, C[5], 0.45 * pop);
  // a puff of dust off the body
  const u = seg(t, 0, 0.22);
  if (u > 0 && u < 1) puff(p, -1 + u * 1.5, -u * 1.5, 1.4 + u * 2.4, hex("#8c7e6e"), hex("#c8bba8"), 0.5 * (1 - u));
  // splinters kicked back and up, tumbling down
  burst(3, S, (R, i) => {
    const life = R.range(0.18, 0.3);
    if (t > life) return;
    const a = Math.PI + R.range(-0.9, 0.6) - 0.5, sp = R.range(40, 90);
    const vx = Math.cos(a) * sp, vy = Math.sin(a) * sp;
    const [x, y] = fly(0, 0, vx, vy, t, 330, 1.5), [wx, wy] = flyV(vx, vy, t, 330, 1.5), v = Math.hypot(wx, wy) || 1, L = Math.min(2.5, v / 35), q = t / life;
    p.line(x, y, x - (wx / v) * L, y - (wy / v) * L, (w) => (w < 0.5 ? W[2] : W[1]), 1 - q * q);
  });
  if (!ab) return;
  // the ability's burst: a small school ring and a few motes thrown out
  const H = fit(o.palette, 8), r = seg(t, 0, 0.16);
  if (r > 0 && r < 1) {
    const rr = 2 + ease.outCubic(r) * 6, n = Math.ceil(rr * TAU * 1.4);
    for (let i = 0; i < n; i++) tdot(p, Math.cos((i / n) * TAU) * rr, Math.sin((i / n) * TAU) * rr * 0.9, r < 0.4 ? H[7] : H[5], (1 - r) * 0.9);
  }
  p.glow(0, 0, 13, H[5], 0.5 * Math.exp(-t / 0.07));
  if (t < 0.07) sparkle(p, 0, 0, 3 * (1 - t / 0.07) + 1, H[6], H[5], 0.4);
  burst(5, S + 4, (R) => {
    const life = R.range(0.14, 0.28);
    if (t > life) return;
    const a = R.range(0, TAU), sp = R.range(30, 65), [x, y] = fly(0, 0, Math.cos(a) * sp, Math.sin(a) * sp, t, 120, 2.5), q = t / life;
    p.dot(x, y, q < 0.4 ? H[7] : H[5], 1 - q * q);
    p.light(x, y, H[5], 0.25 * (1 - q));
  });
}
