import { fit, stream, burst, fly, seg, ease, TAU, WHITE, hex, mix } from "../../core/index.js";
import { tdot } from "./_lib.js";
import { floorGlow } from "./_areas.js";

// Holy Fire landing at the target's feet, read from the classic client's own model (spells/flamestrike_impact.m2, on the target's base,
// a particle-only model of 6 s: the full Flamestrike, flamestrike_impact_base.m2, is the same fire with the pillar and the lava disc
// round it): one fire sprite (fire1, a billow of orange-yellow flame, untinted, additive, alpha 0.78 fading out), 4 px across, born on
// a one-yard line over the ground and rising on a negative gravity of 83 px/s^2 over 0.8 s. Two emitters feed it: a first, 200 a second
// from 0.27 s to 0.4 s (the flash: the fire jumps up), and a second at 200 a second from 0.33 s, off at 0.4 s, back on at 0.6 s and
// dying away in a straight line to nothing at 6 s, so the fire burns up, gutters and smoulders for the length of the burn.
// On purpose: the fire is born sooner (0.12 s, the flash is the impact's own) and burns out in about 2 s, not 6 (the burning body has its
// own damage-over-time loop, immolate-loop.js, which takes over); the sprite is drawn as a small billow of three rising puffs
// (yellow-white at the heart, orange, red at the rim) with embers flying off it.

const D = 3.0;
/** The client's fire: soot red, deep red, red, orange, orange-yellow, yellow, pale yellow, white. */
export const HOLY_FIRE = ["#1c0606", "#4a0b08", "#8e1208", "#d02a0a", "#f2761a", "#ffb02e", "#ffe48a", "#fffbe6"];

export const meta = {
  name: "Holy Fire (flames at the feet)",
  desc: "Holy Fire landing: a billow of flame jumps up from the target's feet, burns up in a column of flames and embers, and gutters out. One-shot.",
  tags: ["classic", "holy fire", "priest", "fire", "impact", "feet", "flames", "ground", "one-shot"],
  size: [64, 72],
  origin: [32, 56],
  duration: D,
  loop: false,
  fps: 30,
  bg: "ground",
  // w: the line the fire is born on (px); h: how far the flames rise (px); burn: how long the fire keeps burning (s)
  options: { palette: HOLY_FIRE, w: 14, h: 26, burn: 1.8, seed: 14 },
};

/** One fire sprite: a small billow at (x, y), r its radius, q its life 0..1 (heat), a its alpha. */
function billow(p, x, y, r, q, a, C) {
  // yellow-white at the heart while young, then orange, then red at the end of its life
  const heat = 1 - q;
  const rim = heat > 0.55 ? C[4] : heat > 0.25 ? C[3] : C[2], mid = heat > 0.6 ? C[5] : heat > 0.3 ? C[4] : C[3], core = heat > 0.7 ? C[7] : heat > 0.45 ? C[6] : C[5];
  p.disc(x, y, r, rim, 0.55 * a);
  p.disc(x, y - r * 0.15, r * 0.66, mid, 0.8 * a);
  if (heat > 0.2) p.disc(x, y - r * 0.3, r * 0.34, core, 0.9 * a);
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8), S = o.seed, H = o.h, W = o.w;
  const fall = o.burn;

  // the light on the ground and in the air while it burns
  const burnK = t < 0.12 ? 0 : Math.min(1, (t - 0.12) / 0.15) * (1 - ease.inQuad(seg(t, 0.45, 0.45 + fall)));
  if (burnK > 0.01) {
    floorGlow(p, 0, 0, W * 1.1, W * 0.4, C[4], 0.55 * burnK);
    p.glow(0, -H * 0.4, H * 0.7, C[4], 0.22 * burnK);
  }

  // the flash: 200 a second for 0.13 s at the start (a dozen flames thrown up fast)
  stream(t, 0.1, 0.26, 200, S, 0.8, (age, life, R) => {
    const q = age / life, x = R.range(-W / 2, W / 2), rise = H * 1.05 * (1 - (1 - q) ** 1.6) * R.range(0.8, 1.15), r = 3.2 * Math.min(1, q * 3) * (1 - 0.3 * q);
    billow(p, x * (1 - q * 0.35), -rise - 1, r, q, 0.9 * (1 - q * q), C);
    if (q < 0.5) p.light(x, -rise, C[5], 0.3 * (1 - q));
  });

  // the fire body: from 0.35 s, dying away in a straight line over `burn` seconds, born at 110 a second thinned by the taper
  stream(t, 0.35, 0.35 + fall, 110, S + 1, 0.8, (age, life, R) => {
    const born = t - age, density = 1 - (born - 0.35) / fall;
    if (R.next() > Math.max(0, density) ** 0.9) return;
    const q = age / life, x0 = R.range(-W / 2, W / 2) * (0.6 + 0.4 * density), rise = H * (0.45 + 0.55 * density) * (1 - (1 - q) ** 1.7) * R.range(0.8, 1.1);
    const x = x0 * (1 - 0.45 * q) + Math.sin(age * 8 + x0) * 0.8 * q, r = 2.6 * Math.min(1, q * 3.5) * (0.7 + 0.3 * density) * (1 - 0.25 * q);
    billow(p, x, -rise - 1, r, q, 0.8 * (1 - q * q) * (0.45 + 0.55 * density), C);
    if (q < 0.4) p.light(x, -rise, C[4], 0.2 * (1 - q) * density);
  });

  // embers flung up out of it and drifting
  burst(10, S + 2, (R) => {
    const t0 = R.range(0.14, 0.2 + fall * 0.8), life = R.range(0.5, 1.0), age = t - t0;
    if (age < 0 || age > life) return;
    const q = age / life, a = R.range(-Math.PI * 0.8, -Math.PI * 0.2), sp = R.range(18, 50) * (1 - (t0 - 0.14) / (fall + 0.2) * 0.6);
    const [x, y] = fly(R.range(-W / 2, W / 2) * 0.7, -2, Math.cos(a) * sp * 0.5, Math.sin(a) * sp, age, -20, 1.6);
    tdot(p, x, y, q < 0.3 ? WHITE : q < 0.65 ? C[6] : C[4], 1 - q * q);
    if (q < 0.5) p.light(x, y, C[4], 0.22 * (1 - q));
  });

  // the flash's bright burst at the foot as it jumps
  if (t > 0.1 && t < 0.3) {
    const k = 1 - seg(t, 0.1, 0.3);
    p.glow(0, -4, 18 * (1 - k * 0.4), C[6], 0.55 * k);
    p.glow(0, -3, 7, WHITE, 0.4 * k);
  }
}
