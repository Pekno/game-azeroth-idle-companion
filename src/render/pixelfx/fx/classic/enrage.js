import { fit, burst, fly, seg, ease, sparkle, TAU, WHITE } from "../../core/index.js";
import { BLOODLUST } from "./_feral.js";
import { tdot } from "./_lib.js";

// Enrage as it is cast, on a hand or paw: the client plays only its state model (spells/bloodlust_state_hand.m2: red fire at the hand,
// red puffs and faint yellow-red rings, see enrage-loop.js) with a growl animation (anim 55) of the body. Here the cast is the moment
// the fire catches: a yellow-white flash at the hand, two rings running out (the client's ring texture, yellow -> red), red puffs and
// sparks thrown out, then a hot red glow staying while enrage-loop takes over. Origin at the hand; one per hand.

const D = 0.8;

export const meta = {
  name: "Enrage (cast)",
  desc: "The cast of Enrage on a hand or paw: a yellow-white flash, two rings of red running out, red puffs and sparks, a hot glow left for the held loop. Origin at the hand.",
  tags: ["classic", "druid", "enrage", "rage", "bloodlust", "bloodrage", "hand", "one-shot"],
  size: [56, 56],
  origin: [28, 28],
  duration: D,
  loop: false,
  fps: 30,
  bg: "dark",
  // size: scale, palette: the client's reds
  options: { palette: BLOODLUST, size: 1, seed: 6 },
};

export function draw(p, t, o) {
  const C = fit(o.palette, 8), k = o.size, S = o.seed;
  const f = Math.exp(-t / 0.1);
  // the flash
  p.glow(0, 0, 18 * k, C[5], 0.55 * f + 0.2 * (1 - seg(t, 0.2, D)));
  p.glow(0, 0, 8 * k, C[7], 0.7 * f);
  if (t < 0.12) {
    const r = 3 * k * (1 - t / 0.12) + 1;
    p.disc(0, 0, r, C[6], 0.9);
    p.px(0, 0, WHITE);
    sparkle(p, 0, 0, 8 * k * (1 - t / 0.12) + 2, C[7], C[5], 0.8);
  }
  // the ball the fire gathers into, lit for the rest of the cast
  const ball = ease.outQuad(seg(t, 0.04, 0.2)) * (1 - ease.inQuad(seg(t, 0.55, D)));
  if (ball > 0.05) {
    p.disc(0, 0, 3 * k * ball, C[4], 0.85);
    p.disc(0, 0, 1.8 * k * ball, C[6], 0.9);
    p.glow(0, 0, 7 * k, C[4], 0.35 * ball);
  }
  // two rings running out
  for (let i = 0; i < 2; i++) {
    const t0 = 0.03 + i * 0.12, u = (t - t0) / 0.45;
    if (u < 0 || u > 1) continue;
    const r = (3 + ease.outCubic(u) * (i ? 11 : 14)) * k, n = Math.ceil(r * TAU * 1.3), a = (1 - u * u) * 0.95;
    for (let j = 0; j < n; j++) {
      const g = (j / n) * TAU;
      tdot(p, Math.cos(g) * r, Math.sin(g) * r * 0.9, u < 0.3 ? C[7] : u < 0.6 ? C[6] : C[4], a);
    }
  }
  // red puffs thrown out, shrinking, and sparks
  burst(14, S, (R) => {
    const t0 = R.range(0, 0.15), life = R.range(0.3, 0.55), u = (t - t0) / life;
    if (u < 0 || u > 1) return;
    const g = R.range(0, TAU), sp = R.range(24, 52), [x, y] = fly(0, 0, Math.cos(g) * sp, Math.sin(g) * sp * 0.85, t - t0, 0, 3.2);
    p.disc(x, y, (3 * (1 - u) + 0.6) * k, u < 0.4 ? C[5] : C[4], (1 - u) * 0.85);
    p.light(x, y, C[4], 0.3 * (1 - u));
  });
  burst(9, S + 5, (R) => {
    const t0 = R.range(0, 0.1), life = R.range(0.2, 0.4), u = (t - t0) / life;
    if (u < 0 || u > 1) return;
    const g = R.range(0, TAU), sp = R.range(50, 95), [x, y] = fly(0, 0, Math.cos(g) * sp, Math.sin(g) * sp * 0.85, t - t0, 40, 2.4);
    tdot(p, x, y, u < 0.5 ? C[7] : C[6], 1 - u);
    tdot(p, x - Math.cos(g), y - Math.sin(g) * 0.85, C[5], (1 - u) * 0.7);
  });
}
