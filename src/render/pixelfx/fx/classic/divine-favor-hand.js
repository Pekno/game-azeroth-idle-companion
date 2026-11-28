import { fit, cycle, ease, TAU, WHITE, mix, hex } from "../../core/index.js";
import { tdot } from "./_lib.js";

// The magic precast at the hand that Divine Favor plays (the paladin's, the priest's and the mage's arcane lines share it), read from the
// classic client's own model (spells/magic_precast_hand.m2, held on both hands for the whole cast, a second long, looping): shockwave
// rings (shockwave4white, additive) pulsing out of the hand, ten a second, each swelling from 1.7 to 6.7 px over 0.4 s (here to 16 px across, see below), violet
// (#8c3ce7, then #aa54ed) fading to white at the rim, running for two thirds of the second and pausing for the last; and a dust of
// small glints (cyan_glow3, 11 a second, 0.8 s, 2 px/s), white and then violet (#a22ae7), riding a bone that turns once round the hand every 0.57 s.
// On purpose: the glints are 1 px dots that wink; the rings are drawn as 1 px dotted rims with a soft glow, a little tilted, so that
// they read as shockwaves at a hand's size.

const D = 1.0;

/** The client's violet, dark to bright: the ring's #8c3ce7 and #aa54ed, the glints' #a22ae7. */
export const FAVOR_VIOLET = ["#12062a", "#2a0c58", "#4a1490", "#7424c8", "#8c3ce7", "#aa54ed", "#d8b4fa", "#ffffff"];

export const meta = {
  name: "Magic cast (hand)",
  desc: "A magic spell gathering at the hand: violet shockwave rings pulse out of it, white at the rim, with a dust of white and violet glints turning round. Loops.",
  tags: ["classic", "cast", "precast", "hand", "charge", "magic", "arcane", "paladin", "loop"],
  size: [48, 44],
  origin: [24, 28],
  duration: D,
  loop: true,
  fps: 30,
  bg: "dark",
  options: { palette: FAVOR_VIOLET, seed: 3 },
};

export function draw(p, t, o) {
  const C = fit(o.palette, 8), S = o.seed, ph = t / D;
  const on = ph < 0.667 ? 1 : ph < 0.8 ? 1 - (ph - 0.667) / 0.133 : ph > 0.93 ? (ph - 0.93) / 0.07 : 0; // the rings' on-off keys, softened
  const pulse = 0.5 + 0.5 * Math.sin(ph * TAU * 2);

  // the pool of light round the hand
  p.glow(0, 0, 10, C[4], 0.16 + 0.07 * pulse);
  p.glow(0, 0, 4, C[6], 0.1 + 0.08 * pulse);

  // the rings: ten a second, 0.4 s each, 1.7 to 6.7 px across (radius half of it, drawn a little larger to read), violet to white at the rim
  cycle(t, D, 10, S, 0.4, (age, life, R, i) => {
    const q = age / life, r = 1 + 7 * ease.outQuad(q), a = (q < 0.1 ? q / 0.1 : (1 - q) ** 0.8) * on;
    if (a <= 0.02) return;
    const n = Math.max(10, Math.ceil(r * TAU * 1.5)), tilt = 0.8 + 0.15 * Math.sin(i), c = q < 0.4 ? C[5] : q < 0.75 ? mix(C[5], WHITE, 0.5) : WHITE;
    for (let k = 0; k < n; k++) {
      const g = (k / n) * TAU + i;
      tdot(p, Math.cos(g) * r, Math.sin(g) * r * tilt, c, a * 0.9);
    }
    p.glow(0, 0, r + 1, C[4], 0.08 * a);
  });

  // the glints, riding a bone that turns once round the hand every 0.57 s: white, then violet
  cycle(t, D, 14, S + 1, (g) => g.range(0.65, 0.85), (age, life, R) => {
    const q = age / life, a0 = R.range(0, TAU) + (t / 0.567) * TAU * 0.5, d = R.range(3, 8) + age * 3;
    const x = Math.cos(a0) * d, y = Math.sin(a0) * d * 0.8;
    const a = (q < 0.4 ? 0.25 + 1.9 * q : 1 - (q - 0.4) / 0.6) * (Math.floor(age * 16 + R.range(0, 3)) % 3 === 0 ? 0.4 : 1);
    p.dot(x, y, q < 0.5 ? WHITE : mix(C[6], hex("#a22ae7"), q), Math.min(1, a));
    p.light(x, y, C[5], 0.3 * Math.min(1, a));
  });
}
