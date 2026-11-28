import { fit, seg, ease, rng, TAU, WHITE } from "../../core/index.js";
import { tdot } from "./_lib.js";
import { floorGlow } from "./_areas.js";

// Counterattack's blow on the target's feet, read from the classic client's spells/slowingstrike_impact_base.m2 (the model the client
// puts on every strike that slows: a 1.6 s stand): three flat sheets of one grey, wispy ring (shockwavewater1, additive, 8 yards across)
// that close on the base, each shrinking to a tenth of its size, the first over 1 s, the second from 0.33 s to 1.33 s, the third from
// 0.13 s to 1.13 s. The held slow under it is slow-ground.js.
// On purpose: the rings start 32 px across (not 96: the screen squeezes the distances between bodies), are drawn flat on the floor,
// wispy, with the far half behind the body and the near half in front, and a pale flash as each closes (the model has none).

const D = 1.6;

/** The strike's tones, dark to bright: the model's grey ring, a little cool. */
export const BINDING = ["#10141c", "#2a323e", "#4a5566", "#76849a", "#a4b2c6", "#cddae8", "#e9f0f8", "#ffffff"];

export const meta = {
  name: "Slowing strike (rings at the feet)",
  desc: "A blow that slows, on the feet: three wispy grey rings lie flat on the floor and close on the body one after the other, a pale flash as each closes. Counterattack.",
  tags: ["classic", "hunter", "counterattack", "slow", "root", "ring", "ground", "impact", "character", "one-shot"],
  size: [64, 40],
  origin: [32, 28],
  duration: D,
  loop: false,
  fps: 30,
  bg: "ground",
  // origin = the feet
  options: { palette: BINDING, seed: 19 },
};

// [start, end] in seconds: each ring closes from 1 to a tenth of its size
const RINGS = [[0, 1.0], [0.333, 1.333], [0.133, 1.133]];

function ring(p, t, o, C, k, back) {
  const [a, b] = RINGS[k], q = seg(t, a, b);
  if (t >= b) return;
  const r = 16 * (1 - 0.9 * ease.inOutQuad(q)), sy = 0.38;
  const n = Math.max(24, Math.ceil(r * TAU * 1.6)), fade = Math.min(1, t / 0.12) * (q > 0.8 ? 1 - (q - 0.8) / 0.2 : 1);
  for (let i = 0; i < n; i++) {
    const g = (i / n) * TAU, far = Math.sin(g) < 0;
    if (far !== back) continue;
    // wisps: the ring thins and thickens as it goes round, and the pattern drifts
    const w = 0.5 + 0.5 * Math.sin(g * 5 + t * 6 + k * 2.1) * Math.sin(g * 3 - t * 3 + k);
    if (w < 0.22) continue;
    const x = Math.cos(g) * r, y = Math.sin(g) * r * sy;
    tdot(p, x, y, w > 0.75 ? C[6] : w > 0.5 ? C[5] : C[4], (back ? 0.6 : 0.85) * fade * (0.5 + w * 0.5));
    if (r > 5 && w > 0.6 && i % 3 === 0) p.light(x, y, C[4], 0.1 * fade);
  }
}

export function drawBack(p, t, o) {
  const C = fit(o.palette, 8);
  for (let k = 0; k < 3; k++) ring(p, t, o, C, k, true);
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8), S = o.seed;
  floorGlow(p, 0, 0, 14, 5, C[3], 0.25 * Math.min(1, t / 0.2) * (1 - seg(t, 1.0, D)));
  for (let k = 0; k < 3; k++) ring(p, t, o, C, k, false);
  // a pale flash as each ring reaches the feet, a few wisps kicked up
  for (let k = 0; k < 3; k++) {
    const b = RINGS[k][1], f = seg(t, b - 0.12, b + 0.16);
    if (f <= 0 || f >= 1) continue;
    const R = rng(S, k);
    p.glow(0, -1, 7, C[6], 0.45 * (1 - f));
    for (let i = 0; i < 4; i++) tdot(p, R.range(-4, 4) + (i - 1.5) * f * 2, -f * R.range(3, 7), f < 0.4 ? WHITE : C[5], (1 - f) * 0.9);
  }
}
