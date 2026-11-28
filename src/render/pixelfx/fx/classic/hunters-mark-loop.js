import { fit, ease } from "../../core/index.js";
import { tdot } from "./_lib.js";
import { steady } from "./_auras.js";
import { MARK_RED } from "./hunters-mark.js";

// Hunter's Mark held on a head, read from the classic client's spells/huntersmark_impact_head.m2 (a 1.5 s stand, hold and decay, the
// same motion in each): a flat red arrow (white1, #e50000, additive) 0.6 yard across and 0.67 yard tall, its point down, hangs about a
// yard above the head attach and dips 0.68 yard towards the head twice in 1.5 s: down in 0.25 s, held 0.125 s at the bottom, back up
// in 0.25 s, still until 0.75 s, then the same again.
// On purpose: the arrow is drawn 7 by 8 px with a dark rim and a lit edge, with a red light that swells as it dips and a spark knocked
// off it at the bottom of each dip.

const D = 1.5;

export const meta = {
  name: "Hunter's Mark (arrow, lasting)",
  desc: "A mark held on a head: a red arrow hangs above it, point down, and dips towards it twice a second and a half, its light swelling at the bottom. Loops. Hunter's Mark.",
  tags: ["classic", "hunter", "hunter's mark", "mark", "arrow", "debuff", "character", "loop"],
  size: [56, 84],
  origin: [28, 68],
  duration: D,
  loop: true,
  fps: 30,
  bg: "dark",
  actor: 2,
  // h: the body's height (feet at the origin)
  options: { palette: MARK_RED, h: 28, seed: 12 },
};

/** How far down the arrow is, 0 to 1: the client's bob, twice in 1.5 s (down 0 to 0.25, held to 0.375, up to 0.625, still to 0.75). */
function dip(t) {
  const u = (t % 0.75);
  if (u < 0.25) return ease.inOutQuad(u / 0.25);
  if (u < 0.375) return 1;
  if (u < 0.625) return 1 - ease.inOutQuad((u - 0.375) / 0.25);
  return 0;
}

// the arrow's rows from its top: a stem three wide and four tall, then the head, 7 wide, 5, 3, 1
const ROWS = [3, 3, 3, 3, 7, 5, 3, 1];

export function draw(p, t, o) {
  const C = fit(o.palette, 8), d = dip(t), top = Math.round(-o.h * 0.84 - 19 + d * 8);
  // the light under the arrow swells as it dips
  p.glow(0, top + 4, 10 + d * 3, C[3], 0.25 + 0.2 * d);
  // dark rim, body, lit left edge and centre
  for (let r = 0; r < ROWS.length; r++) {
    const w = ROWS[r], x0 = -Math.floor(w / 2), y = top + r;
    tdot(p, x0 - 1, y, C[1], 0.9);
    tdot(p, x0 + w, y, C[1], 0.9);
    for (let c = 0; c < w; c++) tdot(p, x0 + c, y, c === 0 ? C[5] : c === Math.floor(w / 2) ? C[5] : C[4], 1);
  }
  tdot(p, 0, top + 8, C[1], 0.9);
  tdot(p, 0, top + 1, C[6], 0.9);
  p.light(0, top + 5, C[4], 0.3 + 0.25 * d);
  // a spark knocked off the point at the bottom of each dip, falling away
  const u = t % 0.75;
  if (u > 0.22 && u < 0.55) {
    const q = (u - 0.22) / 0.33;
    for (const s of [-1, 1]) tdot(p, s * (1 + q * 5), top + 8 + q * 3 - Math.sin(q * Math.PI) * 2, q < 0.35 ? C[7] : C[5], (1 - q) * 0.9);
  }
  // a faint red mote drifting off it between the dips
  steady(t, D, 2, o.seed, 0.7, (age, life, R) => {
    const q = age / life;
    tdot(p, R.range(-3, 3), top + 2 - q * R.range(5, 9), q < 0.3 ? C[6] : C[4], Math.sin(q * Math.PI) * 0.7);
  });
}
