import { fit, burst, stream, smooth, seg, ease, TAU, WHITE, mix, hex, clamp } from "../../core/index.js";
import { SCHOOL, tdot, twinkle } from "./_lib.js";
import { floorGlow } from "./_areas.js";

// Consecration's cast, read from the classic client's own model (spells/holy_precast_uber_base.m2, 1.07 s, at the caster's feet;
// the hands carry holy_precast_high_hand while it is cast): the light gathers into the feet. A ring (shockwave10c, a ring of radial
// streaks, #ff8400 -> #ffd800) 14 px across x1.75 stands upright round the feet and falls flat onto the ground while it shrinks to
// 8 px, fading in and out in 0.8 s; a soft golden ring (yellow_glowdgold, 25 px) lies on the ground; two golden ribbons
// (ribbonblur1bd_gold, 1bea) spiral down from two yards over the caster to his feet, wider than he is at the top (2 yd, 24 px) and
// closing in to a yard, a half turn each, on the opposite sides, turning slowly; two short ribbons wind round the feet at half a
// yard, a gentle helix; and the particles: a shell of gold specks (400 a second for 0.83 s) pulled in to the feet at 20 px/s,
// spinning stars (star5a) pulled in with them, and a glitter (150 a second) rising off the feet at 17 px/s.
// On purpose: the ribbons are a little longer and brighter so they read as ribbons at 28 px a body; the glitter and the specks are
// a few dozen of each; the ring on the ground fades in and out where the client's is cut at the end of the model.

const D = 1.3;
/** The floor's squash. */
const SY = 0.36;

export const meta = {
  name: "Consecration cast (light gathers into the feet)",
  desc: "Consecration's cast: two golden ribbons spiral down to the feet, a ring of streaks falls flat on the ground, gold specks are pulled in and a glitter rises.",
  tags: ["classic", "holy", "paladin", "consecration", "cast", "ribbon", "spiral", "ground", "gather", "one-shot"],
  size: [96, 84],
  origin: [48, 66],
  duration: D,
  loop: false,
  fps: 30,
  bg: "ground",
  // palette: the holy gold; h: the caster's height (the ribbons start two yards over the feet: 24 px)
  options: { palette: SCHOOL.holy, h: 28, seed: 33 },
};

/** The big ribbons' path from over the caster to his feet: radius and height in yards, each 0..1 along it (the client's own strip). */
const RIB_R = [1.94, 2.01, 2.05, 2.05, 1.99, 1.87, 1.69, 1.45, 1.17, 0.89, 0.66];
const RIB_H = [1.87, 1.76, 1.59, 1.36, 1.11, 0.84, 0.59, 0.37, 0.21, 0.12, 0.1];
const at = (a, u) => {
  const x = clamp(u) * (a.length - 1), i = Math.min(a.length - 2, Math.floor(x));
  return a[i] + (a[i + 1] - a[i]) * (x - i);
};

/**
 * The big ribbons (two, on opposite sides), a band of height `wid` laid along a helix from over the caster down to the floor.
 * back: the half of it behind the body (far side of the turn), else the near half.
 */
function ribbons(p, t, o, C, back) {
  const e = smooth(0, 0.12, t) * (1 - smooth(0.62, 0.86, t));
  if (e <= 0.01) return;
  // the whole spiral closes in on the feet while it turns
  const close = ease.inOutQuad(seg(t, 0.05, 0.8)), spin = t * TAU * 0.9;
  for (let k = 0; k < 2; k++) {
    const N = 46;
    for (let i = 0; i <= N; i++) {
      const s = i / N, r = at(RIB_R, s) * 12 * (1 - 0.6 * close) * (1 - 0.2 * (1 - s) * close), hy = at(RIB_H, s) * 12 * (1 - 0.8 * close) + 1;
      // the angle runs 140 degrees along the strip, the second ribbon half a turn behind the first
      const th = -3.04 + s * 2.46 + k * Math.PI + spin;
      const depth = Math.sin(th);
      if (depth < 0 !== back) continue;
      const x = Math.cos(th) * r, y = -hy + depth * r * SY;
      // the head (low end) is the bright end, the tail over the head thins away
      const a = (0.3 + 0.7 * s) * e * (depth < 0 ? 0.6 : 1), w = (0.32 + 0.23 * (1 - s)) * 12 * (1 - 0.45 * close);
      const h2 = Math.max(1, Math.round(w / 2));
      for (let d = -h2; d <= h2; d++) {
        const u = Math.abs(d) / (h2 + 0.5), c = u < 0.34 ? (s > 0.8 ? WHITE : C[5]) : u < 0.7 ? C[4] : C[3];
        tdot(p, x, y + d, c, Math.min(1, a * 1.25) * (1 - u * 0.45));
      }
      if (i % 3 === 0) p.light(x, y, C[4], 0.22 * a);
    }
  }
}

/** The two small ribbons winding round the feet (a half turn each, half a yard out, rising a quarter of a yard). */
function helix(p, t, C, back) {
  const e = smooth(0, 0.1, t) * (1 - smooth(0.45, 0.8, t)) * 0.85;
  if (e <= 0.01) return;
  const spin = t * TAU * 1.1;
  for (let k = 0; k < 2; k++)
    for (let i = 0; i <= 18; i++) {
      const s = i / 18, th = -1.1 + s * 3 + k * Math.PI + spin, depth = Math.sin(th);
      if (depth < 0 !== back) continue;
      const r = (0.7 - 0.22 * s) * 12, x = Math.cos(th) * r, y = -(0.1 + 0.28 * (1 - s)) * 12 + depth * r * SY;
      const a = Math.sin(s * Math.PI) * e * (depth < 0 ? 0.6 : 1);
      tdot(p, x, y, C[6], a);
      tdot(p, x, y - 1, C[5], a * 0.7);
    }
}

export function drawBack(p, t, o) {
  const C = fit(o.palette, 8);
  // the soft golden ring lying on the ground (1.1 yd across x1.11 -> 1), constant in the client; here it also fades in and out
  const ring = smooth(0, 0.1, t) * (1 - smooth(0.85, 1.15, t)), rr = 12.5 * (1.11 - 0.11 * seg(t, 0, 0.37));
  if (ring > 0.01) {
    const n = Math.ceil(rr * TAU * 1.3);
    for (let b = 0; b < 3; b++)
      for (let i = 0; i < n; i++) {
        const g = (i / n) * TAU, rb = rr - b * 0.9;
        tdot(p, Math.cos(g) * rb, Math.sin(g) * rb * SY, b === 0 ? C[5] : b === 1 ? C[4] : C[3], ring * (0.75 - b * 0.18) * (Math.sin(g) < 0 ? 0.65 : 1));
      }
    floorGlow(p, 0, 0, rr * 1.35, rr * 1.35 * SY * 1.2, C[4], 0.45 * ring);
    p.glow(0, -2, 15, C[4], 0.3 * ring);
  }
  helix(p, t, C, true);
  ribbons(p, t, o, C, true);
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8);
  ribbons(p, t, o, C, false);
  helix(p, t, C, false);

  // the ring of streaks: it stands upright round the feet and falls flat as it shrinks (the client's bone turns 90 degrees about
  // the horizontal in 0.83 s and scales x1.75 -> x1), in and out on its own weight
  const wr = t < 0.333 ? t / 0.333 : Math.max(0, 1 - (t - 0.333) / 0.5);
  if (wr > 0.01) {
    const u = ease.inOutQuad(seg(t, 0, 0.83)), R = 8.3 * (1.75 - 0.75 * u), phi = (Math.PI / 2) * u;
    const col = mix(C[4], C[6], clamp(t / 0.33));
    const n = Math.ceil(R * TAU * 1.6);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU, ca = Math.cos(a), sa = Math.sin(a);
      const x = ca * R, y = -1 + sa * R * (Math.cos(phi) + Math.sin(phi) * SY);
      // the rim in short radial dashes, as the client's texture is (a ring of streaks)
      const dash = Math.sin(a * 22) > -0.25 ? 1 : 0.35;
      tdot(p, x, y, col, wr * dash * 0.95);
      if (Math.sin(a * 22) > 0.3) tdot(p, x * 0.88, -1 + sa * R * 0.88 * (Math.cos(phi) + Math.sin(phi) * SY), C[5], wr * 0.6);
    }
    p.glow(0, -1, R * 1.3, C[4], 0.2 * wr);
  }

  // the shell of gold specks pulled in to the feet (400 a second for 0.83 s, 20 px/s, a short life), and the stars with them
  stream(t, 0, 0.83, 38, o.seed, 0.4, (age, life, R) => {
    const q = age / life, a = R.range(0, TAU), el = R.range(-0.2, 1), r0 = R.range(8, 11), r = r0 * (1 - 0.8 * ease.outQuad(q));
    const x = Math.cos(a) * r, y = -2 + Math.sin(a) * r * 0.55 - el * 5 * (1 - q);
    const c = q < 0.3 ? C[4] : q < 0.75 ? C[5] : WHITE;
    tdot(p, x, y, c, Math.sin(Math.min(1, q * 1.4) * Math.PI) * 0.95);
    if (q > 0.55) tdot(p, x * 0.7, y * 0.7, C[6], 0.6 * (1 - q));
    p.light(x, y, C[4], 0.3 * (1 - q));
  });
  burst(6, o.seed + 1, (R) => {
    const t0 = R.range(0.02, 0.5), life = R.range(0.55, 0.8), q = (t - t0) / life;
    if (q < 0 || q > 1) return;
    const a = R.range(0, TAU), r = R.range(7, 10) * (1 - 0.85 * ease.outCubic(q));
    twinkle(p, Math.cos(a) * r, -3 + Math.sin(a) * r * 0.6, 1 + Math.round(Math.sin(q * Math.PI)), C, Math.sin(q * Math.PI));
  });

  // the glitter rising off the feet (150 a second, 17 px/s, 1 s of life), thinning as it climbs
  stream(t, 0.02, 0.75, 26, o.seed + 2, 0.4 + 0.0, (age, life, R) => {
    const q = age / life, x = R.range(-0.28, 0.28) * 14 + Math.sin(q * 6 + R.range(0, TAU)) * 1.1, y = -1 - q * R.range(8, 14) * 2;
    const a = Math.sin(q * Math.PI) * 0.95 * (1 - smooth(1.0, 1.2, t));
    tdot(p, x, y, q < 0.25 ? WHITE : q < 0.6 ? C[6] : C[4], a);
    if (q < 0.5) tdot(p, x, y + 1, C[5], a * 0.55);
    p.light(x, y, C[4], 0.22 * a);
  });

  // the flash where it lands at the feet, as the ring lies flat and the ribbons arrive
  const fl = seg(t, 0.6, 0.85) * (1 - seg(t, 0.85, 1.15));
  if (fl > 0.01) p.glow(0, -2, 17, C[5], 0.5 * fl);
}
