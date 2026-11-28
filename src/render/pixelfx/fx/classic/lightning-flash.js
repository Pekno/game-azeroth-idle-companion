import { fit, stream, smooth, rng, TAU, WHITE } from "../../core/index.js";
import { ZAP, zigPath, inkZap, knot } from "./_zap.js";

// The shaman's lightning leaving the hand, read from the classic client's own model (spells/lightning_cast_hand.m2, played on both
// hands when the cast is released: Lightning Bolt, Chain Lightning, Lightning Shield, and the rest of the class's lightning): a flash of
// the lightningball sprite (a white heart with violet-blue arcs, 0.9 yd across) in a blue glow, its bone spinning it a turn in 4.3 s; and
// zap1b sparks, 43 a second for 0.77 s, each living 0.3 s, drifting out at 33 px/s in every direction, blue (#1b67f3) turning to white,
// 2.6 px shrinking to nothing.
// On purpose: the flash is shorter than the client's (the model plays about a second; the missile has left by then), and the sparks are
// jagged little arcs instead of textured strips.

const D = 1.1;

export const meta = {
  name: "Lightning flash (hand)",
  desc: "The shaman's lightning leaving the hand: a flash of crackle in a blue glow and jagged sparks drifting out of it. One-shot at the hand.",
  tags: ["classic", "cast", "release", "hand", "lightning", "storm", "shaman", "one-shot"],
  size: [48, 44],
  origin: [24, 28],
  duration: D,
  loop: false,
  fps: 30,
  bg: "dark",
  options: { palette: ZAP, size: 1, seed: 3 },
};

export function draw(p, t, o) {
  const C = fit(o.palette, 8), S = o.seed, z = o.size;
  if (t >= D) return;
  const k = 1 - smooth(0.12, 0.5, t);

  // the flash: a glow, a knot of crackle that spins and thins
  p.glow(0, 0, 13 * z, C[3], 0.55 * k + 0.05 * (1 - t));
  p.glow(0, 0, 6 * z, C[6], 0.6 * k);
  if (k > 0.02) knot(p, 0, 0, 6 * z, Math.floor(t * 15), S, C, { n: 7, k, glow: 0.22, heart: 1.2 });

  // the sparks: little arcs drifting out, blue then white, shrinking
  stream(t, 0, 0.77, 43, S + 1, 0.3, (age, life, R) => {
    const q = age / life, a = R.range(0, TAU), d = 3 + 33 * age * R.range(0.5, 1), L = 2.8 * (1 - q) * z;
    const x = Math.cos(a) * d, y = Math.sin(a) * d * 0.9;
    const Rj = rng(S + 2, Math.floor(age * 30), Math.floor(R.range(0, 999)));
    inkZap(p, zigPath(Rj, x, y, x + Math.cos(a + 0.8) * L, y + Math.sin(a + 0.8) * L, 0.7, 1.6), C, { k: (1 - q * q) * 0.95, w: 0.6, glow: 0.14, core: false });
    if (q < 0.5) p.px(Math.round(x), Math.round(y), q < 0.25 ? WHITE : C[5]);
  });
}
