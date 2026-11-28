import { fit, TAU, WHITE } from "../../core/index.js";
import { ZAP, knot, orbitRibbon } from "./_zap.js";

// The shaman's lightning precast at the hand, read from the classic client's own model (spells/lightning_precast_low_hand.m2, played on
// both hands for the whole cast and again on release, a second long, looping; Lightning Bolt, Chain Lightning, Lightning Shield and
// Stormstrike all use it): a small ball of crackle (the lightningball sprite, a white heart with violet-blue arcs, 0.7 yd across) in a blue
// glow, flickering on and off (three dropouts a second) while its forked zap sprites re-roll their angle every 70 to 130 ms; and three
// white ribbons (zap1b, 2 to 2.7 px wide, 50 edges a second) whirling round it, each on a bone that turns once in 0.30, 0.40 and 0.43 s
// round a tilted axis on a parent that tips, so the three trails wind round the hand on three planes.
// On purpose: the ribbons are drawn as jagged lines (the client's are textured strips of lightning) and turn three, three and two times a
// second so the loop has no seam; the ball and the orbit are about as wide as the client's, 8 px, which reads at a hand's size.

const D = 1.0;

export const meta = {
  name: "Lightning cast (hand)",
  desc: "The shaman's lightning gathering at the hand: a flickering ball of crackle in a blue glow, three white ribbons of lightning whirling round it on three planes. Loops.",
  tags: ["classic", "cast", "precast", "hand", "charge", "lightning", "storm", "shaman", "ribbons", "loop"],
  size: [48, 44],
  origin: [24, 28],
  duration: D,
  loop: true,
  fps: 30,
  bg: "dark",
  // reach: how much wider than the client's the ribbons orbit
  options: { palette: ZAP, reach: 1, seed: 3 },
};

// the model's mesh dropouts (ms): the ball goes dark for a moment
const OFF = [[134, 234], [467, 500], [534, 600], [934, 967]];

export function draw(p, t, o) {
  const C = fit(o.palette, 8), S = o.seed, tick = Math.floor(t * 15) % 15;
  const dark = OFF.some(([a, b]) => t * 1000 >= a && t * 1000 < b);
  const k = dark ? 0.4 : 1;

  // the glow the ball sits in
  p.glow(0, 0, 11, C[3], 0.2 * k + 0.1);
  p.glow(0, 0, 5, C[5], 0.2 * k + 0.1);

  // the ball: a knot of crackle, a white heart
  knot(p, 0, 0, 4.2, tick, S, C, { n: 6, k, glow: 0.2, heart: 1 });

  // the three ribbons
  const R = o.reach;
  const spec = [
    { turns: 3, tilt: 1.0, sway: 0.7, ph: 0.4, r: 5.2 * R, life: 0.2, width: 1 },
    { turns: -3, tilt: 2.0, sway: 0.8, ph: 2.6, r: 5.8 * R, life: 0.22, width: 1 },
    { turns: 2, tilt: 0.3, sway: 1.0, ph: 4.4, r: 6.2 * R, life: 0.26, width: 1.15 },
  ];
  spec.forEach((s, i) => orbitRibbon(p, t, C, { ...s, loopT: D, seed: S + i * 5, tick, k: 0.95 }));
  void TAU;
  void WHITE;
}
