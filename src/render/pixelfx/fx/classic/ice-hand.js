import { fit, cycle, hex, TAU, WHITE } from "../../core/index.js";
import { tdot } from "./_lib.js";

// The frost school's precast at the caster's hand, read from the classic client's own model (spells/ice_precast_med_hand.m2, the one
// every frost spell plays on both hands while it is cast: Frostbolt, Frost Shock, Frostbrand Weapon, Cone of Cold, the monsters'
// frost alike): two small quads on the hand, a soft deep-blue glow ball (blue_glow2, tinted #1b6bff) and a ring of rays (shockwave10,
// #285bff), 9 px across, both breathing together from full size to 84% and back twice a second; round them a fine mist of blue
// light gathering in (ribbonblur1bc, 200 a second, white at the centre), a few pale streaks drawn into the hand (lightning_side),
// and a snowflake or two (snowflake, snowflake3: 5 a second each, violet then cyan then white, 1 px) drifting slowly off it for
// a second. Cool and quiet: a blue light held in the palm.
// On purpose: the flakes are a pixel or two where the client's are under one, and the ring a little brighter, so they read.

const D = 1;
const FLAKE = ["#9a78ff", "#0097ed", "#ffffff"].map(hex);

export const meta = {
  name: "Ice hand",
  desc: "The frost school's precast at the hand: a soft blue glow ball and a ring of rays breathing in the palm, a mist of blue light gathering in and a snowflake drifting off. Loop.",
  tags: ["classic", "frost", "cast", "precast", "hand", "gather", "loop"],
  size: [48, 44],
  origin: [24, 28],
  duration: D,
  loop: true,
  fps: 30,
  bg: "dark",
  options: { palette: ["#0c1430", "#162c5c", "#1f4f94", "#2f7fcc", "#58b4ec", "#9bdcff", "#d8f4ff", "#ffffff"], seed: 3 },
};

export function draw(p, t, o) {
  const C = fit(o.palette, 8), S = o.seed;
  // the client's scale track: 1 down to 0.84 and back in a half second
  const breath = 0.92 + 0.08 * Math.cos((t / 0.53) * TAU);

  // the glow ball, 9 px across, and the pool of light it throws
  p.glow(0, 0, 12, C[2], 0.25);
  p.glow(0, 0, 6.5 * breath, C[3], 0.5);
  p.disc(0, 0, 3.6 * breath, C[2], 0.7);
  p.disc(0, 0, 2.2 * breath, C[4], 0.8);

  // the ring of rays: thin and pale-blue, a touch squashed so it reads as a ring seen from the side, its rays faint
  {
    const r = 4.5 * breath, n = 36;
    for (let k = 0; k < n; k++) {
      const g = (k / n) * TAU, ray = 0.55 + 0.45 * Math.abs(Math.sin(g * 3.5 + 0.7));
      p.blend(Math.cos(g) * r, Math.sin(g) * r * 0.9, k % 3 ? C[4] : C[5], 0.5 * ray);
    }
  }

  // the mist of blue light, gathering in from 3 to 8 px, white at the centre
  cycle(t, D, 30, S, 0.28, (age, life, R) => {
    const q = age / life, a0 = R.range(0, TAU), d = R.range(3, 8) * (1 - q * 0.95);
    const x = Math.cos(a0) * d, y = Math.sin(a0) * d * 0.9;
    tdot(p, x, y, q < 0.6 ? C[4] : C[6], Math.sin(q * Math.PI) * 0.85);
  });
  // the pale streaks drawn into the hand
  cycle(t, D, 8, S + 3, 0.3, (age, life, R) => {
    const q = age / life, a0 = R.range(0, TAU), d = R.range(5, 10) * (1 - q), d2 = d + 2.5 * (1 - q);
    p.line(Math.cos(a0) * d2, Math.sin(a0) * d2 * 0.9, Math.cos(a0) * d, Math.sin(a0) * d * 0.9, q < 0.5 ? C[5] : WHITE, Math.sin(q * Math.PI));
  });

  // snowflakes drifting off, a second each: violet, cyan, then white, spinning slowly
  cycle(t, D, 5, S + 2, 1, (age, life, R) => {
    const q = age / life, a0 = R.range(0, TAU), d = 1.5 + age * R.range(3, 8);
    const x = Math.cos(a0) * d, y = Math.sin(a0) * d * 0.9 - age * 2;
    const c = q < 0.25 ? FLAKE[0] : q < 0.65 ? FLAKE[1] : FLAKE[2];
    const al = Math.sin(q * Math.PI) ** 0.6;
    tdot(p, x, y, c, al);
    if (q > 0.2 && q < 0.8) {
      tdot(p, x - 1, y, c, al * 0.7);
      tdot(p, x + 1, y, c, al * 0.7);
      tdot(p, x, y - 1, c, al * 0.7);
      tdot(p, x, y + 1, c, al * 0.7);
    }
    p.light(x, y, C[4], 0.25 * al);
  });

  p.px(0, 0, WHITE);
}
