import { fit, stream, ease, TAU, WHITE, hex, mix } from "../../core/index.js";
import { tdot } from "./_lib.js";
import { NATURE_CAST, waveRing, ramp3 } from "./_nature.js";

// The druid's nature spell released from the hand, read from the classic client's own model (spells/nature_cast_hand.m2, played once on
// both hands when the cast ends: every direct nature spell of the class): for the first 0.2 s, 21 rough rings a second (shockwavewater1,
// a wobbly ring: yellow #ffea00 turning green #6cd000 then lime #c2f300, 2.7 to 8.1 px across over 0.3 s, fading out) and 30 soft glows
// a second (yellow_glow2 and 3: 3.5 to 11.8 px, yellow turning green, bright at the start) puffing out of the hand and slowing at once
// (drag), so a yellow-green flash blooms at the hand and is gone in half a second.
// On purpose: it is drawn 1.8 times wider (the rings reach 7 px) so the flash reads at a hand's size; a white heart pops at the first frame.

const D = 0.6, K = 1.8;

const RING = ["#ffea00", "#6cd000", "#c2f300"];
const GLOW = ["#ffea00", "#00f20b", "#52d512"];

export const meta = {
  name: "Nature release (hand)",
  desc: "A nature spell released from the hand: a yellow-green flash blooms, rough rings puff out and soft glows swell and fade in half a second. One-shot, both hands.",
  tags: ["classic", "cast", "release", "hand", "nature", "druid", "flash", "rings", "one-shot"],
  size: [48, 44],
  origin: [24, 28],
  duration: D,
  loop: false,
  fps: 30,
  bg: "dark",
  // palette: the glow's ramp (the client's yellow-green by default); size: the flash's scale (1 = the 1.8 times the client's)
  options: { palette: NATURE_CAST, size: 1, seed: 3 },
};

export function draw(p, t, o) {
  const C = fit(o.palette, 8), S = o.seed, k = K * o.size;
  const dflt = o.palette === NATURE_CAST || o.palette.join() === NATURE_CAST.join();
  // the client's three-stop colour tracks, or the ramp the game asks for when it recolours the hand
  const ringCol = (q) => (dflt ? ramp3(RING, q) : q < 0.3 ? C[6] : q < 0.65 ? C[5] : C[4]);
  const glowCol = (q) => (dflt ? ramp3(GLOW, q) : q < 0.4 ? C[5] : C[4]);

  // the white heart on the first frames
  if (t < 0.12) {
    p.glow(0, 0, 7 * k * 0.8, WHITE, 0.55 * (1 - t / 0.12));
    tdot(p, 0, 0, WHITE, 1 - t / 0.12);
  }

  // the soft glows: 3.5 to 11.8 px, born for 0.2 s, 0.3 s each
  stream(t, 0, 0.2, 30, S, 0.3, (age, life, R) => {
    const q = age / life, d = ease.outQuad(q), r = (1.75 + 4.2 * q) * k * 0.9, a = (q < 0.15 ? 0.35 + q * 3 : 0.78) * (1 - q * q);
    const ang = R.range(0, TAU), sp = R.range(0.3, 1) * 2.5 * d;
    p.disc(Math.cos(ang) * sp, Math.sin(ang) * sp * 0.8, r, glowCol(q), a * 0.22);
    p.light(0, 0, glowCol(q), 0.3 * a * (1 - q));
  });

  // a few bright specks thrown off with the rings (the glow sprites' hot centres)
  stream(t, 0, 0.2, 24, S + 5, 0.3, (age, life, R) => {
    const q = age / life, ang = R.range(0, TAU), d = (3 + R.range(0, 5)) * k * 0.6 * ease.outQuad(q);
    tdot(p, Math.cos(ang) * d, Math.sin(ang) * d * 0.9, q < 0.4 ? C[6] : C[5], 1 - q);
  });

  // the rough rings: 2.7 to 8.1 px across, bright at the start
  stream(t, 0, 0.2, 22, S + 1, 0.3, (age, life, R, i) => {
    const q = age / life, r = (1.35 + 2.7 * q) * k * 0.95, a = (1 - ease.inQuad(q)) * (q < 0.5 ? 1 : 0.9);
    waveRing(p, 0, 0, r, ringCol(q), a, i + R.range(0, 3));
    p.light(0, 0, ringCol(q), 0.18 * a);
  });
  void TAU; void hex; void mix;
}
