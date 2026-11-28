import { fit, noise2, smooth, ease, mix, hex } from "../../core/index.js";
import { floorGlow } from "./_areas.js";

// Psychic Scream's cast, and the warrior's Intimidating Shout's (the client gives them the same model), read from the classic client's
// spells/intimidatingshout_cast_base.m2, on the base of the caster for 0.9 s: no particles, three flat quads lying on the ground, each
// with the same grey texture (shockwavewater1, additive: a ring with a black hollow and a ragged, watery band of wisps round it),
// swelling from 0.9 yd across to five times that, the first at once and over 0.67 s, the third from 0.13 s, the second from 0.23 s
// and ending with the others at 0.9 s. The texture is grey; the model has no tint, so it is the shout's pale, cold shockwave. Here the
// rings are a little wider than the client's (`reach`, 30 px for a client radius of 2.3 yd = 27 px) and lit at their rim so that they
// read on the ground at game size, and a faint pool of light lies under the caster as they go out.

const D = 1.05;

export const meta = {
  name: "Intimidating Shout / Psychic Scream (cast)",
  desc: "Three pale ragged shockwave rings swelling out of the caster's feet on the ground, one after another, with a faint pool of light under him.",
  tags: ["classic", "priest", "psychic scream", "intimidating shout", "warrior", "shout", "scream", "cast", "ring", "nova", "ground", "one-shot"],
  size: [96, 56],
  origin: [48, 34],
  duration: D,
  loop: false,
  fps: 30,
  bg: "dark",
  actor: 2,
  // palette: the rings' tones, dark to bright (the client's grey, a cool lean); reach: the last ring's radius in px; seed: the wisps'
  options: { palette: null, reach: 30, seed: 5 },
};

/** The texture's greys, dark to bright, with a faint cool cast. */
export const SHOUT = ["#0a0a10", "#26262f", "#4a4a58", "#74748a", "#a0a0b8", "#c8c8dc", "#e8e8f4", "#ffffff"];
meta.options.palette = SHOUT;

// the client's three quads: when each starts and stops swelling (s)
const RINGS = [
  { t0: 0.0, t1: 0.667, end: 0.9 },
  { t0: 0.133, t1: 0.8, end: 0.9 },
  { t0: 0.233, t1: 0.9, end: 0.9 },
];
const SY = 0.34;

function ring(p, t, o, C, k, half) {
  const { t0, t1, end } = RINGS[k];
  if (t < t0 || t > end + 0.1) return;
  const q = smooth(t0, t1, t), R = o.reach * (0.2 + 0.8 * ease.outQuad(q)), inner = R * 0.52;
  // fades in at once, thins as it swells, gone by the end
  const env = Math.min(1, (t - t0) / 0.07) * (1 - smooth(t1 - 0.2, end + 0.1, t)) * (1 - q * 0.5);
  if (env <= 0.02 || R < 3) return;
  const ry = R * SY, seed = o.seed + k * 7;
  p.each(-R - 1, -ry - 1, R + 1, ry + 1, (x, y, sx, sy) => {
    if ((y < 0) !== half) return;
    const rho = Math.sqrt((x / R) ** 2 + (y / ry) ** 2), th = Math.atan2(y / SY, x);
    if (rho > 1.04 || rho < inner / R) return;
    // the band: bright at its rim, thinning inward, torn into wisps by the noise (turning slowly as the ring swells)
    const u = (rho - inner / R) / (1 - inner / R), wob = noise2(th * 2.6 + t * 1.4, u * 3.4, seed), wob2 = noise2(th * 5 - t * 2, u * 7, seed + 3);
    const edge = rho > 1 ? Math.max(0, 1 - (rho - 1) / 0.04) : 1;
    const body = (u ** 1.6) * (0.35 + 0.9 * wob) * (0.7 + 0.5 * wob2) * edge;
    const rim = rho > 0.9 && rho <= 1 ? 0.35 * (0.5 + wob) : 0;
    const v = Math.min(1, (body + rim) * 1.3) * env;
    if (v < 0.07) return;
    const c = v > 0.75 ? C[7] : v > 0.55 ? C[6] : v > 0.4 ? C[5] : v > 0.27 ? C[4] : v > 0.16 ? C[3] : C[2];
    p.blendPx(sx, sy, c, Math.min(0.95, 0.35 + v * 0.8));
  });
}

export function drawBack(p, t, o) {
  const C = fit(o.palette, 8);
  // the pool of light under the caster, swelling with the first ring
  const k = smooth(0, 0.1, t) * (1 - smooth(0.4, 0.95, t));
  floorGlow(p, 0, 0, o.reach * 0.9, o.reach * 0.9 * SY, mix(C[4], hex("#8c78ff"), 0.4), 0.28 * k);
  for (let i = 0; i < RINGS.length; i++) ring(p, t, o, C, i, true);
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8);
  for (let i = 0; i < RINGS.length; i++) ring(p, t, o, C, i, false);
  // a flash of light at the first ring's edge as it leaves the feet
  if (t < 0.18) p.glow(0, -2, 12, C[6], 0.35 * (1 - t / 0.18));
}
