import { fit, hex, burst, stream, seg, smooth, ease, mix, TAU, WHITE } from "../../core/index.js";
import { tdot, twinkle } from "./_lib.js";
import { riseMote } from "./_auras.js";
import { LOOKS, stops, pool, runeCircle } from "./_seals.js";

// A blessing landing at its receiver's feet, read from the classic client's own impact (spells/sealofmight_impact_base.m2 and its
// four recolourings, played on the base for 1.9 s: Blessing of Might, of Wisdom and of Kings (sealofwisdom), of Sanctuary
// (sealoffury), of Protection (sealofprotection) and Righteous Fury (sealofwrath)). The model is flat quads on the floor and one
// flared ring of panels: a big soft glow on the floor (red_glow3, blue_glow2, purple_glow, yellow_glow3a: fades in by 0.57 s, holds,
// gone by 1.73 s), a thin rune ring with four crosses (aurarune8) that swells from 7 to 13 px as it fades in and out by 1.5 s, four
// runes inside it (rune8: fade in to 0.93 s, shrink away), and a pillar of light, eight panels of a streaked gradient (ribbonblur:
// bright at the foot, fading up) standing round the body, 6 to 10 px wide, that grows to body height between 0.13 and 1.07 s and
// then flickers in height until it is gone (faint, a quarter alpha at most). Its one emitter: 21 specks a second for a second, born
// on the floor within 8 px, rising 5 px in 0.4 s (ribbonmagic, 1 to 2 px, colour over their life per model).
// Here, in a side-on scene: the same, the circle on the floor plane (an ellipse, its far half behind the body), the pillar a
// translucent streaked wall round the body with a brighter rim, the specks rising.
// On purpose: the pillar is stronger than the client's quarter alpha (it would not read at 12 px a yard); a few more specks rise
// up the pillar and glint at its top, and a short white flash at the feet starts it so the blessing lands; the rune ring turns slowly.
// One effect for the six models: `look` picks the client's colours (LOOKS in _seals.js: might, wisdom, sanctuary, protection, fury).

const D = 2.0;

export const meta = {
  name: "Blessing (rune circle)",
  desc: "A blessing at the feet: a glow and a rune circle swell on the floor, a pillar of light grows round the body and goes. Looks: might, wisdom, sanctuary, protection, fury.",
  tags: ["classic", "holy", "buff", "blessing", "might", "wisdom", "kings", "sanctuary", "protection", "righteous fury", "aura", "runes", "ground", "character", "one-shot"],
  size: [64, 84],
  origin: [32, 70],
  duration: D,
  loop: false,
  fps: 30,
  bg: "ground",
  actor: 2,
  // look: the client's model colouring; palette: its ramp (dark to bright), replaced when you pass another; h: the body's height (px)
  options: { look: "might", palette: LOOKS.might.ramp, h: 28, seed: 4 },
};

const SQ = 0.34; // the floor plane's squash

/** The look this call draws: the named one, its ramp replaced when the caller gave a ramp of its own. */
function look(o) {
  const L = LOOKS[o.look] ?? LOOKS.might;
  const own = o.palette && o.palette.join() !== LOOKS.might.ramp.join();
  return { C: fit(own ? o.palette : L.ramp, 8), S: L.spark };
}

/** The pillar's height factor at t: grows between 0.13 and 1.07 s, then flickers (the client's bones: 44 to 61 times the panels' height) until it goes. */
function pillarH(t) {
  const g = ease.outCubic(seg(t, 0.13, 1.07));
  if (t < 1.07) return g;
  const f = 0.86 + 0.14 * Math.sin(t * 31) * Math.sin(t * 13 + 1);
  return f;
}
/** The pillar's alpha: 0.12 at 0.17 s, 0.23 at 1 s, 0.14 at 1.37 s, gone by 1.67 s (its texture weights), here a little stronger. */
function pillarA(t) {
  if (t < 0.17) return smooth(0.1, 0.17, t) * 0.4;
  if (t < 1.03) return 0.4 + 0.4 * seg(t, 0.17, 1.03);
  return 0.8 - 0.35 * seg(t, 1.03, 1.37) - 0.45 * smooth(1.37, 1.67, t) * 0.95;
}

/** One panel ring of the pillar: half width R at the foot, a little wider at the top, height H; bright at the foot, fading up, streaked, brighter at its rim. */
function pillar(p, t, C, R, H, a, back, seed) {
  if (H < 2 || a <= 0.01) return;
  const k = back ? 0.95 : 0.6;
  const top = -H;
  p.each(-R - 2, top - 1, R + 2, 1, (x, y, sx, sy) => {
    const u = -y / H; // 0 at the foot, 1 at the top
    if (u < 0 || u > 1) return;
    const w = R * (1 + 0.28 * u), ax = Math.abs(x) / w;
    if (ax >= 1) return;
    // each panel's shimmer: vertical streaks that crawl up
    const streak = 0.55 + 0.45 * Math.sin(x * 2.1 + seed + y * 0.35 - t * 9) * Math.sin(x * 0.9 - t * 4.3 + seed * 2);
    const rim = 0.55 + 0.45 * ax * ax;
    const al = k * a * rim * streak * (1 - u * 0.82) ** 1.1 * (1 - ax * ax * 0.3);
    if (al < 0.02) return;
    const c = u < 0.2 ? C[6] : u < 0.45 ? C[5] : u < 0.75 ? C[4] : C[3];
    p.blendPx(sx, sy, c, al);
    p.add(sx, sy, C[4], al * 0.28);
  });
}

export function drawBack(p, t, o) {
  const { C } = look(o), h = o.h;
  // the glow on the floor (red_glow3 and its kind: two quads on the base), a pool wider than the body
  const g = smooth(0, 0.57, t) * (1 - smooth(1.5, 1.73, t));
  pool(p, 0, -1, 17, 6.5, C[3], 0.95 * g);
  pool(p, 0, -1, 10, 4, C[4], 0.6 * g);
  // the rune ring: swells from 7 to 13 px, in by 0.57 s, out by 1.5 s; its far half behind the body
  const rq = ease.outCubic(seg(t, 0, 1.5)), ra = smooth(0, 0.4, t) * (1 - smooth(0.9, 1.5, t));
  const turn = 0.3 + t * 0.5;
  runeCircle(p, 0, 0, 6.5 + 6.5 * rq, SQ, turn, C[5], C[6], 0.85 * ra, true, 8);
  // the pillar, its back wall
  const H = h * 1.08 * pillarH(t), a = pillarA(t);
  pillar(p, t, C, 9.5, H, a, true, 1.3);
  pillar(p, t, C, 6.5, H * 0.45, a * 0.8, true, 4.1);
}

export function draw(p, t, o) {
  const { C, S } = look(o), h = o.h, seed = o.seed;
  const rq = ease.outCubic(seg(t, 0, 1.5)), ra = smooth(0, 0.4, t) * (1 - smooth(0.9, 1.5, t));
  const turn = 0.3 + t * 0.5;
  // the rune ring's near half
  runeCircle(p, 0, 0, 6.5 + 6.5 * rq, SQ, turn, C[5], C[6], 0.85 * ra, false, 8);
  // the four runes inside it (rune8): in to 0.93 s, shrinking away by 1.5 s: little hooked strokes on the diagonals
  const rr = smooth(0.1, 0.93, t) * (1 - smooth(0.93, 1.5, t)), s8 = 1 - 0.45 * seg(t, 0.93, 1.5);
  if (rr > 0.02) {
    for (let k = 0; k < 4; k++) {
      const g = Math.PI / 4 + k * (Math.PI / 2) - t * 0.4, ca = Math.cos(g), sa = Math.sin(g), R = 3.8 * s8;
      const x = ca * R, y = sa * R * SQ * 1.1;
      tdot(p, x, y, C[6], 0.9 * rr);
      tdot(p, x + (sa > 0 ? -1 : 1) * ca * 0, y + (sa > 0 ? 1 : -1), C[5], 0.7 * rr);
      tdot(p, x + (ca > 0 ? 1 : -1), y, C[5], 0.7 * rr);
      p.light(x, y, C[5], 0.3 * rr);
    }
  }
  // the pillar's front wall, lighter, and the body's glow inside it
  const H = h * 1.08 * pillarH(t), a = pillarA(t);
  pillar(p, t, C, 9.5, H, a, false, 1.3);
  pillar(p, t, C, 6.5, H * 0.45, a * 0.8, false, 4.1);
  if (a > 0.02) {
    p.glow(0, -h * 0.45, 13, C[4], 0.12 * a * 2.2);
    p.glow(0, -2, 9, C[5], 0.2 * a * 2);
  }
  // the white flash that lands it, at the feet
  if (t < 0.3) {
    p.glow(0, -2, 15, C[6], 0.7 * Math.exp(-t * 11));
    p.glow(0, -2, 7, WHITE, 0.55 * Math.exp(-t * 22));
  }
  // the client's specks: 21 a second for a second, born on the floor within 8 px, rising 5 px in 0.4 s (colour over their life)
  stream(t, 0.03, 1.1, 21, seed + 3, 0.4, (age, life, R) => {
    const q = age / life, g = R.range(0, TAU), rad = Math.sqrt(R.next()) * 8;
    const x = Math.cos(g) * rad, y = Math.sin(g) * rad * SQ - 1 - q * 6;
    const c = hex(stops(S, q)), al = Math.sin(q * Math.PI) * 0.95;
    tdot(p, x, y, WHITE, al * (q < 0.25 ? 0.9 : 0));
    tdot(p, x, y, c, al);
    tdot(p, x, y - 1, c, al * 0.6);
    p.light(x, y, c, 0.35 * al);
  });
  // on purpose: more motes lifted up the pillar, and a glint at its top
  stream(t, 0.35, 1.3, 13, seed + 8, (g) => g.range(0.45, 0.65), (age, life, R) => {
    const q = age / life, x = R.range(-6.5, 6.5), y = -R.range(0.02, 0.35) * h - q * h * 0.55;
    riseMote(p, x, y, C, Math.sin(q * Math.PI) * 0.8);
  });
  burst(3, seed, (R) => {
    const t0 = 0.8 + R.range(0, 0.6), life = R.range(0.25, 0.35), q = (t - t0) / life;
    if (q < 0 || q > 1) return;
    twinkle(p, R.range(-5, 5), -h * R.range(0.7, 1.05), 1 + 0.8 * Math.sin(q * Math.PI), C, Math.sin(q * Math.PI) * 0.9);
  });
}
