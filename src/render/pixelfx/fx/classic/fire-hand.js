import { fit, cycle, TAU, WHITE, hex, mix } from "../../core/index.js";
import { tdot } from "./_lib.js";

// The fire school's precast at the hand, read from the classic client's own model (spells/fire_precast_hand.m2, played on both hands
// for the whole cast, a second long and looping; Holy Fire, Create Firestone and the other fire casts carry it): small tongues of flame
// (flamelicksmall, an 4 x 4 flipbook of teardrop flames: 40 a second, 0.7 s, 2.7 px shrinking to 0.3, white-yellow #ffffc0 cooling to
// orange #ff5f14 then yellow #fddc28, rising off the hand on a negative gravity of 41 px/s^2 and twinkling 70 % of the time); a
// swarm of tiny red-orange sparks (genericglow2b, 65 a second, red #fa0500 through orange #ff7800 to pale #fffcb0) pulled in to the
// hand from a 5 px sphere at 20 px/s, 0.5 s each; and a pulse of two flares (flare, lensflare1: 8 px, orange to yellow, 10 a second, a
// quarter of a second each) flashing on the hand.
// On purpose: the tongues are drawn 1.5 times the client's size and rise a little higher so a flame reads at a hand; the sparks are
// a dozen at a time.

const D = 1.0;

export const meta = {
  name: "Fire cast (hand)",
  desc: "A fire spell gathering at the caster's hand: small flames rise off it, red-orange sparks are pulled in and a flare pulses on it. Loops.",
  tags: ["classic", "cast", "precast", "hand", "charge", "fire", "flames", "sparks", "priest", "warlock", "mage", "loop"],
  size: [48, 44],
  origin: [24, 28],
  duration: D,
  loop: true,
  fps: 30,
  bg: "dark",
  // palette: the flame's ramp, dark to bright; reach: how far the sparks start from the hand (px); rise: how high the tongues climb
  options: { palette: ["#1f0b10", "#4a1118", "#8c1d1c", "#cc3a1a", "#ff5f14", "#fddc28", "#ffffc0", "#ffffff"], reach: 6, rise: 1.4, seed: 5 },
};

/** A teardrop flame tongue: base at (x, y), h tall, w wide, leaning with the draught. */
function tongue(p, x, y, h, w, lean, C, a, hot) {
  const n = Math.max(2, Math.round(h));
  for (let i = 0; i < n; i++) {
    const u = i / (n - 1), ww = w * Math.sin(Math.min(1, u * 1.15 + 0.12) * Math.PI) ** 0.8, cx = x + lean * u * u, cy = y - i;
    const c = u < 0.3 ? (hot ? WHITE : C[6]) : u < 0.6 ? C[5] : u < 0.85 ? C[4] : C[3];
    const m = Math.max(0, Math.round(ww));
    for (let d = -m; d <= m; d++) tdot(p, cx + d, cy, Math.abs(d) === m && m > 0 ? mix(c, C[3], 0.35) : c, a * (1 - u * 0.4));
  }
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8), S = o.seed, pulse = 0.5 + 0.5 * Math.sin((t / D) * TAU * 3);

  // the pool of orange light round the hand
  p.glow(0, 0, 10, C[4], 0.22 + 0.08 * pulse);
  p.glow(0, 0, 4.5, C[6], 0.2 + 0.1 * pulse);

  // the flare that flashes on the hand: ten a second, a quarter of a second each, 8 px
  cycle(t, D, 10, S + 9, 0.25, (age, life, R) => {
    const q = age / life, L = 3 + 3 * Math.sin(q * Math.PI), a = Math.sin(q * Math.PI), ph = R.range(0, TAU);
    for (let k = 0; k < 4; k++) {
      const an = ph + (k * Math.PI) / 2;
      for (let d = 1; d <= L; d++) tdot(p, Math.cos(an) * d, Math.sin(an) * d * 0.9, d < L * 0.5 ? C[6] : C[5], a * (1 - d / (L + 1)) * 0.9);
    }
    p.light(0, 0, C[5], 0.4 * a);
  });

  // the tongues of flame rising off the hand: 40 a second in the client (here 14), 0.7 s, shrinking
  cycle(t, D, 14, S, (g) => g.range(0.55, 0.8), (age, life, R) => {
    const q = age / life, x = R.range(-2, 2) + Math.sin(age * 9 + R.range(0, TAU)) * 0.7, y = -age * R.range(4, 8) * o.rise - 41 * 0.5 * age * age * o.rise * 0.4;
    const size = (1 - q) * R.range(3.5, 5.5), tw = Math.sin(age * 40 + R.range(0, 6)) > -0.4 ? 1 : 0.35;
    if (size < 1) return;
    tongue(p, x, y, size * 1.5, size * 0.42, R.range(-1, 1), C, (1 - q * q) * tw, q < 0.2);
    p.light(x, y - size, C[4], 0.28 * (1 - q) * tw);
  });

  // the sparks pulled into the hand: red, then orange, then pale (genericglow2b, 20 px/s, 0.5 s)
  cycle(t, D, 16, S + 3, 0.5, (age, life, R) => {
    const q = age / life, a0 = R.range(0, TAU), r = o.reach * (1 - q) ** 1.3 + 0.5, x = Math.cos(a0) * r, y = Math.sin(a0) * r * 0.9;
    const c = q < 0.3 ? hex("#fa0500") : q < 0.7 ? hex("#ff7800") : hex("#fffcb0");
    tdot(p, x, y, c, Math.sin(Math.min(1, q * 1.4) * Math.PI * 0.9) + 0.1);
    if (q > 0.4) tdot(p, x - Math.cos(a0), y - Math.sin(a0), C[5], 0.5 * (1 - q));
    p.light(x, y, C[4], 0.25);
  });
}
