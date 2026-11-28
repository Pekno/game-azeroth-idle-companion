import { fit, burst, seg, ease, TAU, WHITE } from "../../core/index.js";
import { FURY } from "./_feral.js";
import { tdot } from "./_lib.js";

// Tiger's Fury as it is cast, read from the classic client's own model (spells/beastragecaster.m2, on the head): a soft dark-red blot
// (the model's two alpha-blended copies of one soft disc, one tinted black and one #bf0000, a yard across) that pops in a little
// bigger than it settles (the bones scale 1.47 -> 1 in 0.13 s), wobbles over the face for a moment, and at the end shrinks away while
// red flame rings (shockwavewater1: a ring of flame wisps, #ff1414 -> pink, 1.3 -> 11.5 px) run out of it. The client holds it 1.5 s;
// here it is 1.3 s, the rings starting at 0.62 s.

const D = 1.3, RING0 = 0.62;

export const meta = {
  name: "Tiger's Fury (cast)",
  desc: "The cast of Tiger's Fury on the head: a dark-red blot pops in, wobbles, then shrinks away as red flame rings run out of it.",
  tags: ["classic", "druid", "tiger's fury", "rage", "frenzy", "enrage", "feral", "head", "one-shot"],
  size: [64, 64],
  origin: [32, 50],
  duration: D,
  loop: false,
  fps: 30,
  bg: "ground",
  actor: 2,
  // h: the body's height (feet at the origin; a beast's head is lower than a man's), palette: the reds (the client's), size: scale
  options: { palette: FURY, h: 28, size: 1, seed: 4 },
};

export function draw(p, t, o) {
  const C = fit(o.palette, 8), k = o.size, cy = -o.h * 0.8, S = o.seed;
  // the blot: it pops in 1.47x and settles by 0.13 s, then breathes and wobbles; it shrinks away from the rings' start
  const pop = 1 + 0.47 * (1 - ease.outCubic(seg(t, 0, 0.13)));
  const away = 1 - ease.inQuad(seg(t, RING0 + 0.1, D - 0.05));
  const grow = ease.outQuad(seg(t, 0, 0.1));
  const R = 8.5 * k * pop * away * grow, bx = 3, wob = Math.sin(t * 17) * 0.7, wob2 = Math.cos(t * 13) * 0.6;
  if (R > 0.5) {
    // black first, the red on it a touch smaller and off to one side, as the client's two copies drift on their bones; the edge is soft
    // (the client's soft disc) and licked by wisps that crawl round it
    // the discs are truly translucent, their rim shaped by the angle (d is 0 at the centre, 1 at the rim)
    const rim = (g) => 1 + 0.09 * Math.sin(g * 5 + t * 9) + 0.06 * Math.sin(g * 9 - t * 13);
    p.disc(bx, cy, R * 1.3, C[0], (d, g) => (d * 1.3 < rim(g) ? 0.7 * Math.min(1, (rim(g) - d * 1.3) * 4 + 0.25) : 0));
    p.disc(bx + wob * 0.8, cy + wob2 * 0.8, R * 0.92, C[2], (d, g) => 0.62 * Math.min(1, (rim(g) - d) * 3.5 + 0.1));
    p.disc(bx + wob * 1.2 - 1, cy + wob2 * 1.2 - 1, R * 0.7, C[3], (d) => 0.66 * Math.min(1, (1 - d) * 3 + 0.2));
    p.disc(bx + wob * 1.5 - 1.5, cy + wob2 * 1.5 - 1.5, R * 0.42, C[4], (d) => 0.7 * Math.min(1, (1 - d) * 3 + 0.2));
    p.disc(bx + wob * 1.8 - 2, cy + wob2 * 1.8 - 2, R * 0.2, C[5], 0.75);
    p.glow(bx, cy, R * 1.7, C[4], 0.3 * away);
    p.glow(bx + wob, cy + wob2, R * 0.6, C[6], 0.28 * away);
  }
  // the rings of flame: each a ring of short wisps that jitter in length, red at its heart and pink at the rim, thinning
  for (let i = 0; i < 3; i++) {
    const t0 = RING0 + i * 0.1, u = (t - t0) / 0.4;
    if (u < 0 || u > 1) continue;
    const r = (1.5 + ease.outQuad(u) * 11) * k, n = Math.ceil(r * TAU * 1.5), a = (1 - u * u) * 0.95;
    burst(n, S + i * 13, (Rg, j) => {
      const g = (j / n) * TAU + Rg.range(-0.08, 0.08), wr = r + Rg.range(-1.2, 1.2) * (0.4 + u);
      const col = u < 0.35 ? C[6] : u < 0.7 ? C[5] : C[4];
      tdot(p, bx + Math.cos(g) * wr, cy + Math.sin(g) * wr * 0.9, col, a);
      if (Rg.next() < 0.3) tdot(p, bx + Math.cos(g) * (wr + 1), cy + Math.sin(g) * (wr + 1) * 0.9, C[7], a * 0.6);
    });
    p.glowRing?.(bx, cy, r, C[4], 0.2 * a);
  }
  // the first frame: a red flash over the face
  if (t < 0.12) p.glow(bx, cy, 10 * k, C[6], 0.7 * (1 - t / 0.12));
  // a few embers jumping off the blot as it goes
  burst(7, S + 90, (Rg) => {
    const t0 = RING0 + Rg.range(0, 0.2), life = Rg.range(0.25, 0.4), u = (t - t0) / life;
    if (u < 0 || u > 1) return;
    const g = Rg.range(0, TAU), d = (6 + 10 * ease.outCubic(u)) * k;
    tdot(p, bx + Math.cos(g) * d, cy + Math.sin(g) * d * 0.9 - 6 * u, u < 0.5 ? C[7] : C[5], 1 - u);
  });
}
