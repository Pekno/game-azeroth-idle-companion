import { fit, stream, smooth, ease, TAU, WHITE } from "../../core/index.js";
import { tdot } from "./_lib.js";
import { floorGlow } from "./_areas.js";
import { CALM } from "./_wild.js";

// A Tranquility pulse landing on one ally, read from the classic client's own impact (spells/tranquility_impact_base.m2, on the base, 1.9 s):
// a fountain of star glints rising off the feet in a patch about 7 px wide: star8b glints (periwinkle #546cb0 to #bbcbe6, 1 s long, 26 px/s up,
// 14 a second), star1 soft glows (lavender #c1b2e4 to white, 1.2 s, 15 px/s, 16 a second), a denser burst of small violet glints (#6e6fd1, 22 to 27 a
// second for the first 0.67 s, 21 px/s, 0.8 s) and violet dots (yellow_glow3a, #7668bd to #d1ccf0, the first 0.5 s of the second sequence).
// On purpose: a soft lavender pool on the floor under the feet while it rises, so each ally in the area is seen to be touched; the glints
// are bigger than the client's 1 to 2 px so the cross reads. The druid plays tranquility.js; this goes on each ally (and the druid) on each pulse.

const D = 1.9;

export const meta = {
  name: "Tranquility (pulse)",
  desc: "A Tranquility pulse on one ally: a patch of lavender and periwinkle star glints rises off the feet in a soft violet pool and fades.",
  tags: ["classic", "nature", "druid", "channel", "tranquility", "stars", "heal", "ground", "character", "one-shot"],
  size: [56, 80],
  origin: [28, 66],
  duration: D,
  loop: false,
  fps: 30,
  bg: "ground",
  actor: 2,
  // palette: the glints' ramp (dark to bright); h: the body's height
  options: { palette: CALM, h: 28, seed: 17 },
};

const SQ = 0.38;

function glint(p, x, y, big, C, a, hot) {
  if (a <= 0.03) return;
  tdot(p, x, y, hot ? WHITE : C[6], a);
  p.glow(x, y, 2 + big, C[4], 0.22 * a);
  if (big >= 1 && a > 0.35) {
    tdot(p, x - 1, y, C[5], a * 0.85);
    tdot(p, x + 1, y, C[5], a * 0.85);
    tdot(p, x, y - 1, C[5], a * 0.85);
    tdot(p, x, y + 1, C[5], a * 0.85);
    if (big >= 2) {
      tdot(p, x, y - 2, C[4], a * 0.7);
      tdot(p, x, y + 2, C[4], a * 0.7);
    }
  }
}

export function drawBack(p, t, o) {
  const C = fit(o.palette, 8), a = smooth(0, 0.15, t) * (1 - smooth(0.9, D, t));
  floorGlow(p, 0, 0, 14, 5, C[3], 0.5 * a);
  floorGlow(p, 0, 0, 8, 3, C[5], 0.3 * a);
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8), h = o.h, seed = o.seed;
  // the patch of glints: born on the floor within 8 px, rising, the first second
  stream(t, 0.05, 0.85, 38, seed, (g) => g.range(0.7, 1.1), (age, life, R, i) => {
    const q = age / life, ang = R.range(0, TAU), rad = Math.sqrt(R.next()) * 8;
    const x = Math.cos(ang) * rad + Math.sin(q * 5 + i) * 1.2, y = Math.sin(ang) * rad * SQ - ease.outQuad(q) * (h * 0.85) * R.range(0.5, 1);
    const al = Math.sin(Math.min(1, q * 1.5) * Math.PI * 0.5) * (1 - smooth(0.5, 1, q));
    glint(p, x, y, i % 4 === 0 ? 2 : i % 2 ? 1 : 0, C, al, i % 7 === 0);
  });
  // a few big slow soft ones, the lavender glows, rising to the head
  stream(t, 0.1, 0.9, 12, seed + 3, 1.0, (age, life, R) => {
    const q = age / life, x = R.range(-6, 6), y = -2 - q * h * 0.75 * R.range(0.7, 1);
    const al = Math.sin(q * Math.PI) * 0.8;
    p.glow(x, y, 4, C[6], 0.28 * al);
    tdot(p, x, y, WHITE, al);
  });
}
