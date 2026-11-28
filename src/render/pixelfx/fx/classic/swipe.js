import { fit, burst, fly, flyV, ease, clamp, seg, WHITE } from "../../core/index.js";
import { CLAW, drop } from "./_claws.js";
import { crescent, ellipsePt } from "./_blows.js";
import { tdot } from "./_lib.js";

// A bear's wide swing of both paws, for everything in front of it (Swipe; Rip's tearing cut uses the narrow form), read from the classic
// client's swipecaster.m2, laid at the striker's base: two broad streaks of blood (bloodspurtsmall01) spread across four yards in front
// of him, appearing in an instant and fading by 1.5 s, with the bloodyexplosion's red spray where it lands. Here it is three claw arcs
// sweeping round in front of the striker in 90 ms (a long one and two shorter ones inside it, a beat apart, so three paws' claws read), each
// white-hot at the rim and dark blood behind, a spray of drops thrown off its edge. `wide` false (Rip) is the single paw: a smaller pair
// of arcs. Origin: the striker's feet, facing right; `reach` is the arc's middle's distance from them.

const D = 0.85, G = 250;

export const meta = {
  name: "Swipe",
  desc: "A bear's wide double swing: three claw arcs sweep round in front of the striker, white at the rim and dark blood behind, flinging drops. `wide` false is the one-paw cut.",
  tags: ["classic", "druid", "feral", "swipe", "rip", "bear", "claw", "arc", "aoe", "blood", "directional", "one-shot"],
  size: [96, 96],
  origin: [20, 54],
  duration: D,
  loop: false,
  fps: 30,
  bg: "dark",
  // reach: px from the feet to the arc's middle; wide: the bear's sweep over several enemies (true) or one paw's cut (false)
  options: { palette: CLAW, reach: 22, wide: true, seed: 8 },
};

const A0 = -1.65, A1 = 1.25;

export function draw(p, t, o) {
  const C = fit(o.palette, 8), S = o.seed, wide = o.wide !== false, X = o.reach;
  const R0 = wide ? 29 : 20, sy = wide ? 0.74 : 0.7, rot = -0.32;
  const arcs = wide
    ? [{ R: R0, W: 6.4, d: 0, sw: 0.085 }, { R: R0 - 5.5, W: 4.2, d: 0.025, sw: 0.085 }, { R: R0 - 10.5, W: 3.4, d: 0.05, sw: 0.085 }]
    : [{ R: R0, W: 4.6, d: 0, sw: 0.075 }, { R: R0 - 4.5, W: 3, d: 0.03, sw: 0.075 }];
  const cx = X - R0 * 0.55, cy = -15;

  let lead = null;
  arcs.forEach((a, i) => {
    const u = t - a.d;
    if (u < 0) return;
    const E = { cx: cx, cy: cy + i * 0.6, R: a.R, sy, rot };
    const span = A1 - A0, head = ease.outCubic(clamp(u / a.sw)), tail = ease.inQuad(clamp((u - a.sw - 0.1) / 0.32));
    const age = clamp(u / 0.45);
    if (tail < 1) crescent(p, E, A0 + span * tail, span * (head - tail), a.W * (1 - tail * 0.5), C, age, true);
    if (i === 0) lead = { E, head, u };
  });
  if (!lead) return;

  // the spark of the claw tips riding the leading edge, and the light behind it
  const [hx, hy] = ellipsePt(lead.E, lead.E.R - 2, A0 + (A1 - A0) * lead.head);
  if (lead.u > 0.008 && lead.u < 0.16) {
    p.px(hx, hy, WHITE);
    p.glow(hx, hy, 12, C[5], 0.6 * (1 - lead.u / 0.16));
  }
  if (t > 0.012 && t < 0.35) {
    const [lx, ly] = ellipsePt(lead.E, lead.E.R - 4, A0 + (A1 - A0) * ease.outExpo(clamp(t / 0.1)));
    p.glow(lx, ly, 22, C[4], 0.4 * (1 - t / 0.35));
  }

  // the drops flung off the rim as the arc passes, outward and falling
  const n = wide ? 26 : 16;
  burst(n, S, (r, i) => {
    const f = r.range(0.25, 1), life = r.range(0.25, 0.5), t0 = 0.085 * f * 0.9 + r.range(0, 0.04), u = t - t0;
    if (u < 0 || u > life) return;
    const g = A0 + (A1 - A0) * f, [x0, y0] = ellipsePt(lead.E, lead.E.R - r.range(0, 7), g);
    const ox = x0 - cx, oy = y0 - cy, l = Math.hypot(ox, oy) || 1, sp = r.range(30, 105);
    const vx = (ox / l) * sp + 20, vy = (oy / l) * sp - 12;
    const [x, y] = fly(x0, y0, vx, vy, u, G, 0.8), [wx, wy] = flyV(vx, vy, u, G, 0.8);
    drop(p, x, y, u / life, wx, wy, C, i % 7 === 0);
  });

  // a splatter laid down where the arc ends, flat streaks fading (the client's two streaks)
  burst(wide ? 4 : 2, S + 31, (r) => {
    const t0 = 0.09 + r.range(0, 0.05), life = r.range(0.35, 0.5), u = (t - t0) / life;
    if (u < 0 || u > 1) return;
    const [x0, y0] = ellipsePt(lead.E, lead.E.R - 3, A0 + (A1 - A0) * r.range(0.7, 1)), L = Math.round(r.range(4, 9));
    for (let d = 0; d < L; d++) tdot(p, x0 + d - 1, y0, d === 0 ? C[5] : d < L - 1 ? C[4] : C[3], (1 - u) * (1 - u) * (1 - d / (L + 1)));
  });
}
