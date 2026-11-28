import { fit, rng, TAU, WHITE, seg } from "../../core/index.js";
import { tdot } from "./_lib.js";
import { tongue } from "./_areas.js";

// The warlock's Dark Pact, read from the classic client's burningspirit_impact_base.m2 and burningspirit_impact_head.m2 (played on
// the caster and on the pet it draws from; the hands add fire_precast_hand / fire_cast_hand, the cast cue). The base is a glow of
// deep red (#ed0b00, yellow_glow) standing round the feet and about a yard and a half up the body, held for the whole two and a half
// seconds; the head is a thin spline of tiny orange-white embers (lavalump2, #ee7000 to white, 414 a second for the first second,
// each living 2.3 s and hardly moving) laid round the head, so a ring of sparks forms there and lingers. Here the base is a red glow
// with a few low flame tongues licking up round the feet, and the embers wind up the body in a helix to the head, where they settle
// in a ring and fade. Origin: the feet.

const sm = (u) => u * u * (3 - 2 * u);
const D = 2.5;

export const meta = {
  name: "Dark Pact (burning spirit)",
  desc: "Dark Pact on one body: a red glow with low flames at the feet, orange embers winding up to a glowing ring at the head, then fading. One-shot, origin at the feet.",
  tags: ["classic", "dark pact", "warlock", "burning spirit", "fire", "shadow", "mana", "buff", "character", "one-shot"],
  size: [64, 80],
  origin: [32, 62],
  duration: D,
  loop: false,
  fps: 30,
  bg: "dark",
  options: { palette: [], h: 28, seed: 8 },
};

/** The client's burning spirit, dark to bright: its #ed0b00 base glow, the embers' #ee7000, then white-hot. */
export const DARK_PACT = ["#160203", "#4a0508", "#8c0903", "#ed0b00", "#f4440a", "#ee7000", "#ffb347", "#fff2d0"];
meta.options.palette = DARK_PACT;

const EMBERS = 70;

function embers(p, t, C, h, back) {
  for (let i = 0; i < EMBERS; i++) {
    const R = rng(88, i), born = R.range(0, 1.07), life = R.range(1.2, 1.5), age = t - born;
    if (age < 0 || age > life) continue;
    const q = age / life;
    // it winds up the body in its first part, then settles in the ring at the head
    const climb = sm(Math.min(1, age / 0.55));
    const g = R.range(0, TAU) + age * (3.2 - 2.4 * climb);
    const rad = (8 - 2 * climb) * R.range(0.8, 1.1), top = -h * 0.82 + R.range(-1.2, 1.2);
    const y0 = -R.range(2, 8), y = y0 + (top - y0) * climb - (q > 0.6 ? (q - 0.6) * 6 : 0) + Math.sin(g) * rad * 0.28;
    const x = Math.cos(g) * rad;
    if (Math.sin(g) < 0 !== back) continue;
    const a = Math.min(1, age * 8) * (1 - sm(Math.max(0, (q - 0.55) / 0.45))) * (back ? 0.6 : 1);
    const c = q < 0.25 ? C[7] : q < 0.55 ? C[6] : q < 0.8 ? C[5] : C[4];
    tdot(p, x, y, c, a);
    if (R.chance(0.5)) tdot(p, x, y + 1, C[4], a * 0.6);
    if (i % 3 === 0) p.light(x, y, C[5], 0.4 * a);
  }
}

export function drawBack(p, t, o) {
  const C = fit(o.palette, 8);
  embers(p, t, C, o.h, true);
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8), h = o.h;
  // the base glow: a red mesh round the feet and up the body, held, fading over the last half second
  const env = sm(Math.min(1, t / 0.25)) * (1 - sm(Math.max(0, (t - 1.7) / 0.8)));
  if (env > 0.01) {
    const rx = 11, ry = 15, cy = -6.5;
    p.shade(-rx, cy - ry, rx, cy + ry * 0.5, (px, py, out) => {
      const dx = px / rx, dy = (py - cy) / ry, d = dx * dx + dy * dy;
      if (d >= 1) return;
      const f = 1 - Math.sqrt(d);
      out.l = f > 0.6 ? C[5] : C[3];
      out.k = f * f * 0.8 * env * (0.9 + 0.1 * Math.sin(t * 17));
    });
    p.glow(0, -h * 0.4, 18, C[3], 0.28 * env);
    // low flame tongues licking up round the feet
    for (let i = 0; i < 3; i++) {
      const R = rng(41, i), x = -6 + i * 6 + R.range(-1, 1), hh = (7 + R.range(0, 6)) * (0.75 + 0.25 * Math.sin(t * 9 + i * 1.7));
      tongue(p, x, 0, hh * env, 3, (i % 2 ? 1 : -1) * 1.2, t * 8 + i, C, 0.6 * env);
    }
  }
  // the burst as the pact is struck: a flash of white-orange at the head and the feet
  const f0 = 1 - seg(t, 0, 0.3);
  if (f0 > 0.01) {
    p.glow(0, -h * 0.5, 20, C[5], 0.5 * f0);
    p.glow(0, -h * 0.8, 8, C[7], 0.6 * f0 * f0);
  }
  embers(p, t, C, h, false);
  // the ring at the head glows while the embers settle
  const ring = seg(t, 0.4, 1.0) * (1 - seg(t, 1.5, 2.4));
  if (ring > 0.01) p.glow(0, -h * 0.82, 10, C[5], 0.35 * ring);
}
