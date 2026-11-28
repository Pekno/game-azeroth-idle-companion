import { fit, cycle, TAU, WHITE, mix, hex } from "../../core/index.js";
import { SCHOOL, tdot, twinkle, floorRing } from "./_lib.js";

// The light gathering at the feet while Chain Heal is cast, read from the classic client's own model (spells/holy_precast_high_base.m2, at
// the caster's base for the whole cast, 1.07 s, looping; the hands carry holy_precast_high_hand, see holy-hand.js): a shell of gold specks
// (grad2db, 400 a second, #ffc000 turning #fff260 then white, 0.4 s each, swelling from nothing to 1.7 px) 0.86 yd round the feet, pulled in
// at 20 px/s; a few four-pointed stars (star5a, 0.7 to 1 px, spinning 11 rad/s) drawn in with them; and a golden ring on the ground (a
// shockwave10c ring, #ffd270) that turns slowly and pulses.
// On purpose: the client's specks are under 2 px, so a few dozen are drawn at 1 px with a soft light each; the ring is a flat dotted ellipse.

const D = 1.0;

export const meta = {
  name: "Chain Heal (light gathers at the feet)",
  desc: "The light of a holy heal gathering at the caster's feet: gold specks drawn in from a shell round him, a few spinning stars, a golden ring on the ground pulsing. Loops.",
  tags: ["classic", "holy", "heal", "shaman", "chain heal", "precast", "base", "feet", "gather", "loop"],
  size: [64, 56],
  origin: [32, 40],
  duration: D,
  loop: true,
  fps: 30,
  bg: "ground",
  options: { palette: SCHOOL.holy, seed: 3 },
};

const GOLD = ["#ffc000", "#fff260", "#ffffff"].map(hex);

export function draw(p, t, o) {
  const C = fit(o.palette, 8), S = o.seed, ph = t / D, pulse = 0.5 + 0.5 * Math.sin(ph * TAU * 2);

  // the ring on the ground: golden dots, a squashed ellipse that breathes
  const r = 8 - 2.5 * pulse;
  floorRing(p, 0, 0, r, 0.36, (g) => (Math.sin(g * 3 + ph * TAU) > 0.2 ? C[6] : C[5]), 0.8, true);
  floorRing(p, 0, 0, r, 0.36, (g) => (Math.sin(g * 3 + ph * TAU) > 0.2 ? C[6] : C[5]), 0.8, false);
  p.glow(0, 0, 12, C[4], 0.16 + 0.1 * pulse);

  // the shell of specks, pulled in to the feet and swelling as they come
  cycle(t, D, 44, S, 0.4, (age, life, R) => {
    const q = age / life, a0 = R.range(0, TAU), el = R.range(-0.2, 1.2), d = 11 * (1 - 0.5 * q) * (1 - 0.2 * q);
    const x = Math.cos(a0) * Math.cos(el) * d, y = -Math.sin(el) * d * 0.9 + (1 - q) * 0 - 1;
    const c = q < 0.4 ? GOLD[0] : q < 0.75 ? GOLD[1] : GOLD[2], al = Math.sin(q * Math.PI) ** 0.7;
    tdot(p, x, y, c, al);
    if (q > 0.55) tdot(p, x + 1, y, mix(GOLD[1], WHITE, 0.4), al * 0.6);
    if (R.chance(0.4)) p.light(x, y, C[5], 0.25 * al);
  });

  // the stars, drawn in with them
  cycle(t, D, 5, S + 1, 0.8, (age, life, R) => {
    const q = age / life, a0 = R.range(0, TAU), d = 10 * (1 - q * 0.8), x = Math.cos(a0) * d, y = -Math.abs(Math.sin(a0)) * d * 0.9 - 2;
    twinkle(p, x, y, 0.8 + Math.sin(q * Math.PI) * 0.6, C, Math.sin(q * Math.PI) * 0.9);
  });
}
