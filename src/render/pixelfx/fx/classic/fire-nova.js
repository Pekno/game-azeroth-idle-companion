import { fit, burst, seg, ease, smooth, noise2, hash, mix, hex, TAU, WHITE, clamp, fly } from "../../core/index.js";
import { tdot, twinkle, puff } from "./_lib.js";
import { floorGlow, dotEllipse } from "./_areas.js";
import { ember } from "../fire/_lib.js";

// Fire Nova Totem's explosion, read from the classic client's own spell model (spells/firenova_area.m2, played at the totem's
// base, 867 ms): two flat shockwave rings lie on the floor and swell out of the totem at once (shockwave1red, a hot disc whose
// rim runs out in orange streaks, tinted white-yellow → yellow, to ×30.7 = 9 yd across in 0.67 s; shockwave10b2, a ring of fine
// radial streaks, tinted orange-red, to ×46 = 14 yd by 0.87 s) while they turn (59° and 57°); and dust1_a and blobs2 (a deep red
// haze, #b70000 → #ffb300 → #944500, 0.2 to 0.6 alpha) are thrown out flat at 33 px/s, swelling from nothing to 17 px.
// What it leaves on the bodies it burns is fire-nova-hit.js (the client's firenova_state.m2).
// Frost Nova's client ring (frost-nova.js) is the same model with another skin: this is its fire sibling, the two rings running to
// the nova's reach, streaked and turning, a hot flash at the totem's foot, the haze thrown out flat, and a few embers where the
// front passes. The client's rings are gone in 0.87 s; they fade a little later here so the burst reads at game speed.

const D = 1;
/** The floor's squash, as frost-nova's. */
const SY = 0.32;

export const meta = {
  name: "Fire Nova (client)",
  desc: "Fire Nova Totem's blast: two turning shockwave rings of orange streaks race out over the floor from the totem's foot, a red haze before them, a few embers.",
  tags: ["classic", "fire", "nova", "fire nova", "totem", "shaman", "shockwave", "ground", "aoe", "one-shot"],
  size: [160, 96],
  origin: [80, 70],
  duration: D,
  loop: false,
  fps: 30,
  bg: "ground",
  actor: 2,
  // reach: the outer ring's radius on the floor (px)
  options: { palette: null, reach: 56, seed: 4 },
};

/** The client's Fire Nova, dark to bright: soot, deep red (#8a0000), red-orange, the haze's orange, amber, the first ring's yellow, white. */
export const FIRE_NOVA = ["#200608", "#600a0a", "#b21414", "#e8441a", "#ff8a24", "#ffc23a", "#fff2a0", "#ffffff"];
meta.options.palette = FIRE_NOVA;

/** The two rings: their reach as a share of the outer's (the client's 30.7 : 46), when they arrive, their turn (rad) over the burst, their alpha. */
const RINGS = [
  { k: 0.667, t1: 0.67, turn: 1.0, a: 1, hot: true },
  { k: 1, t1: 0.87, turn: 0.97, a: 0.9, hot: false },
];
/** Rings are gone by here (the client's 0.87 s, a little later so they read). */
const FADE0 = 0.3, FADE1 = 0.95;

const radius = (t, ring, R) => R * ring.k * ease.outCubic(seg(t, 0, ring.t1));
const fadeOf = (t) => 1 - smooth(FADE0, FADE1, t);

/** A ring: a hot disc whose rim is run out in radial streaks (the first), or a ring of streaks (the second), turning; only its far half (back) or its near half. */
function ring(p, t, o, C, back, rg, ri) {
  const R = o.reach, r = radius(t, rg, R), k = fadeOf(t) * rg.a;
  if (r < 1.5 || k <= 0.01) return;
  const turn = rg.turn * (t / 0.87);
  const ry = r * SY;
  p.shade(-r - 1, back ? -ry - 1 : 0, r + 1, back ? 0 : ry + 1, (x, y, out) => {
    if ((y < 0) !== back) return;
    const fy = y / SY, d = Math.hypot(x, fy) / r;
    if (d > 1) return;
    const g = Math.atan2(fy, x) + turn;
    // the streaks: radial spokes, long toward the rim
    const spoke = noise2(g * 9 + ri * 4.3, 2.7 + ri, o.seed) * 0.5 + 0.5 + (hash(Math.floor((g / TAU) * 54 + 540), ri, o.seed) & 255) / 640;
    if (d > 0.9) {
      // the rim: a lit edge, white-yellow while it races out
      const hot = rg.hot ? C[6] : C[5];
      tdot(p, x, y, t < 0.2 && rg.hot ? WHITE : d > 0.96 ? hot : C[5], k * (d > 0.96 ? 0.95 : 0.65));
      out.l = rg.hot ? C[5] : C[4];
      out.k = 0.32 * k;
      return;
    }
    if (rg.hot) {
      // the hot disc: a pale centre, orange streaks toward the rim
      const band = 0.25 + 0.7 * ((d - 0.15) / 0.75);
      if (d > 0.15 && spoke * (0.6 + d * 0.6) > 0.7 + (1 - band) * 0.4) {
        tdot(p, x, y, spoke > 1.05 ? C[6] : spoke > 0.9 ? C[5] : C[4], k * clamp(band + 0.2));
        out.l = C[4];
        out.k = 0.28 * k * band;
        return;
      }
      tdot(p, x, y, d < 0.45 ? C[5] : C[4], k * (0.28 - 0.1 * d));
      return;
    }
    const band = 0.34 + 0.55 * ((d - 0.5) / 0.4);
    if (d > 0.5 && spoke * (0.55 + d * 0.6) > 0.8 + (1 - band) * 0.5) {
      tdot(p, x, y, spoke > 1.05 ? C[5] : spoke > 0.9 ? C[4] : C[3], k * clamp(band + 0.1));
      out.l = C[3];
      out.k = 0.25 * k * band;
      return;
    }
    // between the spokes, a faint red wash
    if (d > 0.45) tdot(p, x, y, C[2], k * 0.1 * d);
  });
}

/** The haze (dust1_a, blobs2): deep red and amber puffs thrown out low over the floor ahead of the rings, growing as they go. */
function haze(p, t, o, C, back) {
  const R = o.reach;
  burst(16, o.seed + 1, (Rn) => {
    const t0 = Rn.range(0, 0.18), life = Rn.range(0.55, 0.85), u = t - t0;
    if (u < 0 || u > life) return;
    const g = Rn.range(0, TAU);
    if ((Math.sin(g) < 0) !== back) return;
    const q = u / life, d = R * Rn.range(0.5, 1.0) * ease.outCubic(Math.min(1, u / 0.6));
    const x = Math.cos(g) * d, y = Math.sin(g) * d * SY - Rn.range(1, 5) - 4 * q;
    const a = Math.sin(q * Math.PI) * Rn.range(0.2, 0.4);
    puff(p, x, y, 1.4 + 3.2 * ease.outQuad(q), mix(C[3], C[4], Rn.next()), C[5], a * 0.55);
    p.glow(x, y, 5 + 6 * q, C[4], a * 0.9);
  });
}

/** A few embers thrown up where the first ring's front passes. */
function embers(p, t, o, C, back) {
  const R = o.reach;
  burst(9, o.seed + 2, (Rn, i) => {
    const g = (i / 9) * TAU + Rn.range(-0.3, 0.3);
    if ((Math.sin(g) < 0) !== back) return;
    const d = R * Rn.range(0.35, 0.9), t0 = 0.67 * ease.inCubic(d / R) * 0.55 + 0.03;
    const u = t - t0;
    if (u < 0 || u > 0.7) return;
    const q = u / 0.7, [x, y] = fly(Math.cos(g) * d, Math.sin(g) * d * SY, Rn.range(-6, 6), -Rn.range(20, 38), u, 60, 1.5);
    ember(p, x, y, 1 - q, 1, [C[7], C[6], C[4], C[2]], Rn.range(0, 40) + q * 30);
  });
}

/** The flash at the totem's foot: a white-yellow heart and a cross of light, gone in 0.2 s. */
function blast(p, t, o, C) {
  const cy = -4;
  p.glow(0, cy, 34, C[4], 0.8 * Math.exp(-t * 7));
  p.glow(0, cy, 22, C[6], 0.55 * Math.exp(-t * 9));
  if (t < 0.18) {
    const q = t / 0.18, L = Math.round(11 * (1 - q)) + 2;
    for (let s = 1; s <= L; s++) {
      const c = s < L * 0.4 ? WHITE : C[6], a = 1 - s / (L + 1);
      tdot(p, s * 1.3, cy, c, a);
      tdot(p, -s * 1.3, cy, c, a);
    }
  }
}

export function drawBack(p, t, o) {
  const C = fit(o.palette, 8), R = o.reach, k = fadeOf(t);
  floorGlow(p, 0, 0, R * 1.05, R * 1.05 * SY, C[3], 0.4 * k * (1 - 0.4 * seg(t, 0, 0.3)));
  RINGS.forEach((rg, i) => ring(p, t, o, C, true, rg, i));
  haze(p, t, o, C, true);
  embers(p, t, o, C, true);
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8), R = o.reach, k = fadeOf(t);
  RINGS.forEach((rg, i) => ring(p, t, o, C, false, rg, i));
  const r1 = radius(t, RINGS[1], R) + 1;
  dotEllipse(p, 0, 0, r1, r1 * SY, C[6], 0.45 * k * (1 - seg(t, 0.1, 0.5)), false);
  haze(p, t, o, C, false);
  embers(p, t, o, C, false);
  blast(p, t, o, C);
  // a few glints over the rings
  burst(10, o.seed + 3, (Rn) => {
    const t0 = Rn.range(0.05, 0.5), life = Rn.range(0.2, 0.35), u = t - t0;
    if (u < 0 || u > life) return;
    const q = u / life, g = Rn.range(0, TAU), d = R * Rn.range(0.3, 0.95) * ease.outCubic(Math.min(1, t / 0.6));
    if (Math.sin(g) < 0) return;
    twinkle(p, Math.cos(g) * d, Math.sin(g) * d * SY - 2, 1 + Math.round(Math.sin(q * Math.PI) * 1.2), C, Math.sin(q * Math.PI) * k);
  });
}
