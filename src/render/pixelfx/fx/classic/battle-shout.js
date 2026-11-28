import { fit, burst, fly, seg, smooth, ease, TAU, WHITE } from "../../core/index.js";
import { tdot } from "./_lib.js";
import { SHOUT_RED, shoutWaves } from "./_warrior-shouts.js";

// Battle Shout's cast, read from the classic client's own model (spells/battleshout_cast_base.m2, played at the caster's base, a mesh
// with no particle: six flat crescents of the gradientcrescent texture, three to each side of him, a flat additive red (255, 0, 0)
// after a blink of blue). Each crescent starts as a 1 yd quad on the floor and grows threefold in two thirds of a second while it
// runs 1.84 yd outward, the three starting 0, 0.17 and 0.27 s in, each rising and thinning on its own: a shout rolling out
// in three red waves, left and right.
// On purpose: the client's go out to the caster's left and right, which on this side-on screen is toward the camera and away from
// it, flattened to a few pixels: they run out along the floor toward the pack and behind him instead, each wave a thick arch
// with its horns back to the caster. They reach `reach` px (the client's 43 px would run past the pack), a flash at the feet
// and a few sparks of the shout's red are added so the cast reads at one pixel a texel.

const D = 0.8;

export const meta = {
  name: "Battle Shout",
  desc: "A warrior's shout at his feet: three red crescent waves roll out along the floor to each side, bright on their inner edge and thinning outward; a flash at the feet, red sparks.",
  tags: ["classic", "shout", "battle shout", "warrior", "buff", "crescent", "wave", "base", "one-shot"],
  size: [112, 48],
  origin: [56, 28],
  duration: D,
  loop: false,
  fps: 30,
  bg: "ground",
  // origin = the caster's feet; reach: how far out the last wave gets (px); sy: the floor's squash; k: strength
  options: { palette: SHOUT_RED, reach: 36, sy: 0.5, speed: 1.25, k: 1, seed: 5 },
};

export function drawBack(p, t, o) {
  const C = fit(o.palette, 8);
  shoutWaves(p, t, C, o, true);
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8), S = o.seed;
  shoutWaves(p, t, C, o, false);
  // the flash at the feet where the shout starts: a white-red pool and a flat ring that opens first
  const f = Math.exp(-t / 0.09);
  if (t < 0.4) {
    p.glow(0, -2, 16, C[4], 0.7 * f);
    p.glow(0, -3, 7, C[7], 0.6 * Math.exp(-t / 0.05));
    const u = seg(t, 0, 0.22);
    if (u > 0 && u < 1) {
      const r = 3 + ease.outCubic(u) * 12, n = Math.ceil(r * TAU * 1.3);
      for (let i = 0; i < n; i++) tdot(p, Math.cos((i / n) * TAU) * r, Math.sin((i / n) * TAU) * r * o.sy, u < 0.3 ? C[7] : C[5], (1 - u) * 0.9);
    }
  }
  // a few red sparks thrown up and out by the shout
  burst(10, S, (R) => {
    const t0 = R.range(0.1, 0.42), life = R.range(0.22, 0.4), u = t - t0;
    if (u < 0 || u > life) return;
    const side = R.chance(0.5) ? 1 : -1, sp = R.range(30, 70), [x, y] = fly(side * R.range(8, 24), -1, side * sp * 0.25, -R.range(30, 55), u, 150, 2.2), q = u / life;
    p.dot(x, y, q < 0.35 ? C[6] : q < 0.7 ? C[5] : C[4], 1 - q * q);
    p.light(x, y, C[4], 0.25 * (1 - q));
  });
}
