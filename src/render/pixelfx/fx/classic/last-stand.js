import { fit, hex, mix, seg, smooth, ease, TAU, WHITE } from "../../core/index.js";
import { tdot } from "./_lib.js";

// The warrior's Last Stand, read from the classic client's own tables (the spell the client plays is 12976, the aura Last Stand
// applies, and the reference's list of the class lacks it for that reason): on the caster, after the BattleRoar pose, one burst of
// bloodlust_cast_hand.m2 on five attach points at once (the breath, the head, both hands, the chest): per point three shock rings
// (shockwave4white, additive, 15 a second for 0.2 s, 0.4 s each, 1.7 px growing to 7.9 px wide, yellow #ffd800 then red #fa0500 then
// red, clear at the end); then, while the aura lasts, the body is tinted #f88c02 (the client's procedural tint, read as BGR: orange).
// Here: the burst, with the tint as a flush of orange light that rises over the body and fades as the burst clears (last-stand-loop
// holds it for the aura's length).
// On purpose: the rings are drawn 1.4 x the client's size (they are 8 px at most, a speck on a 28 px body: 11 here), with a flash at each
// point; the point's places (head, breath, chest, hands) are the game's, the hand at (9, -12).

const D = 1.3;

export const FLAME = ["#1a0604", "#4a0e06", "#921804", "#d83a06", "#f88c02", "#ffb830", "#ffe27a", "#fffbe6"];

export const meta = {
  name: "Last Stand",
  desc: "A last stand taken: yellow-then-red shock rings burst at the head, mouth, chest and hands together, an orange flush rising over the body.",
  tags: ["classic", "warrior", "last stand", "bloodlust", "rings", "buff", "character", "one-shot"],
  size: [56, 56],
  origin: [28, 44],
  duration: D,
  loop: false,
  fps: 30,
  bg: "ground",
  actor: 2,
  // h: the body's height (px); palette: the flush's ramp, dark to bright
  options: { palette: FLAME, h: 28, seed: 11 },
};

/** The five points the client puts the burst on: the breath, the head, the chest and the two hands, from the feet. */
const points = (h) => [[3, -h * 0.78], [0, -h * 0.88], [1, -h * 0.5], [9, -h * 0.43], [-8, -h * 0.4]];

export function draw(p, t, o) {
  const C = fit(o.palette, 8), h = o.h;
  points(h).forEach(([x, y], i) => {
    // three rings a point, a 15 a second for 0.2 s: yellow to red, growing, clear at the end of 0.4 s
    for (let k = 0; k < 3; k++) {
      const q = (t - (k * 0.067 + i * 0.01)) / 0.4;
      if (q <= 0 || q >= 1) continue;
      const r = 1.2 + 4.6 * ease.outQuad(q), a = q < 0.5 ? 1 : 1 - (q - 0.5) / 0.5 * 0.87, c = q < 0.35 ? mix(hex("#ffd800"), hex("#fa0500"), q / 0.35) : mix(hex("#fa0500"), hex("#d02010"), (q - 0.35) / 0.65);
      const n = Math.max(10, Math.ceil(r * TAU * 1.2));
      for (let j = 0; j < n; j++) tdot(p, x + Math.cos((j / n) * TAU) * r, y + Math.sin((j / n) * TAU) * r * 0.92, c, a * (1 - q * 0.5));
      p.light(x, y, hex("#ff8010"), 0.14 * (1 - q));
    }
    if (t < 0.2) p.glow(x, y, 6, C[6], 0.5 * (1 - t / 0.2));
  });
  // the flush on the body: a warm orange rising over it while the rings run, then fading
  const f = smooth(0, 0.25, t) * (1 - smooth(0.7, 1.28, t));
  p.glow(0, -h * 0.5, 16, C[4], 0.4 * f);
  p.glow(0, -h * 0.85, 8, C[5], 0.2 * f);
  p.glow(0, -2, 12, C[3], 0.18 * f);
}
