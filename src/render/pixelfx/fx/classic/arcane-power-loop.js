import { fit, cycle, TAU, WHITE, ease, seg, rng } from "../../core/index.js";
import { tdot } from "./_lib.js";

// Arcane Power while it lasts, read from the same client model as arcane-power.js (spells/arcanepower_state_chest.m2): after its
// 1.67 s Stand sequence the model holds (its Hold sequence has no motion and its particles and stars are off): three of its
// meshes are always lit, a blue electric blob and two soft blue glows on the chest. That is all the client keeps on the body for
// the 15 s; this is it, quiet: a soft blue glow on the chest, breathing slowly, with a rare small crackle. It is added to the
// burst of arcane-power.js from the moment of the gain, so the glow is already there as the burst fades.
// On purpose: the client's is static; this one breathes once every 2 s and crackles now and then so it reads as alive.

const D = 2;

export const meta = {
  name: "Arcane Power (held)",
  desc: "Arcane Power lasting: a soft blue glow on the caster's chest, breathing slowly, a small crackle now and then. Loops.",
  tags: ["classic", "arcane", "buff", "arcane power", "glow", "aura", "cooldown", "character", "loop"],
  size: [48, 48],
  origin: [24, 36],
  duration: D,
  loop: true,
  fps: 30,
  bg: "dark",
  actor: 2,
  options: { palette: ["#050a2e", "#0c1e78", "#1b46c8", "#1b67f3", "#4f94ff", "#9cc8ff", "#d6ecff", "#ffffff"], h: 28, seed: 5 },
};

export function draw(p, t, o) {
  const C = fit(o.palette, 8), h = o.h, S = o.seed, cy = -h * 0.47;
  const b = 0.5 + 0.5 * Math.sin((t / D) * TAU);
  p.glow(0, cy, h * 0.5 * (0.92 + 0.08 * b), C[2], 0.32 + 0.1 * b);
  p.glow(0, cy, h * 0.28, C[4], 0.3 + 0.1 * b);
  p.glow(0, cy, h * 0.12, C[6], 0.22 + 0.1 * b);
  // a rare small crackle on the chest
  cycle(t, D, 3, S, 0.18, (age, life, R) => {
    const q = age / life, a = R.range(0, TAU), d = R.range(3, 8);
    let x = Math.cos(a) * d, y = cy + Math.sin(a) * d, A = a;
    for (let s = 0; s < 3; s++) {
      A += R.range(-0.9, 0.9);
      x += Math.cos(A);
      y += Math.sin(A);
      tdot(p, x, y, s ? C[6] : WHITE, 1 - q);
    }
    p.light(x, y, C[4], 0.3 * (1 - q));
  });
}
