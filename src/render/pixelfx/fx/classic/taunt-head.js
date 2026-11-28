import { fit, hex, seg, smooth, ease, mix, WHITE } from "../../core/index.js";
import { tdot } from "./_lib.js";
import { RAGE } from "./_blows.js";

// A taunt, read from the classic client's own model (spells/taunt_head.m2, played on the head of the caster and again on the head of the
// target, 1.6 s, while the caster roars): three small red spikes (white8x8 and a gradient, tinted #dd0000 and #ff1200, additive) fan up
// from the head, straight up and 45 degrees to each side. They pop from nothing in 0.13 s stretched to 1.58 x tall, squash to 0.86 x by
// 0.27 s, settle to 1.04 and 1 by 0.63 s (the tips swell 1.3 to 1.9 x for the first 0.27 s), and hold to 1.6 s.
// Here: the same fan over the head, drawn 2.4 x the client's size (they are 3.7 px at 12 px a yard), red with a pale hot core, a red
// flash and a ring of glow at the pop, held, and faded out in the last 0.2 s where the client's model just ends. The existing taunt.js
// (a white flash, two rings and anger lines on the monster, 0.4 s) is not what the client plays.

const D = 1.65;

export const meta = {
  name: "Taunt (head)",
  desc: "A taunt over a head: three red spikes pop up in a fan, stretching and settling with a red flash, held for a second and a half. Played on the taunter and on the taunted.",
  tags: ["classic", "warrior", "taunt", "provoke", "threat", "spikes", "head", "debuff", "character", "one-shot"],
  size: [40, 80],
  origin: [20, 70],
  duration: D,
  loop: false,
  fps: 30,
  bg: "ground",
  actor: 2,
  // h: the body's height (px); palette: anger red to white
  options: { palette: RAGE, h: 28, seed: 9 },
};

/** The client's pop of a spike: 0 to 1.58 x long in 0.13 s, 0.86 at 0.27, 1.04 at 0.43, 1 at 0.63. */
function stretch(t) {
  if (t < 0.134) return 1.58 * ease.outQuad(seg(t, 0, 0.134));
  if (t < 0.267) return 1.58 - 0.72 * seg(t, 0.134, 0.267);
  if (t < 0.434) return 0.86 + 0.18 * seg(t, 0.267, 0.434);
  return 1.04 - 0.04 * smooth(0.434, 0.634, t);
}

/** One spike from (x, y) pointing along angle `a` (0 = up), `L` long, 2.2 px wide at the base: red, a pale core, a white-hot base. */
function spike(p, x, y, a, L, C, alpha) {
  if (L < 0.8 || alpha <= 0.02) return;
  const sx = Math.sin(a), sy = -Math.cos(a), px = -sy, py = sx, n = Math.ceil(L * 1.5);
  for (let i = 0; i <= n; i++) {
    const u = i / n, w = (1 - u) * 1.15 + 0.3, cx = x + sx * L * u, cy = y + sy * L * u;
    const c = u < 0.2 ? C[6] : u < 0.6 ? C[5] : C[4];
    tdot(p, cx, cy, u < 0.5 ? mix(C[3], c, 0.8) : c, alpha);
    for (let k = 1; k <= Math.round(w); k++) {
      tdot(p, cx + px * k, cy + py * k, C[3], alpha * 0.95);
      tdot(p, cx - px * k, cy - py * k, C[2], alpha * 0.95);
    }
  }
  tdot(p, x + sx * L, y + sy * L, C[6], alpha);
  p.light(x + sx * L * 0.5, y + sy * L * 0.5, C[4], 0.3 * alpha);
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8), cy = -o.h * 0.94, st = stretch(t), a = 1 - smooth(1.4, 1.62, t);
  // the pop: a red flash over the head
  if (t < 0.3) {
    p.glow(0, cy - 4, 14, C[4], 0.55 * (1 - t / 0.3));
    p.glow(0, cy - 4, 6, C[7], 0.45 * (1 - t / 0.15 > 0 ? 1 - t / 0.15 : 0));
  }
  p.glow(0, cy - 5, 9, C[3], 0.22 * a * smooth(0, 0.2, t));
  // the fan: straight up (longest) and 45 degrees each side, a little lower and shorter
  const tip = 1 + 0.4 * (1 - smooth(0.134, 0.267, t)) * (t > 0.01 ? 1 : 0);
  spike(p, 0, cy + 1, 0, 9 * st * Math.min(1.1, tip), C, a);
  spike(p, -1.5, cy + 1.5, -0.78, 6.4 * st, C, a * 0.95);
  spike(p, 1.5, cy + 1.5, 0.78, 6.4 * st, C, a * 0.95);
}
