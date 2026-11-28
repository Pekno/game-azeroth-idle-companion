import { fit, cycle, stream, ease, TAU, WHITE, mix, hex } from "../../core/index.js";
import { tdot } from "./_lib.js";

// The magic release at the hand that Divine Favor plays when the cast ends, read from the classic client's own model
// (spells/magic_cast_hand.m2, both hands, a second long, played once): for 0.8 s, glints of cyan_glow3 (8 a second, violet #a754f4 turning cyan
// #3ee3e5 then yellow #fae602, 1 px), twinkling stars of star5a (12 a second, 1 to 1.8 px, green #00dd3e turning pale cyan #b7fafb then yellow
// #f6d314, twinkling 70 % of the time), all drifting off a bone that turns once round the hand every 0.57 s; and, for the first 0.3 s only,
// rune circles (teleporttarget, 13 a second, 0.62 s, 1.8 to 5.4 px: yellow #ffea00 turning violet #ad59ee then green #1eec88) swelling at the hand.
// On purpose: the circles are drawn as dotted rings with a few rune ticks and the stars as small crosses so they read at a hand's size.

const D = 1.0;

/** The glints' and stars' three colours over a life, one ramp: violet, cyan, yellow (the glints), green, pale cyan, yellow (the stars). */
const GLINT = ["#a754f4", "#3ee3e5", "#fae602"];
const STAR = ["#00dd3e", "#b7fafb", "#f6d314"];
const RUNE = ["#ffea00", "#ad59ee", "#1eec88"];

export const meta = {
  name: "Magic release (hand)",
  desc: "A magic spell released from the hand: rune circles swell and fade, violet-cyan-yellow glints and green-cyan-gold stars scatter off it. One-shot.",
  tags: ["classic", "cast", "release", "hand", "magic", "paladin", "runes", "one-shot"],
  size: [48, 44],
  origin: [24, 28],
  duration: D,
  loop: false,
  fps: 30,
  bg: "dark",
  options: { palette: ["#12062a", "#2a0c58", "#4a1490", "#7424c8", "#8c3ce7", "#aa54ed", "#d8b4fa", "#ffffff"], seed: 3 },
};

/** Three-stop colour over q (0..1). */
function ramp3(stops, q) {
  const a = hex(stops[0]), b = hex(stops[1]), c = hex(stops[2]);
  return q < 0.5 ? mix(a, b, q * 2) : mix(b, c, (q - 0.5) * 2);
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8), S = o.seed;
  const fade = 1 - ease.inQuad(Math.max(0, (t - 0.8) / 0.2));

  // the light at the hand: a violet pool with a white flash as it is released
  p.glow(0, 0, 11, C[4], 0.22 * fade * (1 - Math.min(1, t / 0.9) * 0.5));
  if (t < 0.25) p.glow(0, 0, 6, WHITE, 0.45 * (1 - t / 0.25));

  // the rune circles, the first 0.3 s: 13 a second, 0.62 s each, 1.8 to 5.4 px across
  stream(t, 0, 0.3, 13, S, 0.62, (age, life, R, i) => {
    const q = age / life, r = 1.5 + 5.5 * ease.outQuad(q), a = (q < 0.2 ? q / 0.2 : 1 - (q - 0.2) / 0.8) * 0.9;
    const c = ramp3(RUNE, q), n = Math.max(10, Math.ceil(r * TAU * 1.5)), spin = R.range(0, TAU) + age * 2;
    for (let k = 0; k < n; k++) {
      const g = (k / n) * TAU + spin;
      if ((k % 5) === 4) continue; // gaps between the runes
      tdot(p, Math.cos(g) * r, Math.sin(g) * r * 0.85, c, a);
    }
    // a rune tick inside
    tdot(p, Math.cos(spin) * r * 0.45, Math.sin(spin) * r * 0.4, WHITE, a * 0.8);
    p.light(0, 0, c, 0.3 * a);
  });

  // glints: 8 a second for 0.8 s, drifting off the turning bone
  stream(t, 0, 0.8, 9, S + 1, 0.8, (age, life, R) => {
    const q = age / life, a0 = R.range(0, TAU) + (t / 0.567) * TAU * 0.4, d = R.range(1.5, 4) + age * R.range(4, 9);
    const x = Math.cos(a0) * d, y = Math.sin(a0) * d * 0.85 - age * 3;
    const a = q < 0.4 ? 0.25 + 1.9 * q : 1 - (q - 0.4) / 0.6;
    p.dot(x, y, ramp3(GLINT, q), Math.min(1, a) * fade);
    p.light(x, y, ramp3(GLINT, q), 0.3 * Math.min(1, a));
  });

  // stars: 12 a second, 1 to 1.8 px, twinkling, green to pale cyan to yellow
  stream(t, 0, 0.8, 13, S + 2, 0.8, (age, life, R) => {
    const q = age / life, a0 = R.range(0, TAU) + (t / 0.567) * TAU * 0.4, d = R.range(2, 5) + age * R.range(5, 12);
    const x = Math.cos(a0) * d, y = Math.sin(a0) * d * 0.85 - age * 4;
    const a = (q < 0.4 ? 0.55 + 1.1 * q : 1 - (q - 0.4) / 0.6) * fade;
    if (Math.floor(age * 18 + R.range(0, 5)) % 10 < 3) return; // the twinkle: dark 30 % of the time
    const c = ramp3(STAR, q);
    p.dot(x, y, c, Math.min(1, a));
    if (q > 0.15 && q < 0.8) {
      tdot(p, x - 1, y, c, Math.min(1, a) * 0.7);
      tdot(p, x + 1, y, c, Math.min(1, a) * 0.7);
      tdot(p, x, y - 1, c, Math.min(1, a) * 0.7);
      tdot(p, x, y + 1, c, Math.min(1, a) * 0.7);
    }
    p.light(x, y, c, 0.4 * Math.min(1, a));
  });
}
