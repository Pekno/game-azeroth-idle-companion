import { fit, seg, lerp, ease, burst, TAU, WHITE, hex } from "../../core/index.js";
import { tdot, puff } from "./_lib.js";
import { hash } from "./_rogue-control.js";

// Gouge's precast at the hand, read from the classic client's own state model (spells/gouge_precast_state_hand.m2, 1 s, played at
// each of the two hands): a small cloud of blue-violet smoke (clouds8x8, a flipbook of soft puffs, additive, #6400d5 to #007dd5)
// puffed off the hand, 40 a second, 3.3 px shrinking away in 0.7 s, drifting at 7 px/s; and a slow ring glow (shockwave4white, from
// #0086ed through #a900e8 to #6800c9) opening 2.6 -> 4.9 px, one every tenth of a second, each lasting over a second.
// On purpose: a held ring is drawn as a soft halo with a bright thin rim, the puffs are bigger and fewer (a pixel-sized puff is
// invisible), and the off hand's twin is an option (`both`), off by default since the director places one hand.

const D = 0.9;
export const GOUGE = ["#0a0830", "#1a0d68", "#3a14b0", "#6800c9", "#8a2ee6", "#b06cf2", "#d8b4fa", "#ffffff"];

export const meta = {
  name: "Gouge hand",
  desc: "Gouge's precast at the hand: a halo of blue-violet light glows round it, a thin ring opening and fading, small violet puffs of smoke drifting up and thinning.",
  tags: ["classic", "rogue", "gouge", "incapacitate", "precast", "hand", "glow", "smoke", "one-shot"],
  size: [40, 40],
  origin: [14, 30],
  duration: D,
  loop: false,
  fps: 30,
  bg: "dark",
  // palette: violet by default; both: also the off hand, 7 px behind the first; size: scale
  options: { palette: GOUGE, size: 1, both: false, seed: 9 },
};

function hand(p, t, o, hx, hy, k, dim) {
  const C = fit(o.palette, 8), z = o.size;
  const env = Math.min(seg(t, 0, 0.12) ** 0.7, 1 - seg(t, 0.55, D) ** 1.1) * dim;
  if (env <= 0.01) return;
  // the halo, breathing
  p.glow(hx, hy, (6.5 + Math.sin(t * 14 + k) * 0.7) * z, C[4], 0.45 * env);
  p.glow(hx, hy, 3 * z, C[6], 0.55 * env);
  // the rings: one every tenth of a second, 2.6 -> 4.9 px wide in the client, here 3 -> 9
  for (let r = 0; r < 4; r++) {
    const u = (t - r * 0.1 - k * 0.03) / 0.5;
    if (u <= 0 || u >= 1) continue;
    const rad = lerp(2.5, 7.5, ease.outQuad(u)) * z, a = (1 - u) * env, n = Math.ceil(rad * TAU * 1.4);
    for (let i = 0; i < n; i++) {
      const g = (i / n) * TAU;
      tdot(p, hx + Math.cos(g) * rad, hy + Math.sin(g) * rad, u < 0.3 ? C[6] : i % 2 ? C[5] : C[4], a * 0.8);
    }
  }
  // puffs of smoke
  burst(12, o.seed + k * 5, (R) => {
    const b = R.range(0, 0.55), life = R.range(0.35, 0.55), age = t - b;
    if (age < 0 || age >= life) return;
    const q = age / life, x = hx + R.range(-3, 3) * z + (R.range(-1, 1)) * age * 8, y = hy - age * R.range(8, 16) * z;
    puff(p, x, y, lerp(2.6, 0.5, q) * z, C[4], C[6], (1 - q) * 0.75 * env);
    p.light(x, y, C[4], 0.25 * (1 - q) * env);
  });
}

export function drawBack(p, t, o) {
  if (t < D && o.both) hand(p, t, o, 9 * o.size - 12 * o.size, -12.5 * o.size, 1, 0.8);
}

export function draw(p, t, o) {
  if (t >= D) return;
  hand(p, t, o, 9 * o.size, -12 * o.size, 0, 1);
}
