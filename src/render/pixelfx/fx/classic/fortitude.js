import { fit, hex, burst, stream, seg, smooth, ease, mix, TAU, WHITE } from "../../core/index.js";
import { tdot, twinkle } from "./_lib.js";
import { pool } from "./_seals.js";

// Power Word: Fortitude landing on its receiver, read from the classic client's own impact (spells/holyword_fortitude_impact_base.m2,
// on the base, 1.9 s). The model is the blessings' (sealofmight_impact_base) with two additions: a flared column of eight panels
// (firering1a, a soft streaked gradient, tinted #faf454) that flashes at 0 s, then grows from the floor to 3.6 yd (43 px) between 0.13 and
// 1.07 s and flickers in height, faint (an eighth to a quarter alpha), gone by 1.8 s; a big and a small yellow-glow quad on the floor
// (2.3 and 1.4 yd across, blue-cyan #16dffd / #66b3fb, in from 0.3 s, held to 1.2 s, out by 1.7 s); and, hovering at 2.9 yd over the
// feet (a body's head and a little more), a white holy rune (holy_rune_128: a lotus sun over a T-cross, 0.7 yd, twice, in and out with
// the glows) in a ring of blue frost runes (runefrost, 1.4 yd across) that turns once in 3.3 s. The one emitter: cyan to blue to white
// eight-pointed stars (star8b, 1 to 2 px, 21 a second for a second) drifting a few pixels over a 1.2 yd patch of the floor.
// Here: the column a translucent streaked wall (back and front) with a bright rim, the blue glows pools on the floor, the rune ring
// turned a little towards us and the emblem inside it, the stars twinkling in the pool and a few lifted up the column.
// On purpose: the column is stronger than the client's eighth to a quarter alpha (it wouldn't read at 12 px a yard) and 8 px wide at
// its foot; the ring is drawn flat-on, a little squashed, with its glyphs as lit marks (a rune is a pixel at this size); a few motes lift up the
// column and glint at its top, and a short white flash opens it at the feet.

const D = 2.0;

export const meta = {
  name: "Power Word: Fortitude",
  desc: "Power Word: Fortitude: a pale gold column rises from the feet over a blue glow, a holy rune turns in a ring of blue runes over the head, cyan stars twinkle.",
  tags: ["classic", "holy", "priest", "buff", "fortitude", "power word", "pillar", "runes", "aura", "character", "one-shot"],
  size: [64, 96],
  origin: [32, 82],
  duration: D,
  loop: false,
  fps: 30,
  bg: "ground",
  actor: 2,
  // palette: the column (the client's #faf454 gold); cool: the glows, ring and stars (#16dffd, #66b3fb); h: the body's height (px)
  options: {
    palette: ["#2a2008", "#5a4a10", "#9a8a1c", "#d8cc34", "#faf454", "#fffaa0", "#fffde8", "#ffffff"],
    cool: ["#06142c", "#0c2c58", "#16508c", "#2a84d0", "#66b3fb", "#7cdcff", "#b8f6ff", "#ffffff"],
    h: 28,
    seed: 12,
  },
};

const SQ = 0.34;

/** The column's height factor: grows between 0.13 and 1.07 s, then flickers (the client's 44 to 61 times the panels' height) until it goes. */
function colH(t) {
  const g = ease.outCubic(seg(t, 0.13, 1.07));
  if (t < 1.07) return g;
  return 0.86 + 0.14 * Math.sin(t * 31) * Math.sin(t * 13 + 1);
}
/** The column's alpha: a flash at 0, 0.12 at 0.17 s, 0.23 at 1 s, 0.14 at 1.37 s, gone by 1.8 s (its texture weight), here stronger. */
function colA(t) {
  if (t < 0.17) return smooth(0.08, 0.17, t) * 0.4;
  if (t < 1.03) return 0.4 + 0.4 * seg(t, 0.17, 1.03);
  return (0.8 - 0.35 * seg(t, 1.03, 1.37)) * (1 - smooth(1.4, 1.8, t));
}
/** The glows, the runes and the ring: in from 0.3 s, full by 1.0 s, held to 1.25, out by 1.65 s (the texture weights, which peak at 1.03 to 1.23 s). */
const runeA = (t) => smooth(0.3, 1.0, t) * (1 - smooth(1.25, 1.68, t));

/** One wall of the column: half width R at the foot (7 % wider at the top), height H; bright at the foot, fading up, streaked, brighter at its rim. */
function wall(p, t, C, R, H, a, back, seed) {
  if (H < 2 || a <= 0.01) return;
  const k = back ? 0.95 : 0.6;
  p.each(-R - 2, -H - 1, R + 2, 1, (x, y, sx, sy) => {
    const u = -y / H;
    if (u < 0 || u > 1) return;
    const w = R * (1 + 0.4 * u), ax = Math.abs(x) / w;
    if (ax >= 1) return;
    const streak = 0.55 + 0.45 * Math.sin(x * 2.1 + seed + y * 0.35 - t * 9) * Math.sin(x * 0.9 - t * 4.3 + seed * 2);
    const rim = 0.55 + 0.45 * ax * ax;
    const al = k * a * rim * streak * (1 - u * 0.8) ** 1.1 * (1 - ax * ax * 0.3);
    if (al < 0.02) return;
    const c = u < 0.2 ? C[6] : u < 0.45 ? C[5] : u < 0.75 ? C[4] : C[3];
    p.blendPx(sx, sy, c, al);
    p.add(sx, sy, C[4], al * 0.28);
  });
}

/** The holy rune of the client's texture (a lotus sun over a T-cross), 7 x 9 px, its top-left corner at (x, y). */
const EMBLEM = [
  "..ooo..",
  ".o###o.",
  "..ooo..",
  "ooooooo",
  "#######",
  ".o###o.",
  "..###..",
  "..#o#..",
  "...#...",
];

export function drawBack(p, t, o) {
  const C = fit(o.palette, 8), K = fit(o.cool, 8), h = o.h, H = h * 1.5 * colH(t), a = colA(t), ra = runeA(t);
  // the glows on the floor: the big one and the small one, blue and cyan
  pool(p, 0, -1, 15, 5.4, K[3], 0.9 * ra);
  pool(p, 0, -1, 9, 3.4, K[5], 0.7 * ra);
  wall(p, t, C, 7, H, a, true, 1.3);
  wall(p, t, C, 4.5, H * 0.5, a * 0.8, true, 4.1);
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8), K = fit(o.cool, 8), h = o.h, S = o.seed, H = h * 1.5 * colH(t), a = colA(t), ra = runeA(t);
  // the front wall of the column, and the body's glow inside it
  wall(p, t, C, 7, H, a, false, 1.3);
  wall(p, t, C, 4.5, H * 0.5, a * 0.8, false, 4.1);
  if (a > 0.02) {
    p.glow(0, -h * 0.45, 13, C[4], 0.26 * a);
    p.glow(0, -2, 9, K[5], 0.4 * a);
  }
  // the flash that opens it, at the feet
  if (t < 0.3) {
    p.glow(0, -2, 15, C[6], 0.7 * Math.exp(-t * 11));
    p.glow(0, -2, 7, WHITE, 0.55 * Math.exp(-t * 22));
  }

  // over the head: the ring of blue frost runes turning (once in 3.3 s) with the white holy rune in it
  if (ra > 0.06) {
    const cy = -h * 1.3 + Math.sin(t * 2.4) * 0.5, R = 8.4, ry = R * 0.82, turn = (t / 3.333) * TAU;
    p.glow(0, cy, 13, K[3], 0.3 * ra);
    p.glow(0, cy, 7, K[5], 0.22 * ra);
    const n = Math.ceil(R * TAU * 1.4);
    for (let i = 0; i < n; i++) {
      const g = (i / n) * TAU;
      tdot(p, Math.cos(g) * R, cy + Math.sin(g) * ry, i % 9 === 0 ? K[7] : K[4], 0.85 * ra);
    }
    // the inner rim, dim, and eight glyphs turning on the band between them (a lit pair of pixels each: the rune at this size)
    for (let i = 0; i < n; i++) {
      const g = (i / n) * TAU;
      tdot(p, Math.cos(g) * (R - 2.3), cy + Math.sin(g) * (ry - 2.3), K[3], 0.5 * ra);
    }
    for (let k = 0; k < 8; k++) {
      const g = turn + (k / 8) * TAU, ca = Math.cos(g), sa = Math.sin(g), rr = R - 1.2, big = k % 2 === 0;
      const x = ca * rr, y = cy + sa * ry * (rr / R);
      tdot(p, x, y, big ? K[7] : K[6], ra);
      tdot(p, x - sa * 0.9, y + ca * 0.9, K[5], 0.7 * ra);
      p.light(x, y, K[5], 0.3 * ra);
    }
    // the white holy rune, in the middle: a pale glow, the sprite warming to gold at its rim
    p.glow(0, cy, 7, K[4], 0.18 * ra);
    p.sprite(EMBLEM, { "#": C[7], o: C[4] }, -3, cy - 4, { a: ra * 0.95 });
  }

  // the stars: cyan to blue to white, 21 a second for a second, twinkling in a patch of the floor (the client's 1 to 2 px, drawn as 3 px crosses)
  stream(t, 0.03, 1.1, 21, S + 3, 0.4, (age, life, R) => {
    const q = age / life, x = R.range(-8, 8) + R.range(-3, 3) * q, y = R.range(-1.5, 1.5) - 1 - q * 3;
    const c = q < 0.45 ? mix(hex("#68fff3"), hex("#315be3"), q / 0.45) : mix(hex("#315be3"), WHITE, (q - 0.45) / 0.55);
    const al = Math.sin(q * Math.PI) * 0.95;
    if ((Math.floor(age * 22 + R.range(0, 4)) & 1) === 0 && q > 0.2) return;
    tdot(p, x, y, c, al);
    if (al > 0.55) {
      tdot(p, x - 1, y, c, al * 0.6);
      tdot(p, x + 1, y, c, al * 0.6);
      tdot(p, x, y - 1, c, al * 0.6);
    }
    p.light(x, y, K[5], 0.3 * al);
  });
  // on purpose: cyan motes lifted up the column, and glints at its top
  stream(t, 0.35, 1.3, 14, S + 8, (g) => g.range(0.45, 0.65), (age, life, R) => {
    const q = age / life, x = R.range(-6, 6), y = -R.range(0.02, 0.35) * h - q * h * 0.6;
    const al = Math.sin(q * Math.PI) * 0.85;
    tdot(p, x, y, q < 0.4 ? K[7] : K[6], al);
    tdot(p, x, y + 1, K[5], al * 0.6);
    p.light(x, y, K[5], 0.35 * al);
  });
  burst(3, S, (R) => {
    const t0 = 0.8 + R.range(0, 0.6), life = R.range(0.25, 0.35), q = (t - t0) / life;
    if (q < 0 || q > 1) return;
    twinkle(p, R.range(-5, 5), -h * R.range(0.8, 1.1), 1 + 0.8 * Math.sin(q * Math.PI), K, Math.sin(q * Math.PI) * 0.9);
  });
}
