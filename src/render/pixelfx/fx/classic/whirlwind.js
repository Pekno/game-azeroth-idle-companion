import { fit, burst, fly, smooth, seg, ease, TAU, WHITE } from "../../core/index.js";
import { STEEL } from "./_blows.js";
import { floorRing } from "./_lib.js";

const D = 0.5, TURNS = 2.3, SPIN = 0.4;

export const meta = {
  name: "Whirlwind",
  desc: "A fighter spinning: a steel smear races round him at waist height on a flat ring, far half behind him and near half in front, a thinner second blade above, glints flung off.",
  tags: ["classic", "melee", "whirlwind", "warrior", "spin", "aoe", "steel", "one-shot"],
  size: [56, 40],
  origin: [28, 32],
  duration: D,
  loop: false,
  fps: 30,
  bg: "ground",
  // origin = the striker's feet. palette: steel by default; h: his height
  options: { palette: STEEL, h: 28, seed: 8 },
};

// one blade: a smear on a flat ring at height y0, head angle a, tail span s radians, thickness W at the head. Shaded
// per pixel in the ring's own space, so the band stays whole where the ring turns steep at its sides
function blade(p, C, y0, rx, ry, a, span, W, back, alpha) {
  if (alpha <= 0.02) return;
  p.shade(-rx - 4, y0 - ry - 4, rx + 4, y0 + ry + 4, (x, y, out) => {
    const ux = x / rx, uy = (y - y0) / ry, rho = Math.hypot(ux, uy);
    if (Math.abs(rho - 1) > 0.7 || (uy < 0) !== back) return;
    let u = (a - Math.atan2(uy, ux)) % TAU;
    if (u < 0) u += TAU;
    u /= span;
    if (u > 1) return;
    const th = W * Math.pow(1 - u, 0.6), w = (th * 0.5) / (ry * 1.7), d = rho - 1;
    if (th < 0.6 || Math.abs(d) > w) return;
    const rim = back ? d > w * 0.3 : d < -w * 0.3;
    let i = rim && u < 0.55 ? 7 : u < 0.15 ? 6 : u < 0.4 ? 5 : u < 0.7 ? 4 : 3;
    if (back) i -= 1;
    out.c = C[i];
    out.a = Math.min(1, (1 - u) * 1.7) * alpha * (back ? 0.8 : 1);
  });
}

function state(t) {
  // it spins up in a flash and slows as it ends
  const q = seg(t, 0, SPIN), a = -0.4 + TAU * TURNS * ease.outCubic(q);
  const env = smooth(0, 0.04, t) * (1 - smooth(D - 0.16, D - 0.01, t));
  return { a, env, span: 3.4 + 1.4 * (1 - q) };
}

export function drawBack(p, t, o) {
  const C = fit(o.palette, 8), h = o.h, { a, env, span } = state(t);
  floorRing(p, 0, 0, 12, 0.3, C[3], 0.35 * env, true);
  blade(p, C, -h * 0.57, 14, 5, a, span, 4, true, env);
  blade(p, C, -h * 0.7, 12, 4.2, a + 2.6, span * 0.7, 2.2, true, env);
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8), h = o.h, { a, env, span } = state(t);
  floorRing(p, 0, 0, 12, 0.3, C[4], 0.45 * env, false);
  blade(p, C, -h * 0.57, 14, 5, a, span, 4, false, env);
  blade(p, C, -h * 0.7, 12, 4.2, a + 2.6, span * 0.7, 2.2, false, env);
  // the head of the main blade catches the light as it passes in front
  if (env > 0.05 && Math.sin(a) > 0) {
    const x = Math.cos(a) * 14, y = -h * 0.57 + Math.sin(a) * 5;
    p.px(x, y, WHITE);
    p.glow(x, y, 7, C[5], 0.4 * env);
  }
  // glints thrown off tangent to the ring, falling
  burst(7, o.seed, (R) => {
    const t0 = R.range(0.02, 0.34), life = R.range(0.12, 0.22), u = t - t0;
    if (u < 0 || u > life) return;
    const g = R.range(0, TAU), sp = R.range(60, 120), q = u / life;
    const [x, y] = fly(Math.cos(g) * 14, -h * 0.57 + Math.sin(g) * 5, -Math.sin(g) * sp, Math.cos(g) * sp * 0.4 - 20, u, 220, 2);
    p.dot(x, y, q < 0.4 ? WHITE : C[6], 1 - q * q);
    p.light(x, y, C[5], 0.25 * (1 - q));
  });
  p.glow(0, -h * 0.5, 20, C[4], 0.1 * env);
}
