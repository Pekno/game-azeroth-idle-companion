import { fit, burst, seg, ease, smooth, noise2, hash, mix, hex, TAU, WHITE, clamp } from "../../core/index.js";
import { tdot, twinkle, puff } from "./_lib.js";
import { floorGlow, dotEllipse } from "./_areas.js";

// Frost Nova, read from the classic client's own cast model (spells/frost_nova_area.m2, at the caster's base, 867 ms): no icicles, no
// dome. Three flat shockwave rings lie on the floor (shockwave1blue, shockwave10c2, shockwave10b2: a pale disc whose rim runs out
// in radial blue streaks), mesh-tinted #d5d5ff, swelling out of the caster at once (the first to ×48, 6.7 yd across, in 0.67 s; the
// others to ×18 and ×41 by 0.87 s) while they turn (45°, 20° and 33° about the vertical); and dust1_a puffs (a violet-blue haze,
// #302e5f → #817bff → #c2bfff, 0.2 to 0.4 alpha, growing from nothing to 10 px) fly out low over the floor at 33 px/s.
// The ice that stays on the bodies it roots is frozen.js (the client's frost_nova_state.m2), not this.
// Here the three rings run to the nova's reach, streaked and turning, a white-blue flash at the caster's feet, the haze thrown out
// flat, and a few small crystals (five, where the library's nova raised twenty) popping up where the front passes and sinking again.
// The client's rings are gone in 0.87 s; they fade a little later here so the burst reads at game speed.

const D = 1;
/** The floor's squash, as arcane-explosion's. */
const SY = 0.32;

export const meta = {
  name: "Frost Nova (client)",
  desc: "Frost Nova: three turning shockwave rings of blue streaks race out over the floor from the caster, a haze before them, a few small ice crystals.",
  tags: ["classic", "frost", "ice", "nova", "frost nova", "shockwave", "ground", "aoe", "one-shot"],
  size: [144, 96],
  origin: [72, 70],
  duration: D,
  loop: false,
  fps: 30,
  bg: "ground",
  actor: 2,
  // reach: the first ring's radius on the floor (px)
  options: { palette: null, reach: 34, seed: 4 },
};

/** The client's Frost Nova, dark to bright: night blue, deep blue, #4a4fd6, the haze's #817bff, periwinkle, the rings' #d5d5ff, white. */
export const FROST_NOVA = ["#0a1030", "#17247a", "#3640c8", "#6a74f4", "#9aa6ff", "#c6ccff", "#e8ecff", "#ffffff"];
meta.options.palette = FROST_NOVA;

/** The three rings: their reach as a share of the first's (the client's 48 : 18 : 41), when they arrive, their turn (rad) over the burst. */
const RINGS = [
  { k: 1, t1: 0.67, turn: 0.8, a: 1 },
  { k: 0.375, t1: 0.87, turn: 0.35, a: 0.75 },
  { k: 0.85, t1: 0.87, turn: 0.58, a: 0.85 },
];
/** Rings are gone by here (the client's 0.87 s, a little later so they read). */
const FADE0 = 0.3, FADE1 = 0.95;

const radius = (t, ring, R) => R * ring.k * ease.outCubic(seg(t, 0, ring.t1));
const fadeOf = (t) => 1 - smooth(FADE0, FADE1, t);

/** A ring: a pale disc whose rim is run out in radial streaks, turning; only its far half (back) or its near half. */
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
      // the rim: a lit edge, white while it races out
      tdot(p, x, y, t < 0.2 ? WHITE : d > 0.96 ? C[6] : C[5], k * (d > 0.96 ? 0.9 : 0.6));
      out.l = C[5];
      out.k = 0.3 * k;
      return;
    }
    const band = 0.34 + 0.55 * ((d - 0.4) / 0.5);
    if (d > 0.4 && spoke * (0.55 + d * 0.6) > 0.78 + (1 - band) * 0.5) {
      const v = spoke;
      tdot(p, x, y, v > 1.05 ? C[6] : v > 0.9 ? C[5] : C[4], k * clamp(band + 0.15));
      out.l = C[4];
      out.k = 0.25 * k * band;
      return;
    }
    // between the spokes, the disc: a faint pale blue wash, thinner toward the middle
    tdot(p, x, y, d > 0.6 ? C[3] : C[2], k * (0.1 + 0.2 * d));
  });
}

/** The haze (dust1_a): soft violet-blue puffs thrown out low over the floor ahead of the rings, growing as they go. */
function haze(p, t, o, C, back) {
  const R = o.reach;
  burst(16, o.seed + 1, (Rn) => {
    const t0 = Rn.range(0, 0.18), life = Rn.range(0.55, 0.85), u = t - t0;
    if (u < 0 || u > life) return;
    const g = Rn.range(0, TAU);
    if ((Math.sin(g) < 0) !== back) return;
    const q = u / life, d = R * Rn.range(0.55, 1.05) * ease.outCubic(Math.min(1, u / 0.6));
    const x = Math.cos(g) * d, y = Math.sin(g) * d * SY - Rn.range(1, 5) - 4 * q;
    const a = Math.sin(q * Math.PI) * Rn.range(0.16, 0.3);
    puff(p, x, y, 1.5 + 3.5 * ease.outQuad(q), mix(C[4], C[5], Rn.next()), C[6], a);
    p.glow(x, y, 4 + 5 * q, C[4], a * 0.5);
  });
}

/** The few crystals: popped up along the first ring's front, small, then sinking back into the floor. */
function crystals(p, t, o, C, back) {
  const R = o.reach;
  burst(5, o.seed + 2, (Rn, i) => {
    const g = (i / 5) * TAU + Rn.range(-0.35, 0.35);
    if ((Math.sin(g) < 0) !== back) return;
    const d = R * Rn.range(0.5, 0.9), t0 = 0.67 * ease.inCubic(d / R) * 0.55 + 0.05;
    const u = t - t0;
    if (u < 0 || u > 0.75) return;
    const up = ease.outBack(seg(u, 0, 0.12), 2.2) * (1 - ease.inQuad(seg(u, 0.4, 0.75)));
    const hgt = Rn.range(5, 9) * up, x = Math.cos(g) * d, y = Math.sin(g) * d * SY;
    if (hgt < 1.5) return;
    crystal2(p, x, y, hgt, Rn.range(3, 4.5), Rn.range(-1.2, 1.2), C, u < 0.05);
  });
}

/** A small faceted crystal standing on (x, base): a lit left face, a dark right one, a pale tip (a tiny `crystal`). */
function crystal2(p, x, base, h, w, lean, C, white) {
  const rows = Math.ceil(h);
  for (let j = 0; j < rows; j++) {
    const u = j / h, half = Math.max(0.5, (w / 2) * (1 - u) + 0.3), cx = x + lean * u, y = base - j;
    for (let d = -Math.ceil(half); d <= Math.ceil(half); d++) {
      if (Math.abs(d) > half + 0.3) continue;
      const c = white ? WHITE : u > 0.85 ? WHITE : d < 0 ? C[6] : d === 0 ? C[5] : C[3];
      tdot(p, cx + d, y, c, 0.95);
    }
  }
}

/** The flash at the caster's feet: a white-blue heart and a cross of light, gone in 0.2 s. */
function blast(p, t, o, C) {
  const cy = -4;
  p.glow(0, cy, 34, C[4], 0.8 * Math.exp(-t * 7));
  p.glow(0, cy, 22, C[6], 0.5 * Math.exp(-t * 9));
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
  floorGlow(p, 0, 0, R * 1.05, R * 1.05 * SY, C[3], 0.35 * k * (1 - 0.4 * seg(t, 0, 0.3)));
  RINGS.forEach((rg, i) => ring(p, t, o, C, true, rg, i));
  haze(p, t, o, C, true);
  crystals(p, t, o, C, true);
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8), R = o.reach, k = fadeOf(t);
  RINGS.forEach((rg, i) => ring(p, t, o, C, false, rg, i));
  dotEllipse(p, 0, 0, radius(t, RINGS[0], R) + 1, (radius(t, RINGS[0], R) + 1) * SY, C[6], 0.45 * k * (1 - seg(t, 0.1, 0.5)), false);
  haze(p, t, o, C, false);
  crystals(p, t, o, C, false);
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
