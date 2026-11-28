// Motes: little glowing points wandering slowly in the air, twinkling. Fireflies without the meadow, the haze or the
// grass, so they can be laid over any backdrop: fireflies at night, dust in a sunbeam, ghostly lights over a graveyard.
import { fit, clamp, rand, mix, TAU, WHITE, loopNoise } from "../../core/index.js";
import { box, clip, scale, span } from "./_lib.js";

export const meta = {
  name: "Motes",
  desc: "Sparse glowing motes drift in lazy loops and twinkle, a bright pixel with a soft halo: fireflies, dust in light, wisps. No ground, no haze.",
  tags: ["weather", "motes", "fireflies", "dust", "glow", "night", "ambient", "loop"],
  size: [320, 180],
  origin: [160, 170],
  duration: 12,
  loop: true,
  fps: 30,
  bg: "dark",
  options: {
    palette: ["#2a3a10", "#5a7a1a", "#9ad02a", "#d6ff5a", "#f4ffb8", "#ffffff"],
    count: 18,
    // the band the motes wander in, as local y: top (-170 = the canvas's top) and bottom (10 = its bottom)
    top: -150,
    bottom: -10,
    // the canvas's width (px): a wider one lays the weather over a wider view in one piece, as dense
    w: 320,
    seed: 2,
  },
};

const D = 12;

export function draw(p, t, o) {
  const M = span(meta, o), q = clip(p, M), B = box(M), C = fit(o.palette, 6), S = o.seed * 11;
  const ph = t / D, n = Math.round(o.count * scale(meta, M));
  for (let i = 0; i < n; i++) {
    const R = (n) => rand(S, i, n);
    const cx = B.x0 + 10 + R(1) * (B.w - 20), cy = o.top + R(2) * (o.bottom - o.top);
    const ax = 8 + R(3) * 18, ay = 4 + R(4) * 10, f1 = 1 + Math.floor(R(5) * 2), f2 = 1 + Math.floor(R(6) * 2);
    const x = cx + ax * Math.sin(TAU * (f1 * ph + R(7))) + 6 * loopNoise(ph, 1.5, i * 3);
    const y = cy + ay * Math.sin(TAU * (f2 * ph + R(8))) + 4 * loopNoise(ph, 1.5, i * 3 + 1);
    // each one swells and fades a few times a loop, and is out for part of it
    const tw = Math.sin(TAU * ((2 + Math.floor(R(9) * 3)) * ph + R(10)));
    const k = clamp((tw - 0.1) / 0.9, 0, 1);
    if (k <= 0) continue;
    q.glow(x + 0.5, y + 0.5, 8 + 4 * k, C[3], 0.5 * k);
    q.dot(x, y, k > 0.6 ? WHITE : C[4], Math.min(1, k * 2.2));
    q.dot(x, y + 1, C[3], Math.min(1, k * 1.2));
    if (k > 0.45) q.dot(x + 1, y, C[2], (k - 0.45) * 1.6);
  }
}
