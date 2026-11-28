import { fit, hex, mix, stream, seg, smooth, ease, TAU, WHITE } from "../../core/index.js";
import { tdot, floorRing } from "./_lib.js";

// The warrior's Shield Wall, read from the classic client's own model (spells/defensivestance_impact_chest.m2, one-shot on the base for
// 2.7 s; the buff itself has no model while it lasts): four silver shield crests (shield_crest_a_01silver, additive, tinted grey #8b8b8b,
// each with a dark blue glow behind it) stand in a square 9 px out from the caster at chest height and turn once round him in 2.73 s;
// they swell from nothing to 1.5 x in 0.37 s, hold to 2.3 s and shrink back by 2.73 s. From the middle a shock ring (shockwave10,
// additive) goes out five times a second for 1.6 s, each 0.7 s long, 0.2 px growing to 18 px wide (25 here), red then violet (#8600ed) then
// teal (#00c393), clear to the end.
// On purpose: the shields are drawn as 7 x 9 px kites, brighter than the client's grey so they read; the shock rings lie flat round the
// waist (squashed like every floor ring of the game) and the far halves go behind the body; the whole fades out at 2.4 to 2.7 s
// where the client's model just ends.

const D = 2.75, TURN = 2.734, N = 4;

export const meta = {
  name: "Shield Wall",
  desc: "A shield wall raised: four silver shields stand round the caster and turn once, shock rings red, violet and teal running out of his waist.",
  tags: ["classic", "warrior", "shield wall", "defensive", "shields", "ring", "buff", "character", "one-shot"],
  size: [56, 56],
  origin: [28, 44],
  duration: D,
  loop: false,
  fps: 30,
  bg: "ground",
  actor: 2,
  // h: the body's height (px); palette: the shields' silver, dark to bright
  options: { palette: ["#10121a", "#2a2f40", "#505a74", "#8b93ad", "#b8c0d6", "#dce2f0", "#f4f6fc", "#ffffff"], h: 28, seed: 7 },
};

/** The shields' scale (1 = the client's held 1.5 x): swell in, hold, shrink away. */
const scaleAt = (t) => ease.outBack(seg(t, 0.0, 0.37), 1.1) * (1 - 0.33 * smooth(2.3, 2.73, t));

/** A kite shield seen face-on, squeezed to `w` of its width, centred at (x, y): silver, a lit rim, a crest of two wings. */
function plate(p, x, y, s, w, C, a, front) {
  if (s <= 0.05 || a <= 0.02) return;
  const hw = 3.6 * s * Math.max(0.18, w), pts = [[-hw, -4.6 * s], [hw, -4.6 * s], [hw * 1.08, 0.6 * s], [0, 5 * s], [-hw * 1.08, 0.6 * s]].map(([px, py]) => [x + px, y + py]);
  p.poly(pts, C[2], a);
  const k = 0.72, inner = pts.map(([px, py]) => [x + (px - x) * k, y + (py - y) * k * 0.96 + 0.3]);
  p.poly(inner, front ? C[4] : C[3], a);
  // the crest: a stem and two wings
  if (w > 0.3) {
    p.line(x, y - 2.8 * s, x, y + 3.2 * s, C[6], a);
    p.line(x, y - 0.5 * s, x - 2.2 * s * w, y - 2.4 * s, C[5], a * 0.9);
    p.line(x, y - 0.5 * s, x + 2.2 * s * w, y - 2.4 * s, C[5], a * 0.9);
  }
  p.line(x - hw, y - 4.6 * s, x + hw, y - 4.6 * s, WHITE, a * 0.9);
  p.glow(x, y, 6.5 * s, hex("#3050c0"), 0.22 * a);
  if (front) p.glow(x, y, 4 * s, C[5], 0.14 * a);
}

/** The shields at time t: those on the near half (front = true) or the far half (behind the body). */
function shields(p, t, o, front) {
  const C = fit(o.palette, 8), s = scaleAt(t), cy = -o.h * 0.44, R = 10;
  const a = smooth(0, 0.15, t) * (1 - smooth(2.35, 2.72, t));
  for (let i = 0; i < N; i++) {
    const th = (t / TURN) * TAU + (i / N) * TAU + 0.4, depth = Math.sin(th);
    if (depth > 0 !== front) continue;
    plate(p, Math.cos(th) * R * (0.4 + 0.6 * smooth(0, 0.4, t)), cy + depth * R * 0.22, s, Math.abs(depth) * 0.82 + 0.18, C, a * (front ? 1 : 0.6), front);
  }
}

/** One shock ring at its age q (0 to 1): red to violet to teal, growing 0.2 to 18 px wide, clear at the end. */
function ring(p, q, cy, back) {
  const r = 0.1 + 12.5 * ease.outQuad(q), a = q < 0.5 ? 1 : 1 - (q - 0.5) / 0.5;
  const c = q < 0.5 ? mix(hex("#ff2010"), hex("#8600ed"), q / 0.5) : mix(hex("#8600ed"), hex("#00c393"), (q - 0.5) / 0.5);
  floorRing(p, 0, cy, r, 0.36, c, a * (back ? 0.7 : 1), back);
  if (r > 3) floorRing(p, 0, cy, r - 1.2, 0.36, mix(c, WHITE, 0.35), a * 0.55 * (back ? 0.7 : 1), back);
  if (!back) p.glowRing(0, cy, r, 3, c, 0.12 * a);
}

export function drawBack(p, t, o) {
  const cy = -o.h * 0.44;
  stream(t, 0, 1.6, 5, o.seed, 0.7, (age, life) => ring(p, age / life, cy, true));
  shields(p, t, o, false);
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8), cy = -o.h * 0.44;
  stream(t, 0, 1.6, 5, o.seed, 0.7, (age, life) => ring(p, age / life, cy, false));
  shields(p, t, o, true);
  // a little blue-silver light on the floor under him while the wall stands
  const g = smooth(0, 0.35, t) * (1 - smooth(2.2, 2.7, t));
  p.glow(0, -1, 14, hex("#5060d0"), 0.16 * g);
  p.glow(0, cy, 11, C[5], 0.08 * g);
}
