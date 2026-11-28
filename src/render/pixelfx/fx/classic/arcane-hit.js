import { fit, burst, stream, fly, seg, ease, hash, TAU, WHITE, mix, hex } from "../../core/index.js";
import { tdot, twinkle, puff, body } from "./_lib.js";

// Arcane Explosion striking a body, read from the classic client's own impact (spells/arcaneexplosion_impact_chest.m2, at the
// chest, 1.6 s, particles only): a rune circle (aurarune7, a ring of runes with star points) swelling from 2 to 21 px facing us,
// a shockwave's light growing behind it (shockwave10d), white star flashes shot out fast in every direction (cyanstarflash,
// 73 px/s, born at 0.13 s), blue sparks flung up and falling back (blue_glow2), a puff of blue-violet smoke (toonsmoke16) and
// spinning stars (star5a); its colours run from indigo blue (#3a00f7, #237be9) through violet (#7500e2, #a337ef) to white.
// On purpose: the circle is squashed a little (seen from the fight's side it reads as a ring round the body, as the client's
// tilted camera shows it) and turns slowly so its runes read; it lasts 0.9 s, the client's smoke and stars are gone by then.

const D = 0.9;

export const meta = {
  name: "Arcane hit (Arcane Explosion)",
  desc: "Arcane Explosion striking a body: a violet rune circle swells round the chest and turns, white star flashes shoot out, blue sparks fly up and fall.",
  tags: ["classic", "arcane", "impact", "hit", "rune", "circle", "arcane explosion", "character", "one-shot"],
  size: [80, 80],
  origin: [40, 70],
  duration: D,
  loop: false,
  fps: 30,
  bg: "ground",
  actor: 2,
  // h: the body's height (px); the circle and the burst scale with it
  options: { palette: null, h: 28, seed: 5 },
};

/** The client's impact, dark to bright: indigo night, indigo, ultramarine, violet, bright violet, lilac, lavender, white. */
export const ARCANE_HIT = ["#0a0626", "#1c0c5a", "#3410b0", "#6a1ee0", "#a040f0", "#c48cff", "#e8d8ff", "#ffffff"];
meta.options.palette = ARCANE_HIT;

const BLUE = hex("#3a7cf0");
/** The circle's squash (a ring seen a little from above). */
const SQ = 0.72;

// ---- the rune circle: two rings, runes between them, star points round it, swelling then turning as it fades
function runes(p, t, o, C, cy, s) {
  const u = seg(t, 0, 0.62);
  if (u >= 1) return;
  const R = s * (2 + 8.5 * ease.outExpo(seg(t, 0, 0.22))), a = t < 0.36 ? 1 : 1 - ease.inQuad(seg(t, 0.36, 0.62));
  const turn = t * 1.6;
  const ring = (r, c, k) => {
    const n = Math.max(14, Math.ceil(r * TAU * 1.2));
    for (let i = 0; i < n; i++) {
      const g = (i / n) * TAU;
      tdot(p, Math.cos(g) * r, cy + Math.sin(g) * r * SQ, c, k);
    }
  };
  // the circle's inside, a violet veil over the body
  for (let y = Math.floor(cy - R * SQ); y <= Math.ceil(cy + R * SQ); y++)
    for (let x = Math.floor(-R); x <= Math.ceil(R); x++) {
      const e = ((x + 0.5) / R) ** 2 + ((y + 0.5 - cy) / (R * SQ)) ** 2;
      if (e < 1) p.blend(x, y, e > 0.6 ? C[4] : C[3], a * (0.12 + 0.2 * e));
    }
  ring(R, t < 0.1 ? WHITE : C[6], a);
  if (R > 4) ring(R - 2.2 * s, C[5], a * 0.85);
  // the runes: short marks round the band between the rings, each its own length
  if (R > 5) {
    const n = Math.round(R * 1.4);
    for (let i = 0; i < n; i++) {
      const h = hash(i, 3, o.seed);
      if ((h & 3) === 0) continue;
      const g = (i / n) * TAU + turn, rr = R - 1.1 * s;
      tdot(p, Math.cos(g) * rr, cy + Math.sin(g) * rr * SQ, (h & 8) ? C[6] : C[5], a * 0.9);
    }
  }
  // the star points sticking out of the circle
  for (let i = 0; i < 6; i++) {
    const g = (i / 6) * TAU + turn + 0.3, L = (i % 2 ? 2 : 3.5) * s * Math.min(1, R / 8);
    for (let k = 1; k <= L; k++) {
      const r = R + k;
      tdot(p, Math.cos(g) * r, cy + Math.sin(g) * r * SQ, k > L - 1 ? C[5] : C[6], a * (1 - k / (L + 1)));
    }
  }
  p.glowRing(0, cy, R, 4, C[4], 0.35 * a);
  p.glow(0, cy, R + 6, C[3], 0.3 * a);
}

// ---- the hit: a flash at the chest, a shockwave's light behind the circle
function flash(p, t, o, C, cy, s) {
  p.glow(0, cy, 22 * s, C[4], 0.85 * Math.exp(-t * 8));
  if (t < 0.07) {
    const q = t / 0.07;
    p.circle(0, cy, (4 * (1 - q) + 1.5) * s, C[6]);
    p.circle(0, cy, (2.5 * (1 - q) + 0.5) * s, WHITE);
  }
  const w = seg(t, 0, 0.5);
  if (w > 0 && w < 1) p.glowRing(0, cy, (3 + 13 * ease.outCubic(w)) * s, 4, C[5], 0.4 * (1 - w));
}

// ---- smoke: a puff of blue-violet arcane smoke at the chest, swelling and fading by 0.5 s
function smoke(p, t, o, C, cy, s) {
  burst(7, o.seed + 3, (Rn) => {
    const life = Rn.range(0.35, 0.5);
    if (t > life) return;
    const q = t / life, g = Rn.range(0, TAU), [x, y] = fly(0, cy, Math.cos(g) * 20 * s, Math.sin(g) * 14 * s, t, 0, 3);
    const c = mix(BLUE, C[4], q), r = (2 + q * 3) * s;
    puff(p, x, y, r, c, C[5], 0.4 * (1 - q) * (1 - q));
  });
}

// ---- the star flashes (cyanstarflash): white streaks shot out of the chest, indigo at their tails
function streaks(p, t, o, C, cy, s) {
  stream(t, 0.02, 0.3, 70, o.seed + 1, (g) => g.range(0.22, 0.34), (age, life, Rn) => {
    const q = age / life, g = Rn.range(0, TAU), sp = Rn.range(110, 150) * s;
    const ux = Math.cos(g), uy = Math.sin(g) * 0.8;
    const d = 3 * s + sp * (1 - Math.exp(-age * 5)) / 5, x = ux * d, y = cy + uy * d, L = Math.max(1, 7 * s * (1 - q * 0.6));
    for (let k = 0; k <= L; k++) tdot(p, x - ux * k, y - uy * k, k === 0 ? WHITE : k < L * 0.5 ? C[6] : C[3], (1 - q) * (1 - k / (L + 1)));
    p.glow(x, y, 4, C[5], 0.45 * (1 - q));
  });
}

// ---- sparks (blue_glow2): flung up in a fan and falling back; stars (star5a) spinning round the body
function sparks(p, t, o, C, cy, s) {
  burst(12, o.seed + 2, (Rn) => {
    const life = Rn.range(0.45, 0.7);
    if (t > life) return;
    const q = t / life, g = -Math.PI / 2 + Rn.range(-0.75, 0.75), sp = Rn.range(55, 75) * s;
    const [x, y] = fly(0, cy, Math.cos(g) * sp, Math.sin(g) * sp, t, 180 * s, 1.7);
    tdot(p, x, y, q < 0.3 ? WHITE : q < 0.6 ? C[6] : BLUE, 1 - q * q);
    p.light(x, y, BLUE, 0.3 * (1 - q));
  });
  stream(t, 0.02, 0.36, 26, o.seed + 4, (g) => g.range(0.3, 0.42), (age, life, Rn) => {
    const q = age / life, g = Rn.range(0, TAU), d = Rn.range(4, 11) * s + age * 14 * s;
    const x = Math.cos(g) * d, y = cy + Math.sin(g) * d * 0.9;
    twinkle(p, x, y, (Rn.chance(0.5) ? 1.5 : 1) * Math.sin(q * Math.PI), C, Math.sin(q * Math.PI));
  });
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8), s = (o.h ?? 28) / 28, cy = body(o.h ?? 28).chest;
  flash(p, t, o, C, cy, s);
  smoke(p, t, o, C, cy, s);
  runes(p, t, o, C, cy, s);
  streaks(p, t, o, C, cy, s);
  sparks(p, t, o, C, cy, s);
}
