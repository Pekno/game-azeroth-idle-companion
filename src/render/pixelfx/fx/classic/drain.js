import { fit, cycle, smooth, ease, TAU, WHITE } from "../../core/index.js";
import { SCHOOL, puff, tdot, twinkle } from "./_lib.js";
import { run, hazeEllipse } from "./_areas.js";

const D = 1.2;

export const meta = {
  name: "Drain (channel)",
  desc: "A channel leeching or beaming between two bodies, looping: a wavering stream of motes and wisps with soft light along it, a swirl at each end. flow -1 runs from the target to the caster (Drain Life, Drain Mana, Siphon Life), 1 runs to the target (Mind Flay); core adds a thin lit thread for beam-like channels.",
  tags: ["classic", "drain", "channel", "leech", "mind flay", "warlock", "priest", "directional", "school", "loop"],
  size: [130, 90],
  origin: [24, 45],
  duration: D,
  loop: true,
  fps: 30,
  bg: "dark",
  // dx, dy: the target from the hand, updated every frame; flow: -1 toward the origin, 1 toward the target
  options: { palette: SCHOOL.shadow, dx: 50, dy: 0, flow: -1, core: 0, seed: 4 },
};

export function draw(p, t, o) {
  const C = fit(o.palette, 8), r = run(o), flow = o.flow >= 0 ? 1 : -1, ph = t / D, S = o.seed;
  const amp = Math.min(5, 1.5 + r.L * 0.05);
  // the stream's centre line at share s: swings side to side, pinned at both ends
  const wave = (s, k = 1) => amp * k * Math.pow(Math.sin(Math.PI * s), 0.8) * Math.sin(s * TAU * 1.35 - flow * ph * TAU * 2);
  const at = (s, lane = 0, k = 1) => r.at(s, wave(s, k) + lane * Math.sin(Math.PI * s));
  const pulse = 0.85 + 0.15 * Math.sin(ph * TAU * 3);

  // soft light along the stream
  const N = 8;
  for (let i = 0; i < N; i++) {
    const [x0, y0] = at(i / N), [x1, y1] = at((i + 1) / N);
    p.glowLine(x0, y0, x1, y1, 10, C[4], 0.34 * pulse);
    p.glowLine(x0, y0, x1, y1, 4, C[5], 0.2 * pulse);
  }
  // a thin lit thread for beam-like channels
  if (o.core > 0) {
    let prev = at(0);
    for (let i = 1; i <= Math.ceil(r.L / 2); i++) {
      const cur = at(i / Math.ceil(r.L / 2), 0, 0.8), s = i / Math.ceil(r.L / 2);
      p.line(prev[0], prev[1], cur[0], cur[1], (u) => (Math.sin((u + s) * 30 - flow * ph * TAU * 6) > 0.6 ? WHITE : C[6]), o.core * Math.min(1, Math.sin(Math.PI * s) * 3));
      prev = cur;
    }
  }
  // wisps: soft smoke riding the stream
  cycle(t, D, 14, S + 7, 0.95, (age, L, R) => {
    const q = age / L, s = flow > 0 ? q : 1 - q, lane = R.range(-4.5, 4.5);
    const [x, y] = at(s, lane, 1.1);
    hazeEllipse(p, x, y, 3 + Math.sin(q * Math.PI) * 3.5, 2.4 + Math.sin(q * Math.PI) * 2.6, C[4], Math.sin(q * Math.PI) * 0.45);
  });
  // motes: the stream itself, brightening as they near where they are going
  cycle(t, D, Math.round(34 + r.L * 0.5), S, (g) => g.range(0.5, 0.85), (age, L, R) => {
    const q = age / L, s = flow > 0 ? q : 1 - q, lane = R.range(-5, 5), s2 = flow > 0 ? Math.max(0, q - 0.05) : Math.min(1, 1 - q + 0.05);
    const [x, y] = at(s, lane), [tx, ty] = at(s2, lane), a = Math.min(1, q * 6) * Math.min(1, (1 - q) * 3.5) ** 0.7;
    const big = R.chance(0.4), c = q > 0.75 ? C[7] : q > 0.4 ? C[6] : C[5];
    tdot(p, tx, ty, C[5], a * 0.8);
    tdot(p, (tx + (tx - x)), (ty + (ty - y)), C[4], a * 0.5);
    tdot(p, x, y, c, a);
    if (big) {
      tdot(p, x + 1, y, C[5], a * 0.8);
      tdot(p, x, y + 1, C[5], a * 0.6);
    }
    p.light(x, y, C[5], 0.3 * a);
  });
  // the ends: a swirl of motes round each, the receiving one swelling
  const ends = [[0, 0, flow < 0 ? 1 : 0.7], [r.dx, r.dy, flow < 0 ? 0.7 : 1]];
  ends.forEach(([ex, ey, k], e) => {
    const big = k >= 1;
    p.glow(ex, ey, big ? 15 : 10, C[4], (big ? 0.5 : 0.32) * pulse);
    p.glow(ex, ey, 5, C[6], 0.35 * k * pulse);
    for (let i = 0; i < 7; i++) {
      const a = ph * TAU * (flow * (e ? -1 : 1) > 0 ? 1 : -1) * 2 + (i / 7) * TAU, d = (big ? 6.5 : 4.5) * (0.75 + 0.25 * Math.sin(i * 2.3 + ph * TAU * 2)), up = Math.sin(a);
      const x = ex + Math.cos(a) * d, y = ey + up * d * 0.55 - 1;
      if (up < 0 && !big) continue;
      tdot(p, x, y, i % 3 === 0 ? C[7] : C[6], up > 0 ? 1 : 0.6);
    }
    if (big) twinkle(p, ex, ey, 1.6 + 0.8 * Math.max(0, Math.sin(ph * TAU * 3)), C, 0.9);
    else p.px(ex, ey, C[7]);
  });
}
