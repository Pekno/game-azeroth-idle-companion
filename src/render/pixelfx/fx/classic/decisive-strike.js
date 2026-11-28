import { fit, rng, TAU, WHITE, ease } from "../../core/index.js";
import { tdot } from "./_lib.js";
import { DECISIVE, thinRing, streak } from "./_warrior-strikes.js";

// Read from the client's decisivestrike_impact_chest.m2 (Heroic Strike, Mortal Strike, Overpower, Revenge, Whirlwind's blows): in the
// model a thin ring (whiteringthin128) runs out from the chest to 20 px wide in half a second, red (#d00000) turning violet (#8123bd)
// then dark violet (#3f0086), while a handful of violet specks (fireplume64, #510090) and red-violet flecks (flare) are thrown off in
// the first 70 ms. Changes on purpose: a white one-frame flash and a light at the start (the model has none and its specks are under
// a pixel), the ring comes in at once instead of fading up from nothing, the specks are streaks.

const D = 0.6;

export const meta = {
  name: "Decisive strike",
  desc: "A hard blow on the chest: a white flash, a thin ring running out red then violet, violet specks thrown off, red flecks drifting. Heroic Strike, Mortal Strike, Overpower, Revenge.",
  tags: ["classic", "warrior", "melee", "impact", "hit", "strike", "ring", "red", "violet", "heroic strike", "mortal strike", "overpower", "revenge", "one-shot"],
  size: [56, 56],
  origin: [28, 28],
  duration: D,
  loop: false,
  fps: 30,
  bg: "dark",
  // origin = the point struck (the chest). palette: red and violet by default; size: scale of the whole effect
  options: { palette: DECISIVE, size: 1, seed: 6 },
};

export function draw(p, t, o) {
  const C = fit(o.palette, 8), k = o.size, S = o.seed;
  const f = t / 0.033;
  // the flash: a white heart for a frame or two, a red light under it
  if (f < 1) p.circle(0, 0, 2.6 * k, WHITE, 1);
  else if (f < 2.2) p.circle(0, 0, 1.6 * k, C[7], 0.9);
  p.glow(0, 0, 16 * k, C[5], 0.75 * Math.exp(-t / 0.07));
  p.glow(0, 0, 6 * k, C[7], 0.5 * Math.exp(-t / 0.035));
  p.glow(0, 0, 11 * k, C[3], 0.35 * Math.exp(-t / 0.2));

  // the ring: red at the start, violet in the middle, dark violet at the end; 1 px thin (two, one a hair inside), glints travelling on it
  const u = t / 0.5;
  if (u < 1) {
    const r = (1 + Math.pow(u, 0.62) * 11.5) * k, a = Math.min(1, u * 10) * (1 - u ** 2.5);
    const c = u < 0.3 ? C[6] : u < 0.55 ? C[5] : u < 0.78 ? C[4] : C[3];
    thinRing(p, 0, 0, r, c, a, 0.95);
    thinRing(p, 0, 0, r - 1, u < 0.5 ? C[5] : C[3], 0.5 * a, 0.95);
    if (u < 0.5) p.disc(0, 0, r * 0.9, C[3], 0.18 * (1 - u * 2));
    for (let i = 0; i < 6; i++) {
      const g = (i / 6) * TAU + 0.6;
      p.light(Math.cos(g) * r, Math.sin(g) * r * 0.95, C[5], 0.3 * a);
    }
  }

  // the specks thrown off: violet streaks, fast and slowing (the model's fireplume at 67 px/s)
  for (let i = 0; i < 14; i++) {
    const R = rng(S, i), life = R.range(0.2, 0.38), q = t / life;
    if (q > 1) continue;
    const a = R.range(0, TAU), sp = R.range(55, 130) * k, drag = 2, f2 = (1 - Math.exp(-drag * t)) / drag, ve = Math.exp(-drag * t);
    const x = Math.cos(a) * sp * f2, y = Math.sin(a) * sp * f2 * 0.9;
    const al = 1 - q * q;
    streak(p, x, y, Math.cos(a) * sp * ve, Math.sin(a) * sp * ve, q < 0.4 ? C[6] : C[4], C[3], al, 4.5);
    p.light(x, y, C[4], 0.3 * (1 - q));
  }
  // the flecks: four slow red-violet motes drifting out and spinning down (the model's flare, 33 px/s)
  for (let i = 0; i < 5; i++) {
    const R = rng(S, 40, i), life = R.range(0.3, 0.5), q = t / life;
    if (q > 1 || t < 0.03) continue;
    const a = R.range(0, TAU), sp = R.range(14, 38) * k, x = Math.cos(a) * sp * t * 1.4, y = Math.sin(a) * sp * t * 1.4;
    tdot(p, x, y, q < 0.5 ? C[6] : C[4], 1 - q * q);
    p.light(x, y, C[5], 0.2 * (1 - q));
  }
}
