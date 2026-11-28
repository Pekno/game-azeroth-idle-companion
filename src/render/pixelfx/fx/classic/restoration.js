import { fit, burst, stream, smooth, seg, ease, TAU, WHITE, hex } from "../../core/index.js";
import { tdot, twinkle, envelope } from "./_lib.js";
import { RESTORATION, butterfly, waveRing } from "./_nature.js";

// The druid's restoration heal landing, read from the classic client's own model (spells/restoration_impact_base.m2, 1.87 s, on the
// target's base: Healing Touch, Regrowth, Swiftmend and Innervate all play this same model on the caster and the target): four butterflies
// (the butterfly texture, tinted lime #abfa00 and fading in over 0.4 s, out over the last 0.43 s) flapping on a bone that carries them in
// one turn round the body, 0.8 yd (10 px) out, while it lifts them 2.27 yd (27 px) from the hips to over the head (eased out a little here so they clear the hips sooner); a column of soft yellow-green
// glows (yellow_glow_dim2, green_glow3, one every 4 to 17 px up the body) with a star7b glint and a lensflare ring, popping 28 % bigger in the first
// 70 ms; a burst of 1 px green specks rising off the feet from 0.1 to 0.63 s; and white stars turning green (yellow_star_dim, 23 a second, 1 s each,
// 4.2 px shrinking to nothing) rising off the body at 33 px/s.
// On purpose: the butterflies are drawn 9 px across so their wings read; the column's glows are drawn a little stronger; stars are small twinkles.

const D = 2.05, TURN = 1.9;

// where the four butterflies start: angle round the body (rad) and height (px) from the model's bones, their own phase of the flap
const FLY = [
  { a: 1.08, y: 4.6, ph: 0 }, // bone 9 (0.35, 0.67)
  { a: 4.37, y: 7.9, ph: 0.3 }, // bone 10 (-0.33, -0.91)
  { a: 2.25, y: 3.7, ph: 0.6 }, // bone 11 (-0.48, 0.60)
  { a: 5.98, y: 7.3, ph: 0.15 }, // bone 12 (0.78, -0.24)
];

export const meta = {
  name: "Restoration (heal)",
  desc: "A druid's heal landing: four lime butterflies spiral up round the body in one turn under a column of yellow-green light; green specks and white stars rise. One-shot.",
  tags: ["classic", "nature", "heal", "druid", "healing touch", "regrowth", "swiftmend", "innervate", "butterfly", "character", "one-shot"],
  size: [64, 88],
  origin: [32, 76],
  duration: D,
  loop: false,
  fps: 30,
  bg: "ground",
  actor: 2,
  // palette: its ramp (the client's lime and yellow-green by default); h: the body's height; size: the butterflies' span in px
  options: { palette: RESTORATION, h: 28, size: 9, seed: 5 },
};

const fade = (t) => smooth(0, 0.4, t) * (1 - smooth(1.43, 1.87, t));

/** The butterfly i at time t: its x, y (down), depth (+ toward the viewer) and the lift. */
function pos(i, t, h) {
  const f = FLY[i], th = f.a + (t / TURN) * TAU, r = 10, u = Math.min(1, t / 1.867), lift = (0.5 * u + 0.5 * ease.outQuad(u)) * 27;
  return { x: Math.cos(th) * r, y: -(f.y + lift) + Math.sin(th) * r * 0.3, z: Math.sin(th), th, h };
}

function butterflies(p, t, o, C, back) {
  const a = fade(t);
  if (a <= 0.01) return;
  for (let i = 0; i < 4; i++) {
    // its trail: glints left where it was, thinning
    for (let j = 5; j >= 1; j--) {
      const tt = t - j * 0.045;
      if (tt < 0.05) continue;
      const q = pos(i, tt, o.h);
      if (q.z < 0 !== back) continue;
      const fa = (1 - j / 6) ** 1.6 * a * 0.8;
      tdot(p, q.x, q.y, j < 3 ? C[6] : C[4], fa);
      if (j < 4) p.light(q.x, q.y, C[4], 0.25 * fa);
    }
    const q = pos(i, t, o.h);
    if (q.z < 0 !== back) continue;
    // the far side is dimmer and a little smaller
    const s = o.size * (q.z < 0 ? 0.85 : 1), da = a * (q.z < 0 ? 0.7 : 1);
    butterfly(p, q.x, q.y, s, t * TURN + FLY[i].ph, C, da, Math.sin(q.th * 2) * 0.35);
  }
}

export function drawBack(p, t, o) {
  const C = fit(o.palette, 8), h = o.h, f = fade(t);
  // the column's glow, behind the body
  p.glow(0, -h * 0.45, 20, C[3], 0.16 * f);
  p.glow(0, -2, 12, C[4], 0.18 * f);
  butterflies(p, t, o, C, true);
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8), h = o.h, f = fade(t);
  const pop = 1 + 0.28 * Math.max(0, 1 - t / 0.07) + 0.17 * Math.max(0, 1 - Math.abs(t - 0.1) / 0.07) * (t > 0.07 ? 1 : 0);

  // the column of glows up the body (the model's eight glow quads: 2 to 17 px high)
  // (the client's heights, 2 to 17 px, are stretched over the body so the light reaches the shoulders)
  const G = [1.9, 4.4, 7.6, 10, 12.3, 17.4, 21, 24.5];
  for (let i = 0; i < G.length; i++) p.glow(0, -G[i] * (h / 28), (6 + (i % 3) * 2) * pop, i % 2 ? C[4] : C[5], 0.09 * f);
  p.glow(0, -h * 0.5, 10 * pop, C[6], 0.1 * f * smooth(0, 0.3, t));
  // the lens ring at the chest, swelling as the light comes up
  waveRing(p, 0, -h * 0.4, (5 + 3 * ease.outQuad(smooth(0, 0.5, t))) * pop, C[5], 0.4 * f, 1, 0.04);
  // the star7b glint on the chest
  const gl = envelope(t, 0.12, 1.2, 0.2);
  if (gl > 0.02) twinkle(p, 1, -h * 0.55, 1.5 + 1.8 * gl, C, 0.9 * gl);

  // the burst of green specks off the feet, 0.1 to 0.63 s, rising
  burst(18, o.seed, (R) => {
    const t0 = R.range(0.1, 0.4), life = R.range(0.3, 0.6), q = (t - t0) / life;
    if (q < 0 || q > 1) return;
    const a0 = R.range(0, TAU), r = R.range(2, 9), y = -2 - ease.outQuad(q) * R.range(12, 22);
    tdot(p, Math.cos(a0) * r, y + Math.sin(a0) * r * 0.25, q < 0.4 ? C[6] : C[4], 1 - q * q);
  });

  // white stars turning green, rising off the body: 23 a second in the client, one every 4th frame here
  stream(t, 0.1, 1.0, 16, o.seed + 3, 0.95, (age, life, R) => {
    const q = age / life;
    const x = R.range(-8, 8) + Math.sin(q * 5 + R.range(0, TAU)) * 1.5, y = -R.range(2, 16) - age * 33 * 0.55;
    const s = (1 - q) * 1.6 * (R.chance(0.3) ? 1.4 : 1);
    if (s < 0.3) return;
    twinkle(p, x, y, s, C, (q < 0.12 ? q / 0.12 : 1) * (1 - q) * 0.95);
  });

  butterflies(p, t, o, C, false);
  void hex; void WHITE; void seg;
}
