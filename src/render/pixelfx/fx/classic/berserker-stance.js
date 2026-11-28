import { fit, hex, stream, WHITE, mix, TAU } from "../../core/index.js";
import { D, pop, dwarf } from "./_warrior-stances.js";

// The warrior's Berserker Stance, read from the classic client's own model (spells/berzerkerstance_impact_head.m2, on the head for 3 s
// while the caster roars): a bearded dwarf's head (dark helm, grey face, black beard with red flanks: #d82200) pops out over the head in
// a big pale halo (genericglow64), swells to 1.65 x in 0.1 s, settles and holds, while a soft smoke rises round it for 2.2 s
// (toonsmoke16, additive, ~12 a second, 1.8 s each, 7 px/s, red #e31212 to orange #e36312 to yellow #e3b912, alpha .31 -> .64 -> 0,
// 2.3 to 5 px); it shrinks away at 3 s. Unlike the other two stances it has no stars or sparks.
// On purpose: the smoke is drawn at 1.5 x the client's size and a little brighter, so it reads at 28 px a body.

export const BERSERK = ["#1a0404", "#4a0808", "#8c1008", "#d82200", "#e36312", "#e3b912", "#ffe08a", "#ffffff"];

export const meta = {
  name: "Berserker Stance",
  desc: "A stance taken: a bearded dwarf's head pops out over the caster's head in a pale halo, red-orange smoke curling up round it, shrinking away after three seconds.",
  tags: ["classic", "warrior", "stance", "berserker", "head", "smoke", "buff", "character", "one-shot"],
  size: [56, 72],
  origin: [28, 60],
  duration: D,
  loop: false,
  fps: 30,
  bg: "ground",
  actor: 2,
  // h: the body's height (px); palette: the smoke's ramp, dark to bright
  options: { palette: BERSERK, h: 28, seed: 6 },
};

export function draw(p, t, o) {
  const C = fit(o.palette, 8), cy = -(o.h * 0.8 + 12), s = pop(t);
  // the pale halo behind the head
  p.glow(0, cy, 12 * s, hex("#cfd2e0"), 0.34);
  if (t < 0.25) p.glow(0, cy, 13, C[6], 0.45 * (1 - t / 0.25));
  // the smoke: born along the head's base, rising and spreading, red to orange to yellow, brightest in the middle of its life
  stream(t, 0, 2.17, 11.7, o.seed, 1.8, (age, life, R) => {
    const q = age / life, x0 = R.range(-3, 3), sway = Math.sin(q * 4 + R.range(0, TAU)) * 1.6;
    const x = x0 * (1 + q * 1.0) + sway * 1.3, y = cy - 1 - 13 * q;
    const r = 1.4 + 2.2 * q, a = (q < 0.5 ? 0.31 + 0.7 * q : 0.64 * (1 - (q - 0.5) / 0.5)) * 1.1;
    const c = q < 0.55 ? mix(C[3], C[4], q / 0.55) : mix(C[4], C[5], (q - 0.55) / 0.45);
    const k = Math.min(1, a);
    p.glow(x, y, r * 2.0, c, 0.3 * k);
    p.glow(x, y, r * 0.9, C[4], 0.12 * k);
  });
  dwarf(p, 0, cy, s, 1);
}
