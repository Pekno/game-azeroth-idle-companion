import { fit, cycle, TAU } from "../../core/index.js";
import { ROOT } from "./_feral.js";
import { tdot } from "./_lib.js";

// A foe held by Feral Charge's slow, as long as it lasts, read from the classic client's own model (spells/slow_impact_base.m2, its Hold
// state, at the base): long violet streaks of dust (tail_dust3, a streak texture, yellow -> #bd3bf9 -> #ae59fd, 65 a second, 4 px, sinking at
// 11 px/s) turning about the feet. Here: a ring of dashes running round the feet on the ground plane, sinking into the floor and fading, with
// a dull violet pool of light. At the target's feet. Loops.

const D = 1.0;

export const meta = {
  name: "Slow root (held)",
  desc: "A foe held by a slow: long violet dashes turning round its feet and sinking into the floor, a dull violet pool of light. At the feet. Loops.",
  tags: ["classic", "druid", "feral charge", "root", "slow", "snare", "hamstring", "ground", "aura", "loop"],
  size: [64, 32],
  origin: [32, 22],
  duration: D,
  loop: true,
  fps: 30,
  bg: "ground",
  // size: scale (a bigger foe's feet), palette: the client's violet
  options: { palette: ROOT, size: 1, seed: 16 },
};

const SY = 0.42;

export function drawBack(p, t, o) {
  const C = fit(o.palette, 8), k = o.size, ph = (t / D) * TAU;
  p.glow(0, 0, 14 * k, C[3], 0.28 + 0.05 * Math.sin(ph));
  dashes(p, t, o, true);
}

export function draw(p, t, o) {
  dashes(p, t, o, false);
}

// dashes on the ring about the feet: born at the ring, turning along it (a quarter turn each), sinking and fading; `back` the far half
function dashes(p, t, o, back) {
  const C = fit(o.palette, 8), k = o.size;
  cycle(t, D, 30, o.seed, 0.85, (age, life, R) => {
    const u = age / life, g0 = R.range(0, TAU), g = g0 + (age / life) * 1.1, rad = (10 + R.range(-1.5, 3)) * k;
    if ((Math.sin(g) < 0) !== back) return;
    const x = Math.cos(g) * rad, y = Math.sin(g) * rad * SY + u * 3 - 1;
    // a dash along the ring's tangent, 2 to 4 px, bright at its head
    const tx = -Math.sin(g), ty = Math.cos(g) * SY, L = 3 + R.range(0, 4);
    const a = Math.sin(Math.PI * u) * (back ? 0.55 : 1);
    for (let i = 0; i < L; i++) tdot(p, x - tx * i, y - ty * i, i < 1 ? C[6] : i < 2 ? C[5] : C[4], a * (1 - i / (L + 1)));
    if (!back) p.light(x, y, C[4], 0.2 * a);
  });
}
