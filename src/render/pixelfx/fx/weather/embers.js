// Embers rising from the ground in a warm updraft: few and small, swaying as they climb, cooling from yellow to red to
// ash as they go, a few big ones with a glow. The same trips() recipe as the snow, but upward and with no drift.
import { fit, clamp, rand, wrap, mix, TAU, WHITE } from "../../core/index.js";
import { box, clip, scale, span, trips } from "./_lib.js";

export const meta = {
  name: "Embers",
  desc: "Embers climbing on a warm updraft: small points that sway, flicker and cool from yellow to red to ash, with a few big ones that glow.",
  tags: ["weather", "embers", "sparks", "fire", "ash", "ambient", "loop"],
  size: [320, 180],
  origin: [160, 170],
  duration: 10,
  loop: true,
  fps: 30,
  bg: "dark",
  options: {
    palette: ["#1a1010", "#3a1c18", "#7a2a1c", "#c8481e", "#f0842c", "#ffc24a", "#fff0a0", "#ffffff"],
    count: 60,
    height: 150,
    wind: 8,
    // the canvas's width (px): a wider one lays the weather over a wider view in one piece, as dense
    w: 320,
    seed: 4,
  },
};

const D = 10;

function layer(p, t, o, big) {
  const M = span(meta, o), q = clip(p, M), B = box(M);
  const C = fit(o.palette, 8), sd = o.seed * 7 + (big ? 1 : 0), n = Math.round(o.count * scale(meta, M) * (big ? 0.3 : 1));
  trips(t, D, n, sd, big ? 1 : 1, big ? 2 : 3, (u, k, m, i) => {
    const j = wrap(k, m), R = (a) => rand(sd, i, j, a);
    const x0 = B.x0 - 5 + R(2) * (B.w + 10), rise = o.height * (0.55 + R(3) * 0.45), y = 8 - rise * u;
    const sw = (big ? 7 : 4) + R(4) * 8, ph = R(5) * TAU, f = 1 + Math.floor(R(6) * 2);
    const x = x0 + o.wind * u * (D / m) * 0.5 + sw * Math.sin(TAU * f * u + ph);
    // heat: hot at the start, cooling, and thinning out at the top
    const heat = clamp(1 - u * (0.8 + R(7) * 0.5), 0, 1), fade = clamp((1 - u) * 4, 0, 1) * clamp(u * 12, 0, 1);
    const flick = 0.65 + 0.35 * Math.sin(TAU * (3 + Math.floor(R(8) * 4)) * t / D * m + R(9) * TAU);
    const c = C[Math.round(3 + heat * 4)];
    const a = fade * flick;
    if (a < 0.08) return;
    if (big) {
      q.px(x, y, heat > 0.6 ? WHITE : c);
      q.px(x + 1, y, c);
      q.px(x, y + 1, mix(c, C[2], 0.4));
      q.glow(x + 0.5, y + 0.5, 8, C[4], 0.45 * a * (0.4 + heat));
    } else {
      q.dot(x, y, c, Math.min(1, a * 1.6));
      if (R(11) < 0.5) q.dot(x, y - 1, mix(c, C[2], 0.5), Math.min(1, a * 1.2));
      q.glow(x + 0.5, y + 0.5, 3, C[4], 0.12 * a);
    }
  });
}

export function drawBack(p, t, o) {
  layer(p, t, o, false);
}

export function draw(p, t, o) {
  layer(p, t, o, true);
}
