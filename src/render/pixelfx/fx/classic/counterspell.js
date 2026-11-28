import { fit, burst, seg, ease, TAU, WHITE, mix, hex } from "../../core/index.js";
import { tdot } from "./_lib.js";

// Counterspell landing on a caster, read from the classic client's own impact (spells/counterspell_impact_chest.m2, played at the
// chest, 1.7 s): a mesh of rune rings tinted green (#00eb1c, aurarune256) each turning about a horizontal axis over two seconds,
// like a gyroscope round the chest; inside it the particles: rune seals (aurarune256, a ring with four rune panels; aurarune256b,
// a circle in a square with four small circles at its corners), one every 0.17 s for a second, each 9 to 11 px wide shrinking
// to 2 to 5 px as it turns (1.8 rad/s) and fades, the first blue to violet, the other yellow to teal to violet; and, thirty a
// second for a second, glints (star8c, violet to white to green, a pixel or two) twinkling in a 5 by 10 px cloud that rises
// a little. On purpose: the rings are drawn at the size of the client's quad over a 28 px body (about the body's width and
// a half), the far half of each behind the body and the near half before it, and their runes blink so they read at 1x.

const D = 2.1;

/** The rings' green, dark to bright: the client's #00eb1c at its heart, white-green at the rune panels' edge. */
export const COUNTER_GREEN = ["#03240c", "#075f1c", "#0fa530", "#00eb1c", "#5cff72", "#b8ffc4", "#e6ffe9", "#ffffff"];

export const meta = {
  name: "Counterspell",
  desc: "Counterspell landing on a caster: green rune rings spin round its chest like a gyroscope, violet and yellow rune seals turn and shrink inside them, glints twinkle.",
  tags: ["classic", "arcane", "counterspell", "interrupt", "silence", "runes", "seal", "rings", "impact", "character", "one-shot"],
  size: [96, 112],
  origin: [48, 82],
  duration: D,
  loop: false,
  fps: 30,
  bg: "ground",
  // h: the body's height (feet at the origin), the rings and seals scale with it; palette: the rings' green; seal: the seals' two colourings
  options: { palette: COUNTER_GREEN, seal: ["#1e88eb", "#9034e6", "#aa1eec", "#ffdd1e", "#34e3c0"], h: 28, seed: 2 },
};

const GLINT = ["#ac4df5", "#ffffff", "#20f042"].map(hex);

/** The rings: [turn about the horizontal axis (turns per 2 s), its start phase, its tilt (rad), its radius in half bodies]. */
const RINGS = [
  [1, 0, 0, 0.62],
  [1, 0.34, 0.5, 0.5],
  [-1, 0.67, -0.45, 0.72],
];

/** How big the rings are over time: popping in with a little overshoot at the first instant, folding as they fade. */
const growth = (t) => (t < 0.14 ? ease.outQuad(t / 0.14) * 1.12 : t < 0.26 ? 1.12 - 0.12 * ease.outQuad((t - 0.14) / 0.12) : 1 + 0.06 * seg(t, 1.3, D));
const alpha = (t) => 1 - ease.inQuad(seg(t, 1.25, 1.85));

/** One ring of the gyroscope at (0, cy): turned `phi` about the horizontal axis, `tilt` in its plane, with its rune panels. Only the far half (`back`) or the near half. */
function ring(p, C, cx, cy, R, phi, tilt, spin, a, back) {
  const n = Math.max(24, Math.ceil(R * TAU * 1.5)), cp = Math.cos(phi), sp = Math.sin(phi), ct = Math.cos(tilt), st = Math.sin(tilt);
  for (let i = 0; i < n; i++) {
    const g = (i / n) * TAU + spin, lx = Math.cos(g) * R, ly = Math.sin(g) * R;
    // turned about the x axis, then tilted in the screen's plane
    const yy = ly * cp, z = ly * sp;
    if ((z >= 0) === back) continue;
    const x = cx + lx * ct - yy * st, y = cy + lx * st + yy * ct;
    // four rune panels (wide, bright, a second row inside) between thin dim stretches
    const k = ((g - spin) / TAU) * 4, panel = k - Math.floor(k) < 0.62;
    const dim = back ? 0.55 : 1;
    if (panel) {
      const bright = ((g * 7) % 1 + 1) % 1 < 0.5;
      tdot(p, x, y, back ? C[4] : bright ? C[6] : C[5], a * dim);
      const ix = cx + (lx * 0.82) * ct - (yy * 0.82) * st, iy = cy + (lx * 0.82) * st + (yy * 0.82) * ct;
      tdot(p, ix, iy, C[3], a * dim * 0.8);
      p.light(x, y, C[3], 0.28 * a * dim);
    } else tdot(p, x, y, C[3], a * dim * 0.7);
  }
}

/** A rune seal facing us, `r` px in radius, turned `spin`: a ring, four rune panels, and for the square one its square and corner circles. */
function seal(p, x, y, r, spin, c1, c2, a, square) {
  if (r < 0.9 || a <= 0.02) return;
  if (r < 2) {
    tdot(p, x, y, c1, a);
    p.light(x, y, c1, 0.4 * a);
    return;
  }
  const n = Math.max(12, Math.ceil(r * TAU * 1.3));
  for (let i = 0; i < n; i++) {
    const g = (i / n) * TAU + spin, k = ((g - spin) / TAU) * 4;
    tdot(p, x + Math.cos(g) * r, y + Math.sin(g) * r, k - Math.floor(k) < 0.6 ? c2 : c1, a);
  }
  if (square && r > 3) {
    // the square inscribed in the circle, its corners small circles: corner points and the sides between them
    for (let s = 0; s < 4; s++) {
      const g0 = spin + Math.PI / 4 + (s * TAU) / 4, g1 = g0 + TAU / 4, r2 = r * 0.82;
      for (let d = 0; d <= 1; d += 1 / Math.max(3, r * 1.2)) tdot(p, x + (Math.cos(g0) * (1 - d) + Math.cos(g1) * d) * r2, y + (Math.sin(g0) * (1 - d) + Math.sin(g1) * d) * r2, c1, a * 0.7);
      p.dot(x + Math.cos(g0) * r2, y + Math.sin(g0) * r2, c2, a);
    }
  } else if (r > 3) for (let i = 0; i < 6; i++) tdot(p, x + Math.cos(spin * 1.5 + i * 1.047) * r * 0.55, y + Math.sin(spin * 1.5 + i * 1.047) * r * 0.55, c1, a * 0.7);
  p.light(x, y, c1, 0.3 * a);
}

function rings(p, t, o, back) {
  const C = fit(o.palette, 8), h = o.h, cy = -h * 0.5, g = growth(t), a = alpha(t);
  if (g <= 0.02 || a <= 0.02) return;
  for (const [dir, ph0, tilt, rr] of RINGS) ring(p, C, 0, cy, rr * h * g, ((t / 2) * dir + ph0) * TAU, tilt, t * 0.5 * dir, a, back);
}

export function drawBack(p, t, o) {
  rings(p, t, o, true);
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8), SL = o.seal.map(hex), h = o.h, cy = -h * 0.5, S = o.seed, z = h / 28;
  const a = alpha(t);

  // the first instant: a green-white flash at the chest
  const f = seg(t, 0, 0.18);
  if (f < 1) {
    p.glow(0, cy, h * 0.9, C[3], 0.7 * (1 - f));
    p.glow(0, cy, h * 0.4, WHITE, 0.35 * (1 - f) * (1 - f));
  }
  if (a > 0.05) p.glow(0, cy, h * 0.7, C[2], 0.16 * a);

  // the rune seals: one every 0.17 s for a second, shrinking, turning and fading over 1.2 s; the blue-violet square one and the yellow-teal ring one in turn
  for (let i = 0; i < 6; i++) {
    const t0 = i * 0.17, age = t - t0, life = 1.2;
    if (age < 0 || age >= life) continue;
    const q = age / life, square = i % 2 === 0;
    const r = (square ? 4.5 + (1 - 4.5) * q : 5.5 + (2.5 - 5.5) * q) * 1.5 * z;
    const sa = (q < 0.25 ? q / 0.25 : 1 - 0.65 * ((q - 0.25) / 0.75)) * 0.9;
    // blue to violet; yellow to teal to violet
    const c1 = square ? mix(SL[0], SL[1], q) : q < 0.5 ? mix(SL[3], SL[4], q / 0.5) : mix(SL[4], SL[2], (q - 0.5) / 0.5);
    seal(p, 0, cy, r, (square ? 1 : -1) * 1.8 * age, c1, mix(c1, WHITE, 0.55), sa, square);
  }

  // the glints: a cloud 5 by 10 px at the chest, rising a little, twinkling in violet, white and green
  burst(26, S, (R, i) => {
    const t0 = (i / 26) * 1.0 + R.range(0, 0.1), life = R.range(0.5, 1.0), age = t - t0;
    if (age < 0 || age >= life) return;
    const q = age / life, x = R.range(-5, 5) * z * 1.3, y = cy + R.range(-10, 10) * z - 4 * age;
    const tw = Math.sin(age * R.range(14, 22) + i) > -0.2, lit = Math.sin(q * Math.PI);
    if (!tw) return;
    const c = q < 0.3 ? GLINT[0] : q < 0.7 ? GLINT[1] : GLINT[2];
    tdot(p, x, y, c, lit);
    if (lit > 0.6 && i % 2 === 0) {
      p.dot(x + 1, y, c, lit * 0.6);
      p.dot(x - 1, y, c, lit * 0.6);
      p.dot(x, y + 1, c, lit * 0.6);
      p.dot(x, y - 1, c, lit * 0.6);
    }
    p.light(x, y, c, 0.3 * lit);
  });

  rings(p, t, o, false);
}
