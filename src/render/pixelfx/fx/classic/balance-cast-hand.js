import { fit, burst, TAU, WHITE, hex, mix } from "../../core/index.js";
import { tdot, twinkle } from "./_lib.js";
import { ramp3 } from "./_balance.js";

// The release of the magic lines from the hand (Moonfire, Starfire), read from the classic client's own model (spells/magic_cast_hand.m2,
// played once on both hands when the cast ends): for 0.8 s a spray of tiny soft glows (cyan_glow3, violet turning cyan then yellow, under
// a pixel) and twinkling five-point stars (star5a, green turning white-cyan then yellow, 1 to 2 px, 12 a second, drifting 3 px/s) round
// the hand, and for 0.3 s soft pulses (teleporttarget, yellow turning violet then green, 2 to 5 px, 13 a second). Changes on purpose:
// everything about twice the client's size, the glows grouped into a flash at the first frames, so it reads.

const D = 1.3;

export const meta = {
  name: "Magic release (hand)",
  desc: "A magic spell released from the hand: a quick violet-yellow flash with soft pulses, then twinkling stars drifting off, in under a second. One-shot, both hands.",
  tags: ["classic", "cast", "release", "hand", "magic", "moonfire", "starfire", "druid", "one-shot"],
  size: [48, 44],
  origin: [24, 28],
  duration: D,
  loop: false,
  fps: 30,
  bg: "dark",
  options: { palette: ["#140a26", "#2b1252", "#481c88", "#7a3ac8", "#b070f0", "#dca8ff", "#f6e0ff", "#ffffff"], size: 1, seed: 7 },
};

const GLOW = ["#a754f4", "#3ee3e5", "#fae602"], STAR = ["#00dd3e", "#b7fafb", "#f6d314"], PULSE = ["#ffea00", "#ad59ee", "#1eec88"];

export function draw(p, t, o) {
  const C = fit(o.palette, 8), S = o.seed, z = o.size;
  // the flash: the pulses (yellow, then violet, then green) swelling at the hand in the first 0.3 s
  burst(5, S, (R, i) => {
    const t0 = i * 0.06, life = 0.62;
    if (t < t0 || t > t0 + life) return;
    const q = (t - t0) / life, r = (1.8 + 3.6 * q) * z * 1.6;
    p.disc(R.range(-1, 1), R.range(-1, 1), r, ramp3(PULSE, q), 0.6 * (1 - q));
    p.glow(0, 0, r + 3, ramp3(PULSE, q), 0.35 * (1 - q));
  });
  p.glow(0, 0, 9 * z, C[5], 0.5 * Math.exp(-t * 7));
  p.circle(0, 0, 1.4, WHITE, Math.max(0, 1 - t / 0.12));
  // the glows: tiny, thrown out and slowing, violet to cyan to yellow
  burst(18, S + 1, (R) => {
    const t0 = R.range(0, 0.4), life = 0.8;
    if (t < t0 || t > t0 + life) return;
    const u = t - t0, q = u / life, a = R.range(0, TAU), d = R.range(2, 9) * z * (1 - Math.exp(-u * 4));
    tdot(p, Math.cos(a) * d, Math.sin(a) * d * 0.85, ramp3(GLOW, q), (1 - q) * 0.9);
  });
  // the stars: twinkling five-point stars drifting up
  burst(9, S + 2, (R) => {
    const t0 = R.range(0, 0.45), life = 0.8;
    if (t < t0 || t > t0 + life) return;
    const u = t - t0, q = u / life, a = R.range(0, TAU), d = R.range(2, 8) * z, al = Math.sin(Math.min(1, q * 1.2) * Math.PI) * (Math.sin(u * 40) > -0.3 ? 1 : 0.4);
    const x = Math.cos(a) * d, y = Math.sin(a) * d * 0.8 - u * 6;
    tdot(p, x, y, ramp3(STAR, q), al);
    if (q < 0.7) twinkle(p, x, y, 1.2, C, al * 0.8);
    p.light(x, y, ramp3(STAR, q), 0.3 * al);
  });
}
