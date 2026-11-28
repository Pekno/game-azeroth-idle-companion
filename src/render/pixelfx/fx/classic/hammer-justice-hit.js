import { fit, burst, fly, lerp, clamp, TAU, WHITE, hex, mix } from "../../core/index.js";
import { SCHOOL, tdot } from "./_lib.js";

// Hammer of Justice landing on a chest, read from the classic client's own impact (spells/fistofjustice_impact_chest.m2, 1.7 s of
// sequence, about 0.65 s visible): a ring of yellow runes (the rune1c texture, a thin gold circle of glyphs) pops round the chest
// three times, at 0, 0.13 and 0.3 s, each swelling from 0.64 to 1.55 times its size in a third of a second (a ring 22 px wide) and
// drifting on to 1.9 times, a yellow glow under the first; and for the first 0.27 s a spray of small yellow-white four-point stars
// (star32, 70 a second, 53 px/s, twinkling) shot out all round, going from yellow to pale and thinning in 0.4 s.
// On purpose (the owner, 2026-11-25: "less light effect, and a small hammer going down onto the target to stun it"): a small
// golden-steel hammer drops from over the head and strikes the crown at 0.2 s, and only the first ring and a few of the stars
// answer the blow (the client's three rings and nineteen stars were too much light); the ring is drawn as a ring of 12 dashes
// with a thin line each side (the glyphs would be mush at 1x).

const D = 0.8;

export const meta = {
  name: "Hammer of Justice hit",
  desc: "Hammer of Justice on a target: a small hammer drops from above onto the head, a small gold rune ring and a few yellow stars answer the blow.",
  tags: ["classic", "holy", "paladin", "hammer of justice", "stun", "hammer", "rune", "ring", "impact", "hit", "one-shot"],
  size: [80, 104],
  origin: [40, 70],
  duration: D,
  loop: false,
  fps: 30,
  bg: "dark",
  options: { palette: SCHOOL.holy, size: 1, seed: 11 },
};

/** The stars' colours over their life, from the client: yellow, gold, white. */
const STAR = ["#fcff1e", "#f6d551", "#ffffff"].map(hex);
const lerp3 = (ramp, q) => (q < 0.35 ? mix(ramp[0], ramp[1], q / 0.35) : mix(ramp[1], ramp[2], (q - 0.35) / 0.65));

/** One rune ring: radius r, alpha a, turned by `rot`: two thin circles and twelve glyph dashes between them. */
function runes(p, C, r, a, rot, tw, glyphs = true) {
  if (a <= 0.02 || r < 2) return;
  const n = Math.ceil(r * 5.2);
  // the circles, translucent (inner a little dimmer)
  for (let i = 0; i < n; i++) {
    const g = (i / n) * TAU;
    tdot(p, Math.cos(g) * r, Math.sin(g) * r, i % 2 ? C[5] : C[4], Math.min(1, a * 1.3));
  }
  // the glyphs: twelve short strokes between the circles, uneven, some drawn longer; they flicker a little
  for (let k = 0; glyphs && k < 12; k++) {
    const g = rot + (k / 12) * TAU, len = k % 3 === 0 ? 2.2 : k % 3 === 1 ? 1.4 : 1.9, flick = Math.sin(tw + k * 2.3) > -0.55 ? 1 : 0.5;
    const ca = Math.cos(g), sa = Math.sin(g), r0 = r - 3.4, r1 = r0 + len;
    p.line(ca * r0, sa * r0, ca * r1, sa * r1, k % 4 === 0 ? WHITE : C[6], a * flick);
  }
  p.glowRing(0, 0, r - 1.3, 2.4, C[4], 0.35 * a);
}

/** The hammer's steel and its wooden haft. */
const STEEL = ["#2a2f40", "#5a6684", "#98a8c4", "#dfe8f6"].map(hex);
const HAFT = ["#3a2412", "#7a5230"].map(hex);

/** A small hammer, head down: its head's bottom edge at (x, y), 9 px of haft above it. */
function hammer(p, C, x, y, a) {
  if (a <= 0.02) return;
  for (let v = -4; v <= 4; v++) for (let u = 0; u < 5; u++) {
    const edge = u === 0 || u === 4 || Math.abs(v) === 4;
    const c = edge ? (u === 4 || v > 0 ? STEEL[0] : STEEL[2]) : v < 0 ? STEEL[3] : STEEL[2];
    p.dot(x + v, y - u, c, a);
  }
  for (let u = 5; u < 15; u++) { p.dot(x, y - u, HAFT[1], a); p.dot(x + 1, y - u, HAFT[0], a); }
  p.dot(x, y - 14, C[5], a);
  p.light(x, y - 2, C[4], 0.25 * a);
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8), z = o.size, S = o.seed;
  if (t >= D) return;
  const HIT = 0.2, TOP = -14;

  // the hammer drops from 36 px over the crown, faster as it falls, and stays a beat on the head before it goes
  if (t < HIT) hammer(p, C, 0, lerp(TOP - 40, TOP, (t / HIT) ** 2), 1);
  else if (t < HIT + 0.16) hammer(p, C, 0, TOP, 1 - ((t - HIT) / 0.16) ** 2);

  const u0 = t - HIT;
  if (u0 < 0) return;
  // a flash where it lands, then a short glow on the body
  if (u0 < 0.12) p.glow(0, TOP + 2, 9 * z, C[5], 0.5 * (1 - u0 / 0.12));
  if (u0 < 0.4) p.glow(0, 0, 10 * z * (0.7 + u0), C[3], 0.28 * (1 - u0 / 0.4));
  // the one ring of runes, small, round the chest
  const sc = u0 < 0.33 ? lerp(0.64, 1.3, u0 / 0.33) : lerp(1.3, 1.5, clamp((u0 - 0.33) / 1.4, 0, 1));
  const a = u0 < 0.1 ? 1 : 1 - (u0 - 0.1) / 0.4;
  if (a > 0) runes(p, C, 7.1 * sc * z, a * 0.8, u0 * 0.9, t * 30, true);

  // a few stars thrown out of the blow
  burst(8, S, (R, i) => {
    const b = HIT + (i / 8) * 0.1, life = 0.35, age = t - b;
    if (age < 0 || age >= life) return;
    const q = age / life, g = R.range(Math.PI * 1.05, Math.PI * 1.95) + (i % 2 ? Math.PI : 0), sp = 40 * R.range(0.8, 1.2) * z;
    const x = Math.cos(g) * sp * age, y = TOP + 4 + Math.sin(g) * sp * age * 0.7 + 30 * age * age;
    const c = lerp3(STAR, q), al = 1 - q;
    p.dot(x, y, WHITE, al);
    p.dot(x + 1, y, c, al * 0.8); p.dot(x - 1, y, c, al * 0.8); p.dot(x, y + 1, c, al * 0.8); p.dot(x, y - 1, c, al * 0.8);
  });
}
