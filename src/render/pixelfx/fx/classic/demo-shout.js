import { fit, burst, fly, seg, ease, TAU } from "../../core/index.js";
import { tdot } from "./_lib.js";
import { SHOUT_BLUE, shoutWaves } from "./_warrior-shouts.js";

// Demoralizing Shout's cast, and Piercing Howl's (both play spells/demoralizingshout_cast_base.m2 at the caster's base): the same
// mesh of crescents as Battle Shout's, six of them (three to each side), but tinted (0, 60, 255) and swelling to cyan (0, 255, 255)
// in the first tenth of a second before sinking back to blue; the waves start 0, 0.13 and 0.23 s in (the client's three on each side
// first snap in to the caster, unseen, then roll out), each growing threefold over 0.67 s while it runs 1.84 yd out.
// On purpose: as Battle Shout's (left and right of the client's caster become toward the pack and behind him, flattened arcs that
// stay readable, `reach` px at the end, a flash at the feet, a few blue sparks).

const D = 0.8;

export const meta = {
  name: "Demoralizing Shout",
  desc: "A demoralizing shout at the warrior's feet: three blue-cyan crescent waves roll out along the floor to each side, a cold flash at the feet. Also Piercing Howl's cast.",
  tags: ["classic", "shout", "demoralizing shout", "piercing howl", "warrior", "debuff", "crescent", "wave", "base", "one-shot"],
  size: [112, 48],
  origin: [56, 28],
  duration: D,
  loop: false,
  fps: 30,
  bg: "ground",
  // origin = the caster's feet; reach: how far out the last wave gets (px); sy: the floor's squash; k: strength
  options: { palette: SHOUT_BLUE, reach: 36, sy: 0.5, speed: 1.25, k: 1, seed: 6, demo: true },
};

export function drawBack(p, t, o) {
  const C = fit(o.palette, 8);
  shoutWaves(p, t, C, { ...o, demo: true }, true);
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8), S = o.seed;
  shoutWaves(p, t, C, { ...o, demo: true }, false);
  if (t < 0.4) {
    p.glow(0, -2, 16, C[4], 0.6 * Math.exp(-t / 0.09));
    p.glow(0, -3, 7, C[7], 0.5 * Math.exp(-t / 0.05));
    const u = seg(t, 0, 0.22);
    if (u > 0 && u < 1) {
      const r = 3 + ease.outCubic(u) * 12, n = Math.ceil(r * TAU * 1.3);
      for (let i = 0; i < n; i++) tdot(p, Math.cos((i / n) * TAU) * r, Math.sin((i / n) * TAU) * r * o.sy, u < 0.3 ? C[7] : C[5], (1 - u) * 0.9);
    }
  }
  burst(8, S, (R) => {
    const t0 = R.range(0.1, 0.42), life = R.range(0.22, 0.4), u = t - t0;
    if (u < 0 || u > life) return;
    const side = R.chance(0.5) ? 1 : -1, sp = R.range(30, 65), [x, y] = fly(side * R.range(8, 24), -1, side * sp * 0.25, -R.range(30, 55), u, 150, 2.2), q = u / life;
    p.dot(x, y, q < 0.35 ? C[6] : q < 0.7 ? C[5] : C[4], 1 - q * q);
    p.light(x, y, C[4], 0.25 * (1 - q));
  });
}
