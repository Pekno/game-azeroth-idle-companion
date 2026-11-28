import { fit, stream, smooth, ease, rng, TAU, WHITE } from "../../core/index.js";
import { ZAP, zigPath, inkZap, orbitRibbon } from "./_zap.js";

// The shaman's Lightning Shield taking hold, read from the classic client's own model (spells/lightningshield_impact_base.m2, at the
// base, 3.7 s long, fading in over 0.4 s and out by 2.3 s): eight ribbons of blue-white stars (blue_star2, 2 to 6.7 px wide, 30 edges a
// second, living 0.4 s) whirling round the body on bones that turn in 0.23 to 0.53 s on tilted parents, so they weave a ball of lightning
// round it from the knees to above the head (the mesh spans 0.6 to 1.9 yd high, 1.1 yd out); a lens flare and a blue glow on the body;
// and zap1 sparks (80 a second between 0.5 and 1.1 s, living 0.3 s, flying out at 41 px/s) shooting off the ball.
// On purpose: the ribbons are drawn as jagged lines (the client's are star-textured strips), six of them, and the ball is a little
// narrower than the model's (a 24 px ball round a 28 px body, not 26).

const D = 1.9;

export const meta = {
  name: "Lightning Shield (taking hold)",
  desc: "The shaman's Lightning Shield taking hold: six ribbons of blue-white lightning weave a ball round the body, a flare opens, sparks shoot off, it thins out.",
  tags: ["classic", "lightning", "storm", "shaman", "lightning shield", "shield", "buff", "aura", "one-shot"],
  size: [80, 76],
  origin: [40, 56],
  duration: D,
  loop: false,
  fps: 30,
  bg: "dark",
  // h: the body's height (the ball is centred on its chest, round the whole of it)
  options: { palette: ZAP, h: 28, seed: 5 },
};

export function draw(p, t, o) {
  const C = fit(o.palette, 8), S = o.seed, h = o.h, cy = -h * 0.47;
  if (t >= D) return;
  // the ball is there from 0.4 s, thins out from 1.2
  const k = smooth(0, 0.4, t) * (1 - smooth(1.15, 1.85, t)), tick = Math.floor(t * 15);

  // the lens flare: a ring that opens on the chest as the ribbons begin, then a blue pool of light
  const ring = t < 0.5 ? ease.outQuad(t / 0.5) : 1;
  if (t < 0.5) p.ring(0, cy, 3 + 10 * ring, 1, C[5], (1 - t / 0.5) * 0.9);
  p.glow(0, cy, 22, C[3], 0.3 * k + 0.35 * Math.exp(-t * 6));
  p.glow(0, cy, 9, C[5], 0.18 * k + 0.4 * Math.exp(-t * 9));

  // the ribbons: six, on different planes, round the body
  const R = h / 28, spec = [
    { turns: 4, tilt: 0.3, sway: 0.5, ph: 0.2, r: 9 },
    { turns: -5, tilt: 1.1, sway: 0.6, ph: 1.4, r: 11 },
    { turns: 3, tilt: 1.9, sway: 0.5, ph: 2.6, r: 12 },
    { turns: -4, tilt: 2.6, sway: 0.7, ph: 3.5, r: 10 },
    { turns: 5, tilt: 0.7, sway: 0.4, ph: 4.4, r: 13 },
    { turns: -3, tilt: 1.5, sway: 0.6, ph: 5.3, r: 8 },
  ];
  spec.forEach((s, i) => orbitRibbon(p, t, C, { ...s, r: s.r * R, cy, loopT: D, seed: S + i * 7, tick, k: 0.95 * k, width: 1.2, life: 0.3, squash: 0.95 }));

  // the sparks: little arcs shot off the ball
  stream(t, 0.4, 1.1, 40, S + 1, 0.3, (age, life, Rr) => {
    const q = age / life, a = Rr.range(0, TAU), d = 9 * R + 40 * age * Rr.range(0.5, 1), L = 3.4 * (1 - q * 0.6);
    const x = Math.cos(a) * d, y = cy + Math.sin(a) * d * 0.9;
    const Rj = rng(S + 2, Math.floor(age * 30), Math.floor(Rr.range(0, 999)));
    inkZap(p, zigPath(Rj, x, y, x + Math.cos(a) * L, y + Math.sin(a) * L, 0.8, 1.8), C, { k: (1 - q * q) * 0.95, w: 0.65, glow: 0.14, core: false });
  });
  void WHITE;
}
