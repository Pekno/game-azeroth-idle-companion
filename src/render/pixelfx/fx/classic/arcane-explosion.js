import { fit, burst, stream, fly, smooth, seg, ease, noise2, hash, TAU, WHITE, mix, hex, clamp } from "../../core/index.js";
import { tdot, twinkle } from "./_lib.js";
import { floorGlow, dotEllipse } from "./_areas.js";

// Arcane Explosion, read from the classic client's own cast model (spells/arcaneexplosion_base.m2, at the caster's feet, ×0.6,
// 767 ms): a mesh dome swelling out of the ground (its bones scale up while turning 20° to 45° about the vertical), skinned in
// Dalaran's dome texture (a dark violet and indigo marble), with three shockwave rings on it (shockwave1blue, and 10c2 / 10b2:
// rings of radial streaks), its mesh tinted #d5d5ff; glowstar particles thrown out flat over the floor (20 px/s, spinning),
// pale cyan → violet (#9262ff) → deep indigo (#4a27b0).
// Here the dome is mostly the disc it draws on the floor (the scene is seen from the side): the marble swirls on it, a ring of
// blue-white streaks races out inside it, its rim burns lavender, a shell of light rises off it for a moment and stars are flung
// over it. The client keeps the disc 767 ms; it fades a little later here so the burst reads at game speed.

const D = 0.85;
/** The floor's squash, the disc's growth time. */
const SY = 0.32, GROW = 0.2;

export const meta = {
  name: "Arcane Explosion",
  desc: "Arcane Explosion: a violet dome bursts out over the floor round the caster, its marble swirling, a ring of streaks racing out to a lavender rim, stars flung across it.",
  tags: ["classic", "arcane", "nova", "arcane explosion", "explosion", "dome", "ground", "aoe", "one-shot"],
  size: [144, 96],
  origin: [72, 70],
  duration: D,
  loop: false,
  fps: 30,
  bg: "ground",
  actor: 2,
  // reach: the disc's radius on the floor (px)
  options: { palette: null, reach: 38, seed: 3 },
};

/** The client's Arcane Explosion, dark to bright: night violet, indigo, deep violet, violet, bright violet, lilac, lavender, white. */
export const ARCANE_EXPLOSION = ["#0c0420", "#1e0b46", "#341480", "#5a22c0", "#8a4cf0", "#b08cff", "#ddd2ff", "#ffffff"];
meta.options.palette = ARCANE_EXPLOSION;

/** The marble's blue (Dalaran's dome texture runs from violet to indigo blue), the streak ring's blue (shockwave1blue). */
const INDIGO = hex("#2a2aa8"), STREAK = hex("#7a9cff");

const radius = (t, R) => R * ease.outExpo(seg(t, 0, GROW));
const fadeOf = (t) => 1 - smooth(0.34, D - 0.04, t);

// ---- the disc on the floor: marble, the streak ring, the rim; only its far half (back) or its near half
function disc(p, t, o, C, back) {
  const R = o.reach, r = radius(t, R), k = fadeOf(t);
  if (r < 1 || k <= 0.01) return;
  // the client's bones turn the dome 20° to 45° while it lives
  const turn = t * 0.9;
  // where the streak ring is, as a share of the disc's radius: it runs out from the middle to near the rim
  const ring = 0.25 + 0.5 * ease.outCubic(seg(t, 0.02, 0.5));
  const ry = r * SY;
  p.shade(-r - 1, back ? -ry - 1 : 0, r + 1, back ? 0 : ry + 1, (x, y, out) => {
    if ((y < 0) !== back) return;
    const fy = y / SY, d = Math.hypot(x, fy) / r;
    if (d > 1) return;
    const g = Math.atan2(fy, x) + turn;
    // the rim: a hard lavender edge, white while it races out
    if (d > 0.9) {
      tdot(p, x, y, t < 0.16 ? WHITE : d > 0.96 ? C[6] : C[5], k * (d > 0.96 ? 0.85 : 0.6));
      out.l = C[5];
      out.k = 0.35 * k;
      return;
    }
    // the streak ring: radial streaks (shockwave10c2), bright and blue
    const sd = Math.abs(d - ring);
    if (sd < 0.13) {
      const s = noise2(g * 7, 3.1, o.seed) * 0.5 + 0.5 + (hash(Math.floor((g / TAU) * 46 + 460), 1, o.seed) & 255) / 512;
      const v = (1 - sd / 0.13) * s;
      if (v > 0.55) {
        tdot(p, x, y, v > 0.95 ? WHITE : v > 0.78 ? C[6] : STREAK, k * clamp(v));
        out.l = STREAK;
        out.k = 0.4 * k * v;
        return;
      }
    }
    // the marble: violet and indigo whorls, turning with the dome, darker toward the middle
    const m = noise2(x * 0.11 + Math.cos(g) * 1.5, fy * 0.11 + t * 0.8, o.seed + 4);
    const w = noise2(g * 2 + d * 3, t * 1.5, o.seed + 9);
    const c = m > 0.35 ? C[4] : m > 0.05 ? (w > 0 ? C[3] : mix(C[3], INDIGO, 0.6)) : m > -0.3 ? (w > 0.2 ? INDIGO : C[2]) : C[1];
    tdot(p, x, y, c, k * (0.38 + 0.35 * d));
    out.l = C[4];
    out.k = 0.08 * k * (0.5 + d);
  });
  // the glow of the disc on the floor and its rim's light
  if (back) floorGlow(p, 0, 0, r + 8, (r + 8) * SY, C[4], 0.45 * k);
  dotEllipse(p, 0, 0, r + 1, (r + 1) * SY, C[6], 0.5 * k * (1 - seg(t, 0.1, 0.5)), back);
}

// ---- the dome's shell: an arch of light rising off the disc for a moment, the explosion's volume
function shell(p, t, o, C) {
  const u = seg(t, 0.02, 0.62);
  if (u <= 0 || u >= 1) return;
  const R = radius(t, o.reach), H = R * (0.6 + 0.4 * ease.outCubic(seg(t, 0.02, 0.3))), a = 1 - ease.inQuad(u);
  const n = Math.ceil(R * 3.2);
  for (let i = 0; i <= n; i++) {
    const g = (i / n) * Math.PI, x = -Math.cos(g) * R, y = -Math.sin(g) * H;
    tdot(p, x, y, u < 0.2 ? C[7] : C[6], a * 0.75);
    if (i % 3 === 0) p.light(x, y, C[5], 0.25 * a);
  }
  // the dome's skin, faint and marbled over the whole dome, a little thicker toward its edge so it reads round
  p.shade(-R, -H, R, 0, (x, y, out) => {
    const e = (x / R) ** 2 + (y / H) ** 2;
    if (e > 1) return;
    const m = noise2(x * 0.14, y * 0.14 - t * 2, o.seed + 7);
    tdot(p, x, y, m > 0.25 ? C[5] : C[4], a * (0.2 + 0.32 * e) * (m > 0 ? 1 : 0.65));
    out.l = C[4];
    out.k = 0.05 * a;
  });
}

// ---- the blast at the caster: a white heart, a star, light flooding out
function blast(p, t, o, C) {
  const cy = -13;
  p.glow(0, cy, 40, C[4], 0.9 * Math.exp(-t * 7));
  p.glow(0, -2, 30, C[5], 0.6 * Math.exp(-t * 6));
  if (t < 0.08) {
    const q = t / 0.08;
    p.circle(0, cy, 6 * (1 - q) + 2, C[6]);
    p.circle(0, cy, 4 * (1 - q) + 1, WHITE);
  }
  if (t < 0.2) {
    const q = t / 0.2;
    const L = Math.round(14 * (1 - q)) + 2;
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
}

// ---- the stars (glowstar): flung flat over the floor, spinning, cyan white to violet; and twinkles all over the disc
function stars(p, t, o, C, back) {
  const R = o.reach;
  burst(34, o.seed + 1, (Rn) => {
    const t0 = Rn.range(0, 0.12), life = Rn.range(0.4, 0.72), u = t - t0;
    if (u < 0 || u > life) return;
    const g = Rn.range(0, TAU);
    if ((Math.sin(g) < 0) !== back) return;
    const sp = R * Rn.range(2.4, 4.2);
    const [dx] = fly(0, 0, sp, 0, u, 0, 4.2);
    const x = Math.cos(g) * dx, y = Math.sin(g) * dx * SY - Rn.range(1, 9) * (1 - u / life * 0.5);
    const q = u / life, a = 1 - q * q;
    const c = q < 0.25 ? WHITE : q < 0.6 ? C[6] : C[4];
    if (Rn.chance(0.4)) twinkle(p, x, y, 1.6 * (1 - q) + 0.4, C, a);
    else {
      tdot(p, x, y, c, a);
      p.light(x, y, C[5], 0.4 * a);
    }
  });
  stream(t, 0.06, 0.6, 46, o.seed + 2, (g) => g.range(0.18, 0.32), (age, life, Rn) => {
    const g = Rn.range(0, TAU);
    if ((Math.sin(g) < 0) !== back) return;
    const q = age / life, d = Math.sqrt(Rn.next()) * radius(age + 0.2, R) * 1.08;
    const x = Math.cos(g) * d, y = Math.sin(g) * d * SY - Rn.range(0, 6) - q * 3;
    const a = Math.sin(q * Math.PI) * fadeOf(age * 0.5 + 0.2);
    if (Rn.chance(0.35)) twinkle(p, x, y, 1.4 * Math.sin(q * Math.PI), C, a);
    else tdot(p, x, y, Rn.chance(0.5) ? WHITE : C[6], a);
  });
}

// ---- motes lifting off the disc as it fades
function motes(p, t, o, C) {
  stream(t, 0.15, 0.42, 26, o.seed + 5, (g) => g.range(0.25, 0.4), (age, life, Rn) => {
    const q = age / life, g = Rn.range(0, TAU), d = Rn.range(0.3, 0.95) * o.reach;
    const x = Math.cos(g) * d, y = Math.sin(g) * d * SY - q * Rn.range(8, 16);
    tdot(p, x, y, q < 0.4 ? C[6] : C[5], Math.sin(q * Math.PI) * 0.9);
    p.light(x, y, C[4], 0.2 * Math.sin(q * Math.PI));
  });
}

export function drawBack(p, t, o) {
  const C = fit(o.palette, 8);
  disc(p, t, o, C, true);
  stars(p, t, o, C, true);
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8);
  disc(p, t, o, C, false);
  shell(p, t, o, C);
  blast(p, t, o, C);
  stars(p, t, o, C, false);
  motes(p, t, o, C);
}
