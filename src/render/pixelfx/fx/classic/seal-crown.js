import { fit, hex, burst, stream, seg, smooth, ease, mix, TAU, WHITE } from "../../core/index.js";
import { tdot } from "./_lib.js";
import { riseMote } from "./_auras.js";
import { runeCircle } from "./_seals.js";

// A paladin's seal (Seal of Righteousness, of the Crusader and of Command all play the same model), read from the classic client's
// own impact (spells/innerfire_base.m2, on the base for 2.8 s, the priest's Inner Fire model): a gold rune circle (rune1d: a bright
// inner ring and a band of glyphs, 0.87 yd across) lies at the feet, fades in at 0.33 s and rises up the body to 2.7 yd over the
// head by 1.47 s, turning once a second and a half, gone as it tops out; with it climb a soft yellow glow (yellow_glow3, growing
// from a point to 0.65 yd) and a small crown of twelve gold points (crown_128x32, 0.16 yd across) wrapped round a rune emblem of
// two horns (innerfire_rune_128), which settle over the head at 1.2 s, glow to 0.3 and hold to 1.9 s before they fade out by
// 2.2 s. At the feet, 25 a second for half a second, rings of smoke (shockwavewater1, 9.5 px closing to 3 px over 1 s, orange to
// pale cyan to yellow) drift out of the floor and shrink.
// Here: the ring is a flat ellipse rising through the body (its far half behind it), a faint copy trails it, the glow and the crown
// rise to hover over the head, the smoke rings are soft squashed discs on the floor.
// On purpose: the crown is drawn as a 7 px sprite (a point at 12 px a yard would be a pixel), brighter than the client's third of
// alpha so it reads; the ring leaves two ghosts so its climb is seen; a few gold motes lift off the body behind it.

const D = 2.3;

export const meta = {
  name: "Seal (rising rune circle)",
  desc: "A seal taking hold: a gold rune circle rises from the feet through the body and over the head while a small crown of light settles above it, smoke rings fading on the floor.",
  tags: ["classic", "holy", "seal", "righteousness", "crusader", "command", "buff", "paladin", "runes", "crown", "aura", "character", "one-shot"],
  size: [64, 96],
  origin: [32, 80],
  duration: D,
  loop: false,
  fps: 30,
  bg: "ground",
  actor: 2,
  // h: the body's height (px)
  options: { palette: ["#2a1c08", "#5a3e10", "#9a6c18", "#d8a428", "#f4d143", "#ffde7b", "#fff3c0", "#ffffff"], h: 28, seed: 6 },
};

const SQ = 0.34;
const TOP = (h) => -(h + 5); // where the ring tops out: the client's 2.7 yd over the feet, at the game's 12 px a yard

/** The ring's height at t (0 at the feet): linear between 0.33 and 1.47 s (the client's bone keys). */
const rise = (t, h) => TOP(h) * seg(t, 0.33, 1.47);
/** The ring's alpha: in 0.33 to 0.5 s, held to 1.17, out by 1.47 s. */
const ringA = (t) => smooth(0.33, 0.5, t) * (1 - smooth(1.17, 1.47, t));

/** The crown over the head: 7 px wide, its points up, a lit band under them, an emblem of two horns above. Anchored at its base centre. */
const CROWN = [
  "#..#..#",
  "##.#.##",
  "#######",
  ".o.o.o.",
];
function crown(p, x, y, C, a) {
  if (a <= 0.02) return;
  const pal = { "#": C[6], o: C[4] };
  p.sprite(CROWN, pal, x - 3, y - 3, { a });
  // the emblem: two horns curving up and out of a small flame
  p.dot(x, y - 5, WHITE, a);
  p.dot(x - 2, y - 6, C[6], a * 0.9);
  p.dot(x + 2, y - 6, C[6], a * 0.9);
  p.dot(x - 3, y - 8, C[5], a * 0.8);
  p.dot(x + 3, y - 8, C[5], a * 0.8);
}

/** A soft squashed disc on the floor (a smoke ring seen from the side): translucent, brighter at its rim. */
function floorPuff(p, x, y, r, c, a) {
  if (r < 0.8 || a <= 0.01) return;
  const ry = Math.max(0.7, r * 0.4);
  p.each(x - r, y - ry, x + r, y + ry, (lx, ly, sx, sy) => {
    const dx = (lx - x) / r, dy = (ly - y) / ry, d = dx * dx + dy * dy;
    if (d >= 1) return;
    p.blendPx(sx, sy, c, a * (0.45 + 0.55 * d));
  });
}

export function drawBack(p, t, o) {
  const C = fit(o.palette, 8), h = o.h;
  const a = ringA(t);
  if (a > 0.01) {
    const y = rise(t, h), turn = (t / 1.5) * TAU;
    runeCircle(p, 0, y, 10.4, SQ, turn, C[5], C[6], a * 0.9, true, 10, 0.64, true);
    for (const [d, k] of [[0.09, 0.3]]) {
      if (t - d > 0.33) runeCircle(p, 0, rise(t - d, h), 10.4, SQ, turn - d * 4, C[4], C[5], ringA(t - d) * k, true, 0, 0.64, true);
    }
  }
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8), h = o.h, seed = o.seed;
  const a = ringA(t);
  // the light the circle leaves: a pool on the floor at its start, then a glow on the body where it passes
  p.glow(0, -1, 14, C[4], 0.55 * smooth(0.1, 0.4, t) * (1 - smooth(0.9, 1.7, t)));
  if (a > 0.01) {
    const y = rise(t, h), turn = (t / 1.5) * TAU;
    runeCircle(p, 0, y, 10.4, SQ, turn, C[5], C[6], a * 0.9, false, 10, 0.64, true);
    for (const [d, k] of [[0.09, 0.3]]) {
      if (t - d > 0.33) runeCircle(p, 0, rise(t - d, h), 10.4, SQ, turn - d * 4, C[4], C[5], ringA(t - d) * k, false, 0, 0.64, true);
    }
    p.glow(0, y, 12, C[5], 0.4 * a);
    p.glow(0, y, 6, C[7], 0.2 * a);
    // gold motes lifted off the body in its wake
  }
  burst(14, seed + 2, (R) => {
    const t0 = R.range(0.4, 1.3), life = R.range(0.3, 0.45), u = (t - t0) / life;
    if (u < 0 || u > 1) return;
    riseMote(p, R.range(-6, 6), rise(t0, h) - u * 7 - R.range(0, 3), C, Math.sin(u * Math.PI) * 0.8);
  });
  // the glow and the crown climbing to the head and holding there (the client's quads, rising and growing from 0.2 s to 1.2 s)
  const q = seg(t, 0.2, 1.2), up = ease.inOutQuad(q) * 0.5 + q * 0.5, hover = Math.sin(t * 3.2) * 0.6;
  const gy = -9.5 + (TOP(h) + 9.5) * up + hover;
  const ga = smooth(0.2, 1.2, t) * (1 - smooth(1.9, 2.2, t));
  if (ga > 0.01) {
    const gr = 2.5 + 3.5 * q;
    p.glow(0, gy, gr + 5, C[4], 0.4 * ga);
    p.glow(0, gy, gr, C[6], 0.4 * ga);
    crown(p, 0, Math.round(gy - 4 + ((1 - up) * 8)), C, ga * 0.95 * smooth(0.5, 1.0, t));
  }
  // the smoke rings at the feet: 25 a second for half a second, rings 9.5 px closing to 3 px over a second, orange to pale cyan to yellow
  stream(t, 0, 0.5, 25, seed + 9, 1.0, (age, life, R) => {
    const u = age / life, g = R.range(0, TAU), sp = R.range(0.1, 1.9) * 5;
    const x = Math.cos(g) * sp * age * 1.3 + R.range(-3.3, 3.3) * (R.next() > 0.5 ? 1 : 0);
    const y = -2 + Math.sin(g) * sp * age * 0.5;
    const r = (9.5 - 6.4 * u) * 0.5;
    const c = u < 0.5 ? mix(hex("#ffae00"), hex("#fff0c0"), u / 0.5) : mix(hex("#fff0c0"), hex("#ebed36"), (u - 0.5) / 0.5);
    floorPuff(p, x, y, r, c, 0.34 * Math.sin(u * Math.PI));
  });
}
