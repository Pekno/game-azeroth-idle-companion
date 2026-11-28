import { fit, burst, stream, fly, flyV, smooth, seg, ease, noise2, hash, TAU, WHITE, mix, hex, clamp } from "../../core/index.js";
import { tdot } from "./_lib.js";
import { floorGlow, dotEllipse, hazeEllipse } from "./_areas.js";

// Blast Wave and every Fire Nova, read from the classic client's own model (spells/firenova_area.m2, 0.87 s, at the caster's feet,
// played on the cast and again on each body it strikes; its hands carry fire_precast_hand and each body hit takes
// firenova_state's embers): two meshes lie on the floor and swell as they turn, the first a disc of white fire with orange streaks
// at its rim (shockwave1red) reaching 9.5 yd across, the second a ring of white radial streaks (shockwave10b2) reaching 14 yd, and
// 250 to 500 puffs a second of red and gold dust (dust1_a, #b70000 → #ffb300 → brown; blobs2, red → orange) fly out flat over the
// ground for 0.6 s, growing from nothing to 17 px and thinning out: a wall of fire smoke racing across the floor.
// Here the disc is the near and far halves of an ellipse on the floor (the scene is seen from the side) with the streaks turning on
// it, the ring runs out ahead of it, and the smoke is soft puffs rolling out of it and curling up; a flash and sparks at the body.
// The client holds it 0.87 s; the smoke lingers a little longer here so it reads at game speed.

const D = 1.0;
/** The floor's squash and how long the disc takes to grow. */
const SY = 0.32, GROW = 0.3;

export const meta = {
  name: "Blast Wave (fire nova)",
  desc: "Blast Wave and Fire Nova: a disc of white fire swells over the floor round the caster, a ring of streaks runs ahead of it and red smoke rolls across the ground.",
  tags: ["classic", "mage", "blast wave", "fire nova", "fire", "nova", "ring", "ground", "aoe", "one-shot"],
  size: [144, 96],
  origin: [72, 70],
  duration: D,
  loop: false,
  fps: 30,
  bg: "ground",
  actor: 2,
  // reach: the ring's radius on the floor (px)
  options: { palette: null, reach: 38, seed: 3 },
};

/** The client's fire nova, dark to bright: ember black, blood red, red, flame, orange, gold, pale gold, white. */
export const BLAST_FIRE = ["#1c0606", "#560a08", "#a80c0c", "#e03a10", "#ff7a1a", "#ffb42e", "#ffe28a", "#ffffff"];
meta.options.palette = BLAST_FIRE;

const RED = hex("#b70000"), GOLD = hex("#ffb300"), BROWN = hex("#944500");

const radius = (t, R, g = GROW) => R * ease.outExpo(seg(t, 0, g));
const fadeOf = (t) => 1 - smooth(0.3, D - 0.06, t);

// ---- the disc and the ring on the floor: only the far half (back) or the near half
function disc(p, t, o, C, back) {
  const R = o.reach, r = radius(t, R * 0.92), k = fadeOf(t);
  if (r < 1 || k <= 0.01) return;
  const turn = t * 1.0, ry = r * SY;
  const heat = 1 - smooth(0.22, 0.72, t);
  p.shade(-r - 1, back ? -ry - 1 : 0, r + 1, back ? 0 : ry + 1, (x, y, out) => {
    if ((y < 0) !== back) return;
    const fy = y / SY, d = Math.hypot(x, fy) / r;
    if (d > 1) return;
    const g = Math.atan2(fy, x) + turn;
    // the rim: orange streaks (shockwave1red's), thrown out from a white middle
    const s = noise2(g * 6, 2.7, o.seed) * 0.5 + 0.5 + (hash(Math.floor((g / TAU) * 40 + 400), 2, o.seed) & 255) / 512;
    if (d > 0.74) {
      const e = (d - 0.74) / 0.26, v = s * (1 - e * 0.55);
      if (d > 0.96) {
        tdot(p, x, y, t < 0.14 ? WHITE : C[6], k * 0.9);
        out.l = C[5];
        out.k = 0.4 * k;
        return;
      }
      if (v > 0.45) {
        tdot(p, x, y, v > 0.9 ? C[6] : v > 0.65 ? C[5] : C[4], k * clamp(v + 0.1));
        out.l = C[4];
        out.k = 0.3 * k * v;
        return;
      }
      tdot(p, x, y, C[2], k * 0.35);
      return;
    }
    // the white fire inside: bright at the middle, going orange and red as it thins
    const w = (0.55 + 0.45 * (1 - d / 0.74)) * heat + 0.1;
    const m = noise2(x * 0.12 + Math.cos(g), fy * 0.12 + t * 1.5, o.seed + 4) * 0.2;
    const v = w + m;
    tdot(p, x, y, v > 0.82 ? WHITE : v > 0.6 ? C[6] : v > 0.4 ? C[5] : v > 0.24 ? C[4] : C[3], k * clamp(0.4 + v * 0.7));
    out.l = C[4];
    out.k = 0.1 * k * (0.4 + v);
  });
  if (back) floorGlow(p, 0, 0, r + 10, (r + 10) * SY, C[3], 0.5 * k);
  // the second mesh: a ring of white streaks running out ahead of the disc
  const rr = radius(t, R * 1.12, 0.5), kk = 1 - smooth(0.3, 0.7, t);
  if (rr > 2 && kk > 0.02) {
    const n = Math.ceil(rr * 2.4);
    for (let i = 0; i < n; i++) {
      const g = (i / n) * TAU + turn * 0.7, far = Math.sin(g) < 0;
      if (far !== back) continue;
      const h = hash(i, 5, o.seed);
      if ((h & 3) === 0) continue;
      const len = 2 + (h >> 4 & 3) * 0.9, cx = Math.cos(g), cy = Math.sin(g) * SY;
      for (let s = 0; s < len; s++) { tdot(p, cx * (rr - s), cy * (rr - s), s === 0 ? WHITE : s < len * 0.6 ? C[6] : C[5], kk * (1 - s / (len + 0.5))); p.light(cx * rr, cy * rr, C[5], 0.12 * kk); }
    }
  }
  dotEllipse(p, 0, 0, r + 1, (r + 1) * SY, C[6], 0.45 * k * (1 - seg(t, 0.1, 0.5)), back);
}

// ---- the smoke (dust1_a, blobs2): puffs of red and gold flying out flat across the floor, growing and thinning, some lifting
function smoke(p, t, o, C, back) {
  const R = o.reach;
  stream(t, 0.0, 0.5, 120, o.seed + 1, (g) => g.range(0.34, 0.56), (age, life, Rn) => {
    const g = Rn.range(0, TAU);
    if ((Math.sin(g) < 0) !== back) return;
    const q = age / life, birth = t - age;
    const sp = R * Rn.range(1.6, 2.6), d = (1 - Math.exp(-age * 3.4)) * sp / 3.4 + radius(birth, R * 0.3) * 0.4;
    const x = Math.cos(g) * d, y = Math.sin(g) * d * SY - 1 - ease.outQuad(q) * Rn.range(2, 9);
    const rz = 2.4 + Math.sin(Math.min(1, q * 1.2) * Math.PI * 0.62) * (6 + R * 0.08);
    const c = q < 0.3 ? mix(RED, GOLD, q / 0.3) : mix(GOLD, BROWN, (q - 0.3) / 0.7);
    hazeEllipse(p, x, y, rz * 1.7, rz, mix(c, C[4], 0.25), Math.sin(Math.min(1, q * 1.1) * Math.PI) * 0.62);
    if (q < 0.5) hazeEllipse(p, x - rz * 0.25, y - rz * 0.3, rz * 0.9, rz * 0.55, C[5], (0.5 - q) * 0.45);
  });
}

// ---- the blast at the caster: a white heart, a star, light flooding out
function blast(p, t, o, C) {
  const cy = -13;
  p.glow(0, cy, 40, C[4], 0.95 * Math.exp(-t * 7));
  p.glow(0, -2, 30, C[5], 0.65 * Math.exp(-t * 6));
  if (t < 0.08) {
    const q = t / 0.08;
    p.circle(0, cy, 6 * (1 - q) + 2, C[6]);
    p.circle(0, cy, 4 * (1 - q) + 1, WHITE);
  }
  if (t < 0.2) {
    const q = t / 0.2, L = Math.round(15 * (1 - q)) + 2;
    for (let s = 1; s <= L; s++) {
      const c = s < L * 0.4 ? WHITE : C[6], a = 1 - s / (L + 1);
      tdot(p, s, cy, c, a);
      tdot(p, -s, cy, c, a);
      if (s < L * 0.6) {
        tdot(p, 0, cy - s, c, a);
        tdot(p, 0, cy + s, c, a);
      }
    }
  }
  // flames licking up off the body for a moment
  const u = seg(t, 0.02, 0.4);
  if (u > 0 && u < 1) {
    const sr = 4 + ease.outCubic(u) * o.reach * 0.7;
    p.glowRing(0, cy, sr, 6, C[4], 0.45 * (1 - u));
    p.glowRing(0, cy, sr, 2, C[6], 0.25 * (1 - u));
  }
}

// ---- sparks thrown out flat over the floor (ember), braking, orange to gold
function sparks(p, t, o, C, back) {
  const R = o.reach;
  burst(36, o.seed + 2, (Rn) => {
    const t0 = Rn.range(0, 0.1), life = Rn.range(0.4, 0.7), u = t - t0;
    if (u < 0 || u > life) return;
    const g = Rn.range(0, TAU);
    if ((Math.sin(g) < 0) !== back) return;
    const sp = R * Rn.range(2.8, 5), lift = Rn.range(8, 26);
    const [dx] = fly(0, 0, sp, 0, u, 0, 4.4), [vx] = flyV(sp, 0, u, 0, 4.4);
    const q = u / life, x = Math.cos(g) * dx, y = Math.sin(g) * dx * SY - 2 - lift * ease.outQuad(Math.min(1, u * 3)) * (1 - q * 0.5) + lift * q * q * 0.8;
    const L = Math.min(5, vx / 26) * (Math.abs(Math.cos(g)) * 0.7 + 0.3);
    p.line(x, y, x - Math.cos(g) * L, y - Math.sin(g) * L * SY, q < 0.3 ? WHITE : q < 0.65 ? C[6] : C[4], 1 - q * q);
    p.light(x, y, C[4], 0.35 * (1 - q));
  });
  if (back) return;
  // embers lifting off the floor after the wave has passed
  stream(t, 0.12, 0.5, 30, o.seed + 5, (g) => g.range(0.3, 0.5), (age, life, Rn) => {
    const q = age / life, g = Rn.range(0, TAU), d = Rn.range(0.3, 1) * R;
    tdot(p, Math.cos(g) * d, Math.sin(g) * d * SY - q * Rn.range(8, 20), q < 0.4 ? C[6] : q < 0.75 ? C[5] : C[3], Math.sin(q * Math.PI) * 0.9);
  });
}

export function drawBack(p, t, o) {
  const C = fit(o.palette, 8);
  disc(p, t, o, C, true);
  smoke(p, t, o, C, true);
  sparks(p, t, o, C, true);
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8);
  disc(p, t, o, C, false);
  smoke(p, t, o, C, false);
  blast(p, t, o, C);
  sparks(p, t, o, C, false);
}
