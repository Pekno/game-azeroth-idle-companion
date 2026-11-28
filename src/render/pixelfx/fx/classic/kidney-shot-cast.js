import { fit, seg, lerp, clamp, ease, TAU, WHITE, hex } from "../../core/index.js";
import { tdot } from "./_lib.js";
import { BLADE, crescent, hash, streakRing } from "./_rogue-control.js";

// Kidney Shot leaving the rogue, read from the classic client's own cast (spells/kidneyshot_base_cast.m2, 1.23 s, played at the
// caster's feet) and its hand (spells/bloodlust_cast_hand.m2, 1 s): three crescents of white light (the gradientcrescent texture,
// additive) wheel round the body once in 1.23 s (bones 0 and 4 turn 360 degrees), staggered a third of a turn apart and a little
// off the level, each a yard and a half from the middle; three tiny crimson star flashes (starflash_grey, #bf1414 / #d80000 /
// #dd1494) ride a bone out on the same turn; and at each hand a ring of yellow-orange glow (shockwave4white, #ffd800 to #fa0500)
// pops open three times in the first 0.2 s, 1.7 to 7.9 px.
// On purpose: the crescents are drawn thick enough to read at 1x (the client's meshes are thin), the red flashes are 2 px stars with
// a short trail so they show, and the hand rings are drawn at the hand (9, -12) once, not at each of the two hands.

const D = 1.3, TURN = 1.233;

export const meta = {
  name: "Kidney Shot cast",
  desc: "Kidney Shot leaving the rogue: three white crescents wheel once round the body, crimson star flashes riding the turn, an orange ring popping at the hand. At the feet.",
  tags: ["classic", "rogue", "kidney shot", "stun", "cast", "crescent", "whirl", "ground", "one-shot"],
  size: [80, 56],
  origin: [40, 38],
  duration: D,
  loop: false,
  fps: 30,
  bg: "dark",
  // palette: the crescents' steel (white by default); red: the flashes' crimson; size: scale of the whirl; hand: draw the hand's rings
  options: { palette: BLADE, red: ["#4a0610", "#8c0a1a", "#bf1414", "#e8143c", "#ef2a6a", "#ff7aa0", "#ffc4d4", "#ffffff"], size: 1, hand: true, seed: 5 },
};

// where the three crescents ride: centre at the waist, a flat ellipse, one on each third of the turn, at slightly different levels
const LEVEL = [-9, -13, -17];
const SQ = 0.5;

function whirl(p, t, o, half) {
  const C = fit(o.palette, 8), RED = fit(o.red, 8), z = o.size;
  // the whole whirl rises from nothing, swells to its yard and a half, and thins out over the last third
  const env = Math.min(seg(t, 0, 0.12) ** 0.7, 1 - seg(t, 0.78, D) ** 1.1);
  if (env <= 0.01) return;
  const R = (9 + 7 * ease.outQuad(seg(t, 0, 0.3))) * z;
  for (let k = 0; k < 3; k++) {
    const g = (t / TURN) * TAU * 1.0 + (k * TAU) / 3 - 0.5;
    crescent(p, 0, LEVEL[k] * z, R, SQ, g, 2.0, 5.2 * z, C, env, half);
  }
  // the crimson flashes: one on each crescent's tip, a short streak of red behind it
  for (let k = 0; k < 3; k++) {
    const g = (t / TURN) * TAU + (k * TAU) / 3 - 0.5, y0 = LEVEL[k] * z;
    for (let s = 0; s < 6; s++) {
      const ga = g - s * 0.09, far = Math.sin(ga) < 0;
      if ((half === "back") !== far && half) continue;
      const x = Math.cos(ga) * (R + 1.5), y = y0 + Math.sin(ga) * (R + 1.5) * SQ;
      tdot(p, x, y, s === 0 ? RED[6] : s < 3 ? RED[5] : RED[3], env * (1 - s / 6));
      if (s === 0) {
        p.dot(x + 1, y, RED[4], env); p.dot(x - 1, y, RED[4], env); p.dot(x, y + 1, RED[4], env); p.dot(x, y - 1, RED[4], env);
        p.light(x, y, RED[4], 0.5 * env);
      }
    }
  }
  if (half !== "back") p.glow(0, -3, 20 * z, C[3], 0.18 * env);
}

export function drawBack(p, t, o) {
  if (t < D) whirl(p, t, o, "back");
}

export function draw(p, t, o) {
  if (t >= D) return;
  whirl(p, t, o, "front");
  if (!o.hand) return;
  // the hand: three rings of yellow glow turning orange then red, one every 66 ms across 0.2 s, each opening 2 -> 8 px and fading in 0.4 s
  const Y = [hex("#ffd800"), hex("#fa0500"), hex("#ff0000")];
  const hx = 9 * o.size, hy = -12 * o.size;
  for (let k = 0; k < 3; k++) {
    const u = (t - k * 0.07) / 0.4;
    if (u <= 0 || u >= 1) continue;
    const r = lerp(2, 8, ease.outQuad(u)), a = (1 - u) * (1 - u * 0.3);
    const col = u < 0.35 ? Y[0] : Y[1];
    streakRing(p, hx, hy, r, 2.4 + r * 0.25, 14, a, u < 0.35 ? WHITE : col, k + 3);
    p.glow(hx, hy, r * 1.2, Y[1], 0.22 * a);
  }
  const hf = clamp(1 - t / 0.22, 0, 1);
  if (hf > 0) p.glow(hx, hy, 4, Y[0], 0.55 * hf);
}
