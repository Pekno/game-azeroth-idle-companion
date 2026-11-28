import { fit, cycle, TAU, WHITE, ease, seg } from "../../core/index.js";
import { tdot } from "./_lib.js";

// Conjure Food and Conjure Water at the caster's hand while the cast bar fills, read from the classic client's own precast
// (spells/conjureitemcast.m2, on both hands, a 1 s loop): no mesh to speak of, a pinprick of glow at the hand and two kinds of
// tiny teal sparkle born in a sphere a third to a yard round it and sucked straight in (a negative speed: glowstar 150 a second,
// #a1c3c3 → #418485 → #005a5b, 0.7 to 1 px; glowball 100 a second, #6fa0a1 → #005a5b, a fraction of a pixel), each living a fifth
// of a second, so the hand sits in a hissing knot of pale teal light fed from every side. The warlock's stones have their own
// (conjure-stone.js: violet, slower, a beating knot): this one is the mage's, cool and quick, with no beat.
// On purpose: the sparkles start 5 to 10 px out and live a little longer than the client's (a pixel is not a sparkle at game
// scale), a few are bigger, and the knot swells slowly, seamlessly, once a loop so the long cast (3 s) breathes.

const D = 1;

export const meta = {
  name: "Conjure (hand)",
  desc: "Conjuring food or water: a knot of pale teal light at the hand, tiny sparkles sucked in from every side, the knot breathing.",
  tags: ["classic", "arcane", "conjure", "food", "water", "mage", "cast", "precast", "hand", "loop"],
  size: [48, 44],
  origin: [24, 24],
  duration: D,
  loop: true,
  fps: 30,
  bg: "dark",
  options: { palette: ["#012a2c", "#005a5b", "#1c7a7b", "#418485", "#6fa0a1", "#95d0c4", "#c4e8e4", "#ffffff"], seed: 4 },
};

export function draw(p, t, o) {
  const C = fit(o.palette, 8), S = o.seed;
  // the knot breathes once a loop
  const b = 0.5 + 0.5 * Math.sin((t / D) * TAU - 1.2);

  // the pool of teal light round the hand
  p.glow(0, 0, 11 + 3 * b, C[2], 0.3 + 0.12 * b);
  p.glow(0, 0, 6 + 1.5 * b, C[4], 0.35 + 0.15 * b);

  // sparkles sucked straight in from every side: the pale ones (glowstar) and the fainter, deeper ones (glowball)
  cycle(t, D, 64, S, (g) => g.range(0.2, 0.34), (age, life, R) => {
    const q = age / life, a = R.range(0, TAU), d0 = R.range(5, 11), d = d0 * (1 - ease.inQuad(q)) + 0.4;
    const x = Math.cos(a) * d, y = Math.sin(a) * d * 0.9;
    const star = R.chance(0.6);
    const al = Math.min(1, q * 5) * (1 - 0.5 * seg(q, 0.7, 1));
    if (star) {
      tdot(p, x, y, q > 0.75 ? C[7] : q > 0.4 ? C[6] : C[5], al);
      // a short tail back toward where it came from
      if (q > 0.12) tdot(p, x + Math.cos(a) * 1.3, y + Math.sin(a) * 1.1, C[4], 0.75 * al);
      if (q > 0.3) tdot(p, x + Math.cos(a) * 2.6, y + Math.sin(a) * 2.2, C[3], 0.5 * al);
      p.light(x, y, C[4], 0.28 * al);
    } else {
      tdot(p, x, y, q > 0.6 ? C[5] : C[3], 0.8 * al);
      p.light(x, y, C[3], 0.2 * al);
    }
  });

  // the knot: a small teal orb with a white heart
  const r = 1.5 + 0.7 * b;
  p.disc(0, 0, r + 3.5, C[3], 0.28);
  p.circle(0, 0, r + 0.8, C[3]);
  p.circle(0, 0, r, C[5]);
  p.circle(-0.3, -0.3, Math.max(0.5, r - 0.8), C[6]);
  p.px(0, 0, WHITE);
}
