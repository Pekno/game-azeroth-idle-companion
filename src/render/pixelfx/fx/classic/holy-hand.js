import { fit, cycle, TAU, WHITE, mix, hex } from "../../core/index.js";
import { tdot } from "./_lib.js";
import { HOLY_HAND, ribbons } from "./_holy.js";

// The paladin's holy precast at the hand, read from the classic client's own models (spells/holy_precast_{low,med,high}_hand.m2, played
// on both hands for the whole cast and again on release, a second long, looping; nearly every holy spell of the class uses one):
// three gold ribbons (#fcdc2a, #fdcd4a, #fbda25, a soft ring-textured band 4 px wide, 50 edges a second living 0.4, 0.6 and 0.5 s)
// whirling round the hand, each on a bone that spins once round a tilted axis in 0.57, 0.70 and 0.80 s on a parent that wobbles, so
// the three trails turn on three different planes (an atom's orbits), then settle a moment before the next turn. `tier` picks the
// model: low is the ribbons alone; med adds white-and-cyan stars (yellow_star_dim: 5 a second, drifting out at 4 px/s, 1.2 s, turning
// the other way); high adds a pale cyan-yellow spark rising off the hand (grad2db, 8 px/s, 1 s).
// On purpose: the client's orbit is 2.3 px wide, a blob at this size, so it is drawn three times wider (7 px); the two longest wobbles
// (1.07 and 1.23 s) are fitted to the 1 s loop so it has no seam; the client's 0.7 to 1.6 px stars are drawn as small twinkles.

const D = 1.0;

export const meta = {
  name: "Holy cast (hand)",
  desc: "The paladin's holy spell gathering at the hand: three gold ribbons whirl round it on three planes; the medium tier adds white-cyan stars, the high one rising sparks. Loops.",
  tags: ["classic", "cast", "precast", "hand", "charge", "holy", "paladin", "ribbons", "loop"],
  size: [48, 44],
  origin: [24, 28],
  duration: D,
  loop: true,
  fps: 30,
  bg: "dark",
  // tier: low, med or high; reach: how much wider than the client's the ribbons orbit
  options: { palette: HOLY_HAND, tier: "low", reach: 1, seed: 3 },
};

export function draw(p, t, o) {
  const C = fit(o.palette, 8), S = o.seed, tier = o.tier, high = tier === "high", med = tier === "med" || high;
  const pulse = 0.5 + 0.5 * Math.sin((t / D) * TAU * 2);

  // the pool of light round the hand: gold, a little stronger and whiter by tier
  p.glow(0, 0, 9 + (high ? 3 : 0), C[4], (0.14 + (med ? 0.04 : 0) + (high ? 0.06 : 0)) + 0.05 * pulse);
  p.glow(0, 0, 4, C[6], 0.1 + 0.06 * pulse);

  // the ribbons
  ribbons(p, t, C, { px: 12 * 3 * o.reach, k: 1 });

  // med: dim white-and-cyan stars drifting out of the hand, five a second, a second long, turning
  if (med) {
    const CY = hex("#a5fbfe");
    cycle(t, D, high ? 6 : 5, S + 2, (g) => g.range(0.85, 1.1), (age, life, R) => {
      const q = age / life, a0 = R.range(0, TAU), sp = R.range(5, 10), d = 5 + sp * age;
      const x = Math.cos(a0) * d, y = Math.sin(a0) * d * 0.9 - age * 1.5;
      const a = Math.min(1, q * 6) * (1 - q * q);
      const c = q < 0.25 ? WHITE : q < 0.65 ? mix(CY, WHITE, 0.4) : CY;
      // a small cross that winks (the spin), its arms alternating plus and cross
      const on = Math.floor(age * 10 + R.range(0, 4)) % 3 !== 0;
      p.dot(x, y, c, a);
      if (on) {
        tdot(p, x - 1, y, c, a * 0.7);
        tdot(p, x + 1, y, c, a * 0.7);
        tdot(p, x, y - 1, c, a * 0.7);
        tdot(p, x, y + 1, c, a * 0.7);
      }
      p.light(x, y, CY, 0.35 * a);
    });
  }

  // high: pale yellow-cyan sparks rising off the hand, slowing as they go
  if (high)
    cycle(t, D, 9, S + 5, (g) => g.range(0.8, 1.0), (age, life, R) => {
      const q = age / life, a0 = R.range(-0.9, 0.9) - Math.PI / 2, sp = R.range(8, 15);
      const d = (sp / 1.5) * (1 - Math.exp(-1.5 * age));
      const x = Math.cos(a0) * d + R.range(-1.5, 1.5), y = Math.sin(a0) * d;
      const a = Math.sin(q * Math.PI) ** 0.7;
      p.dot(x, y, q < 0.5 ? mix(C[6], WHITE, 0.5) : mix(C[6], hex("#00ffde"), 0.35), a);
      p.light(x, y, C[5], 0.4 * a);
    });
}
