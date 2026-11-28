import { fit, burst, fly, flyV, smooth, ease, clamp, sparkle, WHITE } from "../../core/index.js";
import { STEEL, PHYS, crescent, ellipsePt } from "./_blows.js";

export const meta = {
  name: "Slash",
  desc: "A melee blow's smear in front of the striker: a thin steel crescent that whips down and dissolves; heavy adds a bigger arc edged in the school's colors, an echo arc and motes.",
  tags: ["classic", "melee", "slash", "swing", "auto-attack", "warrior", "rogue", "directional", "one-shot"],
  size: [52, 48],
  origin: [12, 38],
  duration: 0.56,
  loop: false,
  fps: 30,
  bg: "dark",
  // heavy false: the plain swing, always steel (palette ignored). heavy true: an ability, edged in `palette`
  options: { palette: PHYS, heavy: false, seed: 7 },
};

// the swing's ellipse: behind the fighter's shoulder to in front of his belt
const A = { cx: 2, cy: -15, R: 16, sy: 0.62, rot: -0.5 };
const A0 = -1.4, A1 = 1.15;

function swing(p, s, t0, sweep, hold, trail, W, ramp, t, dither) {
  const u = t - t0;
  if (u < 0) return;
  const span = A1 - A0, head = ease.outCubic(clamp(u / sweep)), tail = smooth(sweep + hold, sweep + hold + trail, u);
  const age = clamp(u / (sweep + hold + trail));
  if (tail < 1) crescent(p, s, A0 + span * tail, span * (head - tail), W * (1 - tail * 0.5), ramp, age, dither);
  return { head, tail, u };
}

export function draw(p, t, o) {
  const heavy = !!o.heavy, S = o.seed;
  if (!heavy) {
    const C = fit(STEEL, 8), sweep = 0.075, hold = 0.03, trail = 0.15;
    const k = swing(p, A, 0, sweep, hold, trail, 4.6, C, t, true);
    if (!k) return;
    // a point of light at the leading edge as it arrives
    const [tx, ty] = ellipsePt(A, A.R - 1, A0 + (A1 - A0) * k.head);
    if (k.u < sweep + 0.04) {
      p.px(tx, ty, WHITE);
      p.glow(tx, ty, 9, C[5], 0.45 * (1 - k.u / (sweep + 0.04)));
    }
    return;
  }
  const C = fit(o.palette, 8), W = fit(STEEL, 8);
  // the ability's smear: bigger, white at the heart of the rim, the school's colors through the body
  const B = { cx: 2, cy: -16, R: 20, sy: 0.62, rot: -0.5 };
  const E = { cx: 2, cy: -15, R: 15.5, sy: 0.62, rot: -0.5 };
  const sweep = 0.07, hold = 0.06, trail = 0.3;
  const k = swing(p, B, 0, sweep, hold, trail, 5.6, C, t, true);
  // the echo: a thinner arc inside it, a beat behind, in the school's darker steps
  const e = swing(p, E, 0.035, sweep, hold * 0.5, trail * 0.85, 3, C.slice(0, 7), t, true);
  if (!k) return;
  const [tx, ty] = ellipsePt(B, B.R - 2, A0 + (A1 - A0) * k.head);
  if (k.u < sweep + 0.1) {
    sparkle(p, tx, ty, 2 * (1 - k.u / (sweep + 0.1)) + 1, C[7], C[5], 0.5);
    p.glow(tx, ty, 14, C[5], 0.6 * (1 - k.u / (sweep + 0.1)));
  }
  // light riding the swing
  if (t < 0.3) {
    const [lx, ly] = ellipsePt(B, B.R - 3, A0 + (A1 - A0) * ease.outExpo(clamp(t / sweep)));
    p.glow(lx, ly, 17, C[4], 0.4 * (1 - t / 0.3));
  }
  // motes flung off the edge as it stops, falling away
  const u = t - sweep * 0.8;
  if (u > 0)
    burst(9, S, (R, i) => {
      const life = R.range(0.18, 0.36);
      if (u > life) return;
      const a = A0 + (A1 - A0) * R.range(0.5, 1), [x0, y0] = ellipsePt(B, B.R - 1, a);
      const ox = x0 - B.cx, oy = y0 - B.cy, l = Math.hypot(ox, oy) || 1, sp = R.range(40, 110);
      const [x, y] = fly(x0, y0, (ox / l) * sp, (oy / l) * sp, u, 160, 3), q = u / life;
      p.dot(x, y, q < 0.35 ? C[7] : q < 0.7 ? C[6] : C[5], 1 - q * q);
      if (q < 0.5) p.light(x, y, C[5], 0.3 * (1 - q * 2));
    });
}
