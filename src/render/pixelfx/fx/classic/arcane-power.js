import { fit, burst, stream, seg, ease, TAU, WHITE, hex, mix, rng } from "../../core/index.js";
import { tdot } from "./_lib.js";

// Arcane Power taking hold of the caster, read from the classic client's own aura model (spells/arcanepower_state_chest.m2, on
// the chest, its Stand sequence of 1.67 s when the aura is gained): zap sparks flung out of the chest, 60 a second for 1.27 s,
// each living a fifth of a second and flying 3.3 yd/s (an electric blob with white tendrils, #1b67f3 → white, 5 px shrinking
// to nothing, twinkling), and under them the meshes: three big soft blue glows (2.2, 3.2 and 4.6 yd) beating together as a bone
// scales them (×1 → 0.6 → 1.2 → 0.5 → 1 in 0.43 s), a white eight-ray star (3.4 yd) turning a turn a second, and a long
// horizontal streak of light (6 yd, 0.3 thick) through the chest, the stars and streak gone at 1.33 s. After that, in its
// Hold sequence, only a static blue zap blob and two glows stay on the chest for the aura's length (arcane-power-loop.js).
// On purpose: the glows are 30 px across at the most (the client's 55 px would drown the body), the star's rays and the streak
// are cut to a body's width, and a handful of zaps are thicker so they read at game size.

const D = 1.7;

export const meta = {
  name: "Arcane Power",
  desc: "Arcane Power: blue light beats round the caster's chest, an eight-ray star turns through a horizontal streak, zap sparks fly out of it, and it all fades to the held glow.",
  tags: ["classic", "arcane", "buff", "arcane power", "zap", "lightning", "star", "cooldown", "character", "one-shot"],
  size: [80, 80],
  origin: [40, 60],
  duration: D,
  loop: false,
  fps: 30,
  bg: "dark",
  actor: 2,
  options: { palette: ["#050a2e", "#0c1e78", "#1b46c8", "#1b67f3", "#4f94ff", "#9cc8ff", "#d6ecff", "#ffffff"], h: 28, seed: 5 },
};

/** The glows' beat: the client's chest bone scales ×1, 0.62, 1.16, 0.5, 1 at 0, 0.1, 0.23, 0.33, 0.43 s, then holds. */
const beatAt = (t) => {
  const K = [[0, 1], [0.1, 0.62], [0.233, 1.16], [0.333, 0.5], [0.433, 1]];
  if (t >= 0.433) return 1;
  for (let i = 1; i < K.length; i++) if (t < K[i][0]) return K[i - 1][1] + (K[i][1] - K[i - 1][1]) * seg(t, K[i - 1][0], K[i][0]);
  return 1;
};
/** The star and the streak: here from the start, gone at 1.33 s (the client), a little eased. */
const starAt = (t) => (1 - ease.inQuad(seg(t, 0.9, 1.33))) * ease.outQuad(seg(t, 0, 0.1));
/** The glows' level: full through the burst, gone by the end (the held glow is the loop's, from the same moment). */
const glowAt = (t) => 1 - ease.inOutQuad(seg(t, 0.8, D - 0.05));

/** A zap: a short jagged bolt with a white core and a blue halo, `len` px long, pointing along `ang`. */
function zap(p, x, y, ang, len, C, a, R) {
  let px = x, py = y, A = ang;
  const n = Math.max(2, Math.round(len));
  for (let s = 0; s < n; s++) {
    A += R.range(-0.9, 0.9);
    const nx = px + Math.cos(A), ny = py + Math.sin(A);
    tdot(p, nx, ny, s < n * 0.5 ? WHITE : C[6], a);
    px = nx;
    py = ny;
  }
  p.light(x, y, C[4], 0.3 * a);
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8), h = o.h, S = o.seed;
  const cy = -h * 0.47, bt = beatAt(t), g = glowAt(t), st = starAt(t);
  // the soft blue glows, beating: wide and dim, mid, tight and hot
  p.glow(0, cy, h * 0.55 * bt, C[2], 0.55 * g);
  p.glow(0, cy, h * 0.38 * bt, C[4], 0.55 * g);
  p.glow(0, cy, h * 0.2 * (0.8 + 0.2 * bt), C[6], 0.5 * g);
  // the beat's own flash
  if (t < 0.45) p.glow(0, cy, h * 0.7, C[5], 0.4 * (1 - seg(t, 0, 0.45)) * (bt > 1 ? 1.3 : 0.8));

  // the streak of light through the chest, and the star turning on it
  if (st > 0.02) {
    const L = h * 0.55 * (0.7 + 0.3 * bt);
    p.glowLine(-L, cy, L, cy, 1.5, C[5], 0.55 * st);
    for (let x = -L; x <= L; x++) {
      const u = 1 - Math.abs(x) / L;
      tdot(p, x, cy, u > 0.6 ? C[7] : u > 0.25 ? C[6] : C[4], st * Math.min(1, u * 2.2));
    }
    const rot = t * TAU * 0.9;
    for (let i = 0; i < 8; i++) {
      const a = rot + (i * Math.PI) / 4, len = (i % 2 ? 0.55 : 1) * h * 0.42 * bt;
      for (let d = 1; d <= len; d += 1) {
        const u = d / len;
        tdot(p, Math.cos(a) * d, cy + Math.sin(a) * d * 0.9, u < 0.35 ? C[7] : u < 0.7 ? C[5] : C[3], st * (1 - u * 0.7));
      }
    }
    p.px(0, cy, WHITE);
  }

  // zap sparks flung out of the chest, 60 a second for 1.27 s, each short-lived
  stream(t, 0, 1.27, 60, S, 0.2, (age, life, R) => {
    const q = age / life, a = R.range(0, TAU), d = 2 + 8.5 * ease.outQuad(q) + R.range(0, 2.5);
    const x = Math.cos(a) * d, y = cy + Math.sin(a) * d * 0.95;
    const al = 1 - q * q;
    if (R.chance(0.5)) zap(p, x, y, a + R.range(-0.5, 0.5), 2 + (1 - q) * 2.5, C, al, rng(S, Math.floor(age * 90)));
    else tdot(p, x, y, q < 0.4 ? WHITE : C[5], al);
  });

  // a few crackles of the held glow, once the burst is past
  burst(8, S + 7, (R) => {
    const t0 = R.range(1.2, D - 0.2), life = R.range(0.15, 0.25), q = (t - t0) / life;
    if (q < 0 || q > 1) return;
    const a = R.range(0, TAU), d = R.range(3, 9);
    zap(p, Math.cos(a) * d, cy + Math.sin(a) * d, a, 3, C, 1 - q, rng(S, 99));
  });
}
