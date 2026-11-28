import { fit, burst, fly, seg, smooth, ease, mix, TAU, WHITE } from "../../core/index.js";
import { tdot } from "./_lib.js";

// The strike of Seal of Command, read from the classic client's own impact (spells/decisivestrike_impact_chest.m2, on the chest of
// the one struck and of the one who strikes, 0.67 s): a thin white ring (whiteringthin128) swells from nothing to 12 px across at
// 0.25 s and 20 px at 0.5 s as it fades, tinted from blood red (#d00000) through violet (#8123bd) to deep indigo (#3f0086); at its
// start a puff of dark violet plumes (fireplume64, #510090, 0.3 s, out at 67 px/s, up to 1.7 px) and a few red-violet flares
// (flare, #be0009 to #72239f, 33 px/s, under a pixel) fly off. It is the proc's mark (the extra blow the seal strikes with, spell
// 20424, with the caster's attack animation and the target's flinch), not the seal's own look (that is seal-crown).
// Here: the ring on the chest facing us, a red-white flash at its start, a double ring one step behind, the violet plumes and red
// flares flying off and slowing.
// On purpose: a white-hot flash frame and a second ring step, more flares than the client's three (the particles are under a pixel
// at 12 px a yard), the ring a touch bigger (up to 24 px) so the blow reads.

const D = 0.75;

export const meta = {
  name: "Seal of Command (strike)",
  desc: "The Seal of Command's strike: a thin ring swells from the chest going blood red to violet to indigo, violet plumes and red flares fly off.",
  tags: ["classic", "holy", "seal", "command", "strike", "proc", "impact", "ring", "paladin", "character", "one-shot"],
  size: [64, 64],
  origin: [32, 40],
  duration: D,
  loop: false,
  fps: 30,
  bg: "ground",
  actor: 2,
  // palette: dark indigo to white-hot, through violet and blood red; chest: the chest's height (px, up negative)
  options: { palette: ["#10042a", "#240a52", "#3f0086", "#6a1eb0", "#8123bd", "#d00000", "#ff5040", "#ffe8e0"], chest: -13, seed: 8 },
};

/** The ring's colour over its life: blood red, violet, deep indigo (the client's colour keys). */
function ringColor(C, q) {
  q *= 0.8; // the red lasts longer than the ring's first third
  return q < 0.5 ? mix(C[5], C[4], q / 0.5) : mix(C[4], C[2], (q - 0.5) / 0.5);
}

/** A ring of radius r on the chest, one pixel thick, translucent, c a function of the angle. */
function ring(p, cx, cy, r, c, a) {
  if (r < 0.8 || a <= 0.01) return;
  const n = Math.max(14, Math.ceil(r * TAU * 1.2));
  for (let i = 0; i < n; i++) {
    const g = (i / n) * TAU;
    tdot(p, cx + Math.cos(g) * r, cy + Math.sin(g) * r, c, a);
  }
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8), cy = o.chest, S = o.seed;
  // the white-hot flash at the start
  if (t < 0.2) {
    const f = Math.exp(-t * 14);
    p.glow(0, cy, 13, C[5], 0.75 * f);
    p.glow(0, cy, 6, WHITE, 0.65 * f * (t < 0.08 ? 1 : 0.5));
  }
  // the ring: 0 to 12 px across at 0.25 s, 20 across at 0.5 s (here 24), fading in and out
  const q = seg(t, 0.03, 0.55), r = 12 * ease.outCubic(q);
  const a = Math.sin(Math.PI * Math.min(1, q * 1.05)) * 0.95;
  if (a > 0.01) {
    const c = ringColor(C, q);
    ring(p, 0, cy, r, c, a);
    ring(p, 0, cy, r - 1, mix(c, C[1], 0.5), a * 0.5);
    p.glowRing(0, cy, r, 3, c, 0.35 * a);
  }
  // one ring a step behind, smaller and fainter (the client's second ring is the same texture, a little late)
  const q2 = seg(t, 0.1, 0.6), a2 = Math.sin(Math.PI * Math.min(1, q2 * 1.05)) * 0.5;
  if (a2 > 0.01) ring(p, 0, cy, 8 * ease.outCubic(q2), ringColor(C, Math.min(1, q2 + 0.2)), a2);
  // the violet plumes at its start: fast out and slowing, dark soft puffs with a violet light
  burst(6, S, (R, i) => {
    const t0 = R.range(0.02, 0.09), life = R.range(0.28, 0.36), u = (t - t0) / life;
    if (u < 0 || u > 1) return;
    const g = (i / 6) * TAU + R.range(-0.4, 0.4), sp = R.range(45, 70);
    const [x, y] = fly(0, cy, Math.cos(g) * sp, Math.sin(g) * sp, t - t0, 0, 4.5);
    const c = u < 0.3 ? C[4] : C[3];
    p.disc(x, y, 1.6 * Math.sin(Math.PI * Math.min(1, u * 1.3)) + 0.7, c, 0.7 * (1 - u));
    p.light(x, y, C[4], 0.45 * (1 - u));
  });
  // the red flares: small, quick, drifting off
  burst(14, S + 3, (R, i) => {
    const t0 = R.range(0.03, 0.14), life = R.range(0.35, 0.55), u = (t - t0) / life;
    if (u < 0 || u > 1) return;
    const g = R.range(0, TAU), sp = R.range(22, 44);
    const [x, y] = fly(0, cy, Math.cos(g) * sp, Math.sin(g) * sp, t - t0, 40, 2.4);
    const c = u < 0.35 ? C[6] : u < 0.7 ? C[5] : C[4];
    tdot(p, x, y, u < 0.15 ? WHITE : c, 1 - u * 0.8);
    if (u < 0.5) tdot(p, x - Math.cos(g), y - Math.sin(g), C[4], 0.6 * (1 - u));
    p.light(x, y, C[5], 0.4 * (1 - u));
  });
}
