import { fit, cycle, TAU, WHITE } from "../../core/index.js";
import { tdot, twinkle } from "./_lib.js";
import { FAERIE, butterfly } from "./_balance.js";

// Faerie Fire held on a head, the aura of the classic client's spells/faeriefire_impact.m2 (its Hold sequence, which doesn't fade): two
// golden butterflies circling the head, their bones turning about 0.65 times a second, shedding gold glitter (star7b, #e1c241 to white,
// a pixel big, drifting up 7 px a second) with a faint gold halo round the head. Loops; classic/faerie-fire is the landing.
// Changes on purpose: whole turns in the loop (2.4 s, two turns) so it closes, a third butterfly farther out.

const D = 2.4;

export const meta = {
  name: "Faerie Fire, lasting",
  desc: "Faerie Fire held on a head: golden butterflies circling it, shedding gold glitter, a faint gold halo. Loops.",
  tags: ["classic", "nature", "faerie fire", "druid", "debuff", "butterfly", "head", "aura", "loop"],
  size: [64, 64],
  origin: [32, 46],
  duration: D,
  loop: true,
  fps: 30,
  bg: "dark",
  actor: 2,
  // h: the body's height (the butterflies circle at its head)
  options: { palette: FAERIE, h: 28, size: 1.4, seed: 5 },
};

/** Butterfly k's place round a head at (0, hy): [x, y, nearSide, flap]. */
function flutter(t, k, hy) {
  const turns = [2, -2, 1][k], ph = (t / D) * TAU * turns + k * 2.1, r = 6.5 + 1.5 * k, tilt = 0.4 + 0.12 * k;
  return [Math.cos(ph) * r, hy + Math.sin(ph) * r * tilt + Math.sin((t / D) * TAU * 3 + k) * 0.8, Math.sin(ph) >= 0];
}
const flap = (t, k) => 0.5 + 0.5 * Math.sin((t / D) * TAU * 20 + k * 2);

export function drawBack(p, t, o) {
  const C = fit(o.palette, 8), hy = -o.h * 0.8;
  p.glow(0, hy, 15, C[3], 0.36 + 0.06 * Math.sin((t / D) * TAU));
  p.glow(0, hy, 7, C[5], 0.2);
  for (let k = 0; k < 3; k++) {
    const [x, y, near] = flutter(t, k, hy);
    if (!near) butterfly(p, x, y, flap(t, k), C, 0.7, o.size);
  }
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8), hy = -o.h * 0.8;
  for (let k = 0; k < 3; k++) {
    const [x, y, near] = flutter(t, k, hy);
    if (near) butterfly(p, x, y, flap(t, k), C, 1, o.size);
  }
  cycle(t, D, 36, o.seed, 0.8, (age, life, R, i) => {
    const q = age / life, [bx, by] = flutter(t - age, i % 3, hy);
    const x = bx + R.range(-1.5, 1.5), y = by - age * 7, al = (1 - q) * (Math.sin(age * 30 + i) > -0.2 ? 1 : 0.4);
    tdot(p, x, y, q < 0.3 ? WHITE : C[5], al);
    if (i % 5 === 0 && q < 0.6) twinkle(p, x, y, 1.4, C, al);
    p.light(x, y, C[5], 0.2 * al);
  });
}
