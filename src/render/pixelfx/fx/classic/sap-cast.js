import { fit, seg, ease, TAU } from "../../core/index.js";
import { BLADE, crescent } from "./_rogue-control.js";

// Cheap Shot (and Sap) leaving the rogue, read from the classic client's own cast (spells/sap_cast_base.m2, 0.63 s, played at the
// caster's base, a mesh only): two crescents of white light (gradientcrescent, additive) spun round the body at head and shoulder
// height, a yard from the middle, one turning once in 0.63 s (364 degrees) and the other nearly twice (671 degrees): a fast, tight
// double whirl of two blades, over before the eye has counted them.
// On purpose: drawn thicker than the client's thin meshes so they read at 1x, and the slower crescent leads by a half turn so
// the two never overlap at the start.

const D = 0.7, TURN = 0.634;

export const meta = {
  name: "Sap cast",
  desc: "Cheap Shot / Sap leaving the rogue: two white crescents whirl fast round the shoulders, one once and one nearly twice in a third of a second. At the caster's feet.",
  tags: ["classic", "rogue", "cheap shot", "sap", "stun", "incapacitate", "cast", "crescent", "whirl", "one-shot"],
  size: [72, 56],
  origin: [36, 40],
  duration: D,
  loop: false,
  fps: 30,
  bg: "dark",
  // palette: the crescents' steel (white by default); size: scale of the whirl
  options: { palette: BLADE, size: 1, seed: 6 },
};

const SQ = 0.5;

function whirl(p, t, o, half) {
  const C = fit(o.palette, 8), z = o.size;
  const env = Math.min(seg(t, 0, 0.07) ** 0.7, 1 - seg(t, 0.46, D) ** 1.2);
  if (env <= 0.01) return;
  const R = (7 + 4 * ease.outQuad(seg(t, 0, 0.2))) * z;
  // the slower crescent a little higher, the faster lower: both round the shoulders
  crescent(p, 0, -19 * z, R, SQ, (t / TURN) * TAU + 2.4, 2.3, 6.5 * z, C, env, half);
  crescent(p, 0, -15 * z, R * 1.05, SQ, (t / TURN) * TAU * 1.84 - 0.4, 2.5, 6.5 * z, C, env, half);
  if (half !== "back") p.glow(0, -16 * z, 17 * z, C[3], 0.2 * env);
}

export function drawBack(p, t, o) {
  if (t < D) whirl(p, t, o, "back");
}

export function draw(p, t, o) {
  if (t < D) whirl(p, t, o, "front");
}
