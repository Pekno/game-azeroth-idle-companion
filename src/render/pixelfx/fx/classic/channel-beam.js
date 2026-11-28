import { fit, cycle, TAU, WHITE, fract } from "../../core/index.js";
import { SCHOOL, tdot, twinkle } from "./_lib.js";
import { run } from "./_areas.js";

const D = 1.2;

export const meta = {
  name: "Channel stream",
  desc: "A gentle stream of light between two bodies, looping, for channels that give instead of leeching (Mend Pet, Health Funnel): two strands of light braided along a quiet curve, a swell of light travelling down it, motes and glints riding it, a soft bloom at the hand and a pulse at the receiver.",
  tags: ["classic", "channel", "stream", "heal", "mend pet", "health funnel", "directional", "school", "loop"],
  size: [130, 90],
  origin: [24, 45],
  duration: D,
  loop: true,
  fps: 30,
  bg: "dark",
  // dx, dy: the receiver from the hand, updated every frame; flow: 1 toward the receiver, -1 toward the hand
  options: { palette: SCHOOL.nature, dx: 50, dy: 0, flow: 1, seed: 6 },
};

export function draw(p, t, o) {
  const C = fit(o.palette, 8), r = run(o), flow = o.flow >= 0 ? 1 : -1, ph = t / D, S = o.seed;
  const amp = Math.min(4.5, 1.5 + r.L * 0.05);
  // the centre line: one slow bow, pinned at both ends
  const bow = (s) => amp * Math.sin(Math.PI * s) * Math.sin(ph * TAU + s * 2.4 * flow * -1);
  const at = (s, off = 0) => r.at(s, bow(s) + off);
  // the swell: a share of the stream that runs hotter as it travels
  const swell = (s) => {
    const c = flow > 0 ? fract(ph * 2) : 1 - fract(ph * 2), d = Math.abs(s - c);
    return Math.max(0, 1 - d * 5);
  };
  const N = 8;
  for (let i = 0; i < N; i++) {
    const s = (i + 0.5) / N, [x0, y0] = at(i / N), [x1, y1] = at((i + 1) / N);
    p.glowLine(x0, y0, x1, y1, 8, C[4], 0.3 + 0.3 * swell(s));
  }
  // two strands braided round the centre line, drawn as lines: bright on the near side, dim behind
  const steps = Math.ceil(r.L * 0.6);
  for (let side = 0; side < 2; side++) {
    let prev = null;
    for (let i = 0; i <= steps; i++) {
      const s = i / steps, env = Math.sin(Math.PI * s) ** 0.7, a0 = s * TAU * 1.8 - flow * ph * TAU * 2 + side * Math.PI;
      const cur = at(s, Math.sin(a0) * 3.2 * env), front = Math.cos(a0) > 0, h = swell(s);
      if (prev) {
        const c = h > 0.45 ? WHITE : front ? C[6] : C[3];
        p.line(prev[0], prev[1], cur[0], cur[1], c, Math.min(1, env * 3) * (front ? 1 : 0.6));
        if (front) p.line(prev[0], prev[1] + 1, cur[0], cur[1] + 1, h > 0.45 ? C[6] : C[4], Math.min(1, env * 3) * 0.55);
      }
      prev = cur;
    }
  }
  // motes and glints riding along
  cycle(t, D, Math.round(5 + r.L * 0.07), S, (g) => g.range(0.6, 0.95), (age, L, R) => {
    const q = age / L, s = flow > 0 ? q : 1 - q, [x, y] = at(s, R.range(-3, 3) * Math.sin(Math.PI * s));
    const a = Math.sin(Math.PI * q);
    if (R.chance(0.45)) twinkle(p, x, y, 1.2, C, a);
    else {
      tdot(p, x, y, C[7], a);
      p.light(x, y, C[5], 0.3 * a);
    }
  });
  // the hand: a soft bloom; the receiver: a pulse that swells each time the swell arrives
  p.glow(0, 0, 11, C[4], 0.4 + 0.1 * Math.sin(ph * TAU * 2));
  p.glow(0, 0, 4, C[6], 0.4);
  const arrive = flow > 0 ? swell(0.97) : swell(0.03), ex = flow > 0 ? r.dx : 0, ey = flow > 0 ? r.dy : 0;
  const k = 0.45 + 0.55 * arrive;
  p.glow(ex, ey, 10 + 5 * arrive, C[5], 0.4 * k);
  p.circle(ex, ey, 1 + arrive * 1.6, C[6], 0.9);
  p.px(ex, ey, WHITE);
  for (let i = 0; i < 5; i++) {
    const a = ph * TAU * 2 * flow + (i / 5) * TAU, d = 5 + 2 * arrive, up = Math.sin(a);
    tdot(p, ex + Math.cos(a) * d, ey + up * d * 0.55, C[6], up > 0 ? 1 : 0.5);
  }
}
