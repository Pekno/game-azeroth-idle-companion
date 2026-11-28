import { fit, burst, seg, ease, TAU, WHITE, mix, hex } from "../../core/index.js";
import { tdot } from "./_lib.js";
import { floorGlow } from "./_areas.js";

// Dampen Magic landing on its receiver, read from the classic client's own impact (spells/arcanespirit_impact_base.m2, at the
// feet, 2.5 s, tinted #b100f3 and #7100fc): four soft violet glows, one standing 2 yd tall and wide round the body, a ball of
// light at its middle, a pool flat on the floor, a halo above the head (1.6 yd), all swelling and flickering together (their
// alpha follows one curve: up by 0.33 s, a dip at 0.5 s, full at 0.8 s and again at 1.33 s, gone by 1.7 s; the halo lags,
// full at 0.67 s, held to 2 s); and 410 white-to-violet sparkles a second laid for a second along a line from the feet up
// past the head, hanging where they are put and fading over 2.3 s. The red runes of its twin (amplify-magic.js) are for the
// buff that makes magic hit harder; this is the cool violet haze that blunts it.
// On purpose: the sparkles are a few dozen, a pixel each, in a loose spiral up the body (the client's line is a spline whose
// shape the model doesn't give), and the glow's flicker is a little slower so it doesn't strobe at 30 fps.

const D = 2.5;

export const meta = {
  name: "Dampen Magic",
  desc: "Dampen Magic on its receiver: a violet haze swells round the body with a halo over the head and a pool on the floor, sparkles laid up the body hang and fade.",
  tags: ["classic", "arcane", "buff", "dampen magic", "haze", "glow", "aura", "character", "one-shot"],
  size: [64, 96],
  origin: [32, 70],
  duration: D,
  loop: false,
  fps: 30,
  bg: "ground",
  actor: 2,
  options: { palette: ["#0e0426", "#2a0a64", "#4a10a8", "#7a22e0", "#a850f4", "#cf8cff", "#ecc8ff", "#ffffff"], h: 28, seed: 6 },
};

/** The glows' swell: the client's alpha curve, slowed a little. */
const body = (t) => {
  const K = [[0, 0], [0.33, 0.55], [0.5, 0.4], [0.8, 1], [1.0, 0.9], [1.25, 0.7], [1.45, 0.85], [1.8, 0]];
  for (let i = 1; i < K.length; i++) if (t < K[i][0]) return K[i - 1][1] + (K[i][1] - K[i - 1][1]) * ease.inOutQuad(seg(t, K[i - 1][0], K[i][0]));
  return 0;
};
/** The halo over the head: later and longer. */
const halo = (t) => ease.inOutQuad(seg(t, 0.2, 0.7)) * (1 - ease.inQuad(seg(t, 1.5, 2.1)));

export function draw(p, t, o) {
  const C = fit(o.palette, 8), h = o.h, S = o.seed;
  const b = body(t), hl = halo(t);
  const chest = -h * 0.47;
  // the pool on the floor
  floorGlow(p, 0, -1, h * 0.7, h * 0.21, C[4], 0.75 * b);
  // the haze round the body, tall as it is, and the ball of light at its middle
  if (b > 0.02) {
    p.glow(0, chest, h * 0.75 * (0.85 + 0.15 * b), C[3], 0.7 * b);
    p.glow(0, chest - 2, h * 0.42, C[5], 0.6 * b);
    p.glow(0, chest, h * 0.2, C[7], 0.45 * b);
  }
  // the halo over the head
  if (hl > 0.02) {
    p.glow(0, -h - 5, 13 * (0.8 + 0.2 * hl), C[4], 0.65 * hl);
    p.glow(0, -h - 7, 6, C[6], 0.4 * hl);
  }
  // the sparkles laid up the body in a loose spiral, hanging and fading
  burst(64, S, (R, i) => {
    const born = (i / 64) * 0.9 + R.range(0, 0.04), life = R.range(1.0, 1.5), q = (t - born) / life;
    if (q < 0 || q > 1) return;
    const u = i / 64, y = -u * (h + 6) - 2, ang = u * 9 + R.range(-0.4, 0.4), r = h * (0.36 + 0.12 * Math.sin(u * 5)) + R.range(0, 2);
    const x = Math.cos(ang) * r, yy = y + Math.sin(ang) * r * 0.22;
    const tw = 0.6 + 0.4 * Math.sin(t * 17 + i * 2.3), al = (1 - q * q) * tw;
    tdot(p, x, yy - q * 3, q < 0.3 ? C[7] : q < 0.65 ? C[6] : C[4], al);
    p.light(x, yy, C[4], 0.28 * al);
  });
}
