import { fit, seg, lerp, clamp, ease, burst, fly, TAU, WHITE } from "../../core/index.js";
import { tdot } from "./_lib.js";
import { FLASH, flare4, streakRing } from "./_rogue-control.js";

// The cheap shot's blow landing on a chest, read from the classic client's own impact (spells/cheapshot_impact_chest.m2, 1.5 s of
// sequence, under a second visible; it is the Kidney Shot's impact too): a white star flash (star2a_64) and a soft white glow
// (white_glow2) pulse at the chest, scaled up 1.35 -> 3.1 times in a quarter of a second; and two rings of radial streaks
// (shockwave10d, #ffa200 cooling to white, and shockwave10c, white through #f8c600 and back, additive) open from the middle, the
// first to 7 px wide and out, the second to 11 px wide, both gone by 0.7 s.
// On purpose: the rings open from the first frame (the client's wait 0.43 s of its own sequence) and are drawn about twice the
// client's size so they read at 1x; a few gold sparks are thrown off. Give it a red palette and it is the Backstab's impact
// (backstab_impact_chest.m2 is this model in red).

const D = 0.8;

export const meta = {
  name: "Cheap Shot hit",
  desc: "The cheap shot landing on a chest: a white star flash, two rings of orange-gold streaks bursting open and cooling to white, a few gold sparks. The stun's impact.",
  tags: ["classic", "rogue", "cheap shot", "kidney shot", "stun", "impact", "hit", "star", "ring", "flash", "one-shot"],
  size: [64, 56],
  origin: [32, 30],
  duration: D,
  loop: false,
  fps: 30,
  bg: "dark",
  // palette: the flash's ramp, dark to bright (gold by default); size: scale
  options: { palette: FLASH, size: 1, seed: 8 },
};

export function draw(p, t, o) {
  const C = fit(o.palette, 8), z = o.size, S = o.seed, cy = -13 * z;
  if (t >= D) return;

  // the soft glow, swelling fast and fading: the client's white_glow2 on its scale curve
  const gl = t < 0.12 ? ease.outQuad(t / 0.12) : 1 - seg(t, 0.12, 0.6);
  if (gl > 0) {
    p.glow(0, cy, (9 + 9 * seg(t, 0, 0.3)) * z, C[4], 0.55 * gl);
    p.glow(0, cy, 6 * z, WHITE, 0.55 * gl * gl);
  }

  // the star flash: four long arms and four short, popping then thinning; a white heart
  const f = t < 0.06 ? ease.outQuad(t / 0.06) : 1 - seg(t, 0.06, 0.42) ** 0.8;
  if (f > 0.04) flare4(p, 0, cy, (3 + 8 * f) * z, C, Math.min(1, f * 1.4));

  // the two rings of streaks: the gold one first and smaller, the white one a beat behind and bigger
  const r1 = seg(t, 0.04, 0.42), r2 = seg(t, 0.1, 0.62);
  if (r1 > 0 && r1 < 1) {
    const a = Math.min(1, (1 - r1) * 1.5) * Math.min(1, r1 * 8);
    streakRing(p, 0, cy, lerp(2, 9, ease.outQuad(r1)) * z, 3.2 * z, 16, a, (u) => (u > 0.55 ? C[6] : C[4]), S);
  }
  if (r2 > 0 && r2 < 1) {
    const a = Math.min(1, (1 - r2) * 1.4) * Math.min(1, r2 * 8);
    streakRing(p, 0, cy, lerp(3, 14, ease.outQuad(r2)) * z, 4.4 * z, 20, a, (u) => (u > 0.5 ? WHITE : C[5]), S + 31);
  }

  // gold sparks flung off, falling a little
  burst(9, S, (R) => {
    const b = R.range(0.02, 0.12), life = R.range(0.2, 0.38), age = t - b;
    if (age < 0 || age >= life) return;
    const g = R.range(0, TAU), sp = R.range(35, 80), q = age / life;
    const [x, y] = fly(0, cy, Math.cos(g) * sp * z, Math.sin(g) * sp * z * 0.9, age, 90, 2.2);
    tdot(p, x, y, q < 0.4 ? WHITE : C[5], 1 - q * q);
    p.light(x, y, C[4], 0.3 * (1 - q));
  });
}
