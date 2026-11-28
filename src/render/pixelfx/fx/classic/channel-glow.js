import { fit, cycle, TAU, WHITE } from "../../core/index.js";
import { SCHOOL, floorRing, tdot, twinkle } from "./_lib.js";

const D = 2.4;

export const meta = {
  name: "Channel glow",
  desc: "A caster holding a self channel: three slow strands of the school's light wind up round the body and fade over the head, a soft pool breathes at the feet with a ring turning in it, and a few motes wink. Loops.",
  tags: ["classic", "channel", "glow", "aura", "evocation", "life tap", "mana tide", "character", "loop"],
  size: [56, 80],
  origin: [28, 66],
  duration: D,
  loop: true,
  fps: 30,
  bg: "ground",
  actor: 2,
  options: { palette: SCHOOL.arcane, h: 28, seed: 5 },
};

const STRANDS = 3, TRAIL = 22;

// the strands: each is a head climbing a spiral once per loop, with a tail of fading points behind it
function strands(p, t, C, h, back) {
  for (let j = 0; j < STRANDS; j++)
    for (let k = TRAIL - 1; k >= 0; k--) {
      const q = (((t / D + j / STRANDS - k * 0.011) % 1) + 1) % 1;
      const th = q * TAU * 1.5 + (j * TAU) / STRANDS, r = 11 - 3 * Math.sin(q * Math.PI);
      const x = Math.cos(th) * r, y = -1 - q * (h + 4) + Math.sin(th) * 2.2;
      if (Math.sin(th) < 0 !== back) continue;
      const a = Math.sin(q * Math.PI) ** 0.7 * (1 - k / TRAIL) ** 0.6 * (back ? 0.6 : 1);
      if (k === 0) {
        tdot(p, x, y, back ? C[6] : WHITE, a);
        tdot(p, x, y + 1, C[6], a * 0.8);
        p.light(x, y, C[5], 0.6 * a);
      } else if (k < 16) {
        tdot(p, x, y, k < 4 ? C[7] : k < 9 ? C[6] : C[5], a * 0.95);
        tdot(p, x, y + 1, k < 6 ? C[6] : C[4], a * 0.7);
        if (k % 3 === 0) p.light(x, y, C[5], 0.3 * a);
      } else tdot(p, x, y, C[4], a * 0.7);
    }
}

export function drawBack(p, t, o) {
  const C = fit(o.palette, 8), h = o.h, ph = (t / D) * TAU;
  p.glow(0, 0, 22, C[4], 0.34 + 0.07 * Math.sin(ph * 2));
  p.glow(0, -h * 0.5, 17, C[4], 0.13 + 0.03 * Math.sin(ph * 2 + 1));
  floorRing(p, 0, 0, 11, 0.3, (g) => (Math.sin(g * 4 + ph * 2) > 0.2 ? C[6] : C[4]), 0.55, true);
  strands(p, t, C, h, true);
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8), h = o.h, ph = (t / D) * TAU;
  floorRing(p, 0, 0, 11, 0.3, (g) => (Math.sin(g * 4 + ph * 2) > 0.2 ? WHITE : C[5]), 0.7, false);
  strands(p, t, C, h, false);
  // a soft glow on the chest, breathing
  p.glow(0, -h * 0.5, 12, C[5], 0.3 + 0.08 * Math.sin(ph * 2));
  // two orbs circling the waist, slowly
  for (const off of [0, Math.PI]) {
    const a = ph + off, x = Math.cos(a) * 12, y = -h * 0.3 + Math.sin(a) * 3.4;
    if (Math.sin(a) < 0) continue;
    tdot(p, x, y, WHITE, 1);
    tdot(p, x - 1, y, C[6], 0.8);
    tdot(p, x + 1, y, C[6], 0.8);
    p.glow(x, y, 6, C[5], 0.45);
  }
  // a few winks of light over the head and on the shoulders
  cycle(t, D, 4, o.seed, 0.5, (age, life, R) => {
    const q = age / life;
    twinkle(p, R.range(-8, 8), -R.range(h * 0.5, h + 5), 1.2 * Math.sin(q * Math.PI), C, Math.sin(q * Math.PI) * 0.9);
  });
}
