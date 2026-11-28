import { fit, stream, ease, TAU, WHITE, hex, mix } from "../../core/index.js";
import { tdot } from "./_lib.js";

// The fire school's release at the hand, read from the classic client's own model (spells/fire_cast_hand.m2, played on both hands once
// when the cast ends, a second long): for its first 0.2 s three kinds of additive light swell off the hand in 0.3 s each, 15 to 21
// a second: rings (shockwavewater1, yellow #ffea00 through orange #ffa200 to red #ff0000, 2.7 to 8 px) and two soft glows
// (yellow_glow2, yellow to orange, 3.5 to 12 px; yellow_glow3, white to orange, the same), all drifting out at 3 px/s with drag.
// On purpose: the client's burst is over in half a second and under 12 px, so a ring is drawn dotted with a bright edge and the
// glow carries more light; it ends at 0.65 s.

const D = 0.65;

export const meta = {
  name: "Fire release (hand)",
  desc: "A fire spell let go from the hand: three quick rings and soft glows swell off it, yellow to orange to red, over half a second. One-shot.",
  tags: ["classic", "cast", "release", "hand", "fire", "ring", "flash", "priest", "warlock", "mage", "one-shot"],
  size: [48, 44],
  origin: [24, 28],
  duration: D,
  loop: false,
  fps: 30,
  bg: "dark",
  options: { palette: ["#1f0b10", "#4a1118", "#8c1d1c", "#cc3a1a", "#ff7200", "#ffa200", "#ffea00", "#ffffff"], seed: 4 },
};

/** The ring's three colours over its life: yellow, orange, red. */
const ringC = (q) => (q < 0.5 ? mix(hex("#ffea00"), hex("#ffa200"), q * 2) : mix(hex("#ffa200"), hex("#ff2a00"), (q - 0.5) * 2));

export function draw(p, t, o) {
  const C = fit(o.palette, 8), S = o.seed;

  // the white-yellow flash of the release
  if (t < 0.25) {
    const k = 1 - t / 0.25;
    p.glow(0, 0, 8 + 6 * (1 - k), C[6], 0.55 * k);
    p.glow(0, 0, 4, WHITE, 0.5 * k);
  }

  // the rings: 21 a second in the first 0.2 s, 0.3 s each, 2.7 -> 5.4 -> 8 px, yellow to red, drifting out and slowing
  stream(t, 0, 0.2, 21, S, 0.32, (age, life, R, i) => {
    const q = age / life, r = 2.7 + 5.6 * ease.outQuad(q), a = (q < 0.15 ? q / 0.15 : 1 - ease.inQuad((q - 0.15) / 0.85)) * 0.95;
    const dx = R.range(-1, 1) * 1.2 * q, dy = R.range(-1, 1) * 1.0 * q, n = Math.max(10, Math.ceil(r * TAU * 1.3)), c = ringC(q), sp = R.range(0, TAU);
    for (let k = 0; k < n; k++) {
      const g = (k / n) * TAU + sp;
      if (k % 6 === 5) continue;
      tdot(p, dx + Math.cos(g) * r, dy + Math.sin(g) * r * 0.9, k % 3 === 0 && q < 0.5 ? mix(c, WHITE, 0.5) : c, a);
    }
    p.light(dx, dy, c, 0.3 * a);
  });

  // the soft glows, two layers: yellow-to-orange and white-to-orange, 3.5 -> 12 px over 0.3 s
  for (let k = 0; k < 2; k++)
    stream(t, 0, 0.2, 15, S + 1 + k, 0.32, (age, life, R) => {
      const q = age / life, r = 3.5 + 8 * ease.outQuad(q), a = (q < 0.2 ? q / 0.2 : 1 - (q - 0.2) / 0.8) * 0.5;
      p.glow(R.range(-1, 1) * q, R.range(-1, 1) * q * 0.8, r, k ? mix(WHITE, hex("#ffa200"), q) : mix(hex("#ffea00"), hex("#ff7200"), q), 0.28 * a);
    });

  // a few sparks thrown off with it
  stream(t, 0.02, 0.2, 40, S + 5, 0.4, (age, life, R) => {
    const q = age / life, a0 = R.range(0, TAU), sp = R.range(10, 28), d = sp * (1 - Math.exp(-age * 5)) / 5 + 3;
    const x = Math.cos(a0) * d, y = Math.sin(a0) * d * 0.9;
    tdot(p, x, y, q < 0.3 ? WHITE : C[5], 1 - q);
    tdot(p, x - Math.cos(a0), y - Math.sin(a0) * 0.9, C[4], 0.7 * (1 - q));
    p.light(x, y, C[5], 0.25 * (1 - q));
  });
}
