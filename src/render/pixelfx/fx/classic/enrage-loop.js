import { fit, cycle, TAU, WHITE } from "../../core/index.js";
import { BLOODLUST } from "./_feral.js";
import { tdot } from "./_lib.js";

// Enrage held on a hand or paw, read from the classic client's own state model (spells/bloodlust_state_hand.m2, the one Bloodlust and
// Berserker Rage put on the hands): a red fire ball at the hand that sheds red cloud-puffs all round (clouds8x8: 40 a second, 3 px
// shrinking to nothing in 0.7 s, #ff0000 -> #ff3600, drifting out at 7 px/s) and lets off a faint ring now and then (shockwave4white,
// yellow -> red, 2.6 -> 4.9 px, 10 a second, 1.2 s). The hand is the origin; the director plays one per hand. Dithered nowhere: the
// puffs are truly translucent. A little bigger than the client's, which is under 5 px.

const D = 1;

export const meta = {
  name: "Enrage (held)",
  desc: "Enrage held on a hand or paw: a red fire ball at the hand shedding red puffs all round and letting off a faint yellow-to-red ring now and then. Loops. Origin at the hand.",
  tags: ["classic", "druid", "enrage", "rage", "bloodlust", "bloodrage", "berserker rage", "hand", "aura", "loop"],
  size: [40, 40],
  origin: [20, 20],
  duration: D,
  loop: true,
  fps: 30,
  bg: "dark",
  // size: scale, palette: the client's reds (dark to a yellow heart)
  options: { palette: BLOODLUST, size: 1, seed: 8 },
};

export function draw(p, t, o) {
  const C = fit(o.palette, 8), k = o.size, ph = (t / D) * TAU;
  // the fire ball: breathing
  const br = 1 + 0.12 * Math.sin(ph * 3);
  p.glow(0, 0, 9 * k * br, C[4], 0.45);
  p.glow(0, 0, 4.5 * k, C[6], 0.5);
  p.disc(0, 0, 2.8 * k * br, C[4], 0.8);
  p.disc(0, 0, 1.7 * k, C[6], 0.9);
  p.px(0, 0, C[7]);

  // the puffs: born at the ball, drifting out and shrinking, red going orange-red
  cycle(t, D, 22, o.seed, 0.7, (age, life, R) => {
    const u = age / life, g = R.range(0, TAU), sp = R.range(5, 12) * k, d = 1.5 + sp * age * 1.2;
    const x = Math.cos(g) * d, y = Math.sin(g) * d * 0.85 - age * 3;
    const r = (2.2 * (1 - u) + 0.4) * k;
    p.disc(x, y, r, u < 0.4 ? C[5] : C[4], (1 - u) * 0.9);
    if (u < 0.5) tdot(p, x, y, C[6], 1 - u * 2);
    p.light(x, y, C[4], 0.25 * (1 - u));
  });
  // the rings: faint, yellow at birth, red at the end, running out of the hand
  for (let i = 0; i < 2; i++) {
    const u = (((t / D) + i * 0.5) % 1), r = (3.5 + 5.5 * u) * k, a = 1 - u * u;
    const n = Math.ceil(r * TAU * 1.2);
    for (let j = 0; j < n; j++) {
      const g = (j / n) * TAU;
      if (((j + i) % 3) === 0) continue;
      tdot(p, Math.cos(g) * r, Math.sin(g) * r * 0.9, u < 0.3 ? C[7] : u < 0.6 ? C[5] : C[4], a * 0.75);
    }
  }
}
