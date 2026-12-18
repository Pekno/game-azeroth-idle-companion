import { fit, cycle, ease, WHITE } from "../../core/index.js";
import { WATER, ring } from "./_lib.js";

export const meta = {
  name: "Post lap",
  desc: "Water lapping round a pier post at the waterline: small flattened rings swell out from the post's foot and fade, with a sparkle or two.",
  tags: ["water", "pier", "post", "ripples", "waterline", "ambient", "loop"],
  size: [40, 18],
  origin: [20, 7],
  duration: 2,
  loop: true,
  fps: 30,
  bg: "ground",
  // w: the post's width (px); the canvas fits posts up to about 24 px
  options: { palette: WATER, seed: 7, w: 8 },
};

const D = meta.duration, SY = 0.32, N = 2;
const age = (t, k) => (((t / D + k / N) % 1) + 1) % 1;
const rad = (u, w) => w / 2 + 1 + 12 * ease.outCubic(u);
const pow = (u) => Math.pow(1 - u, 1.4) * Math.min(1, u / 0.1);

// the far half runs behind the post, the near half across its foot
function rings(p, t, o, half) {
  const C = fit(o.palette, 8);
  for (let k = 0; k < N; k++) {
    const u = age(t, k);
    ring(p, 0, 0, rad(u, o.w), SY, 0.9 * pow(u), C, { n: 2, gap: 2.5, half, hot: u < 0.15, seed: k + o.seed, wob: 0.3 });
  }
}

export const drawBack = (p, t, o) => rings(p, t, o, -1);

export function draw(p, t, o) {
  const C = fit(o.palette, 8);
  rings(p, t, o, 1);
  cycle(t, D, 2, o.seed, 0.35, (a, life, r) => {
    const u = age(t, r.next() * N), ang = r.range(0.2, Math.PI - 0.2), R = rad(u, o.w), k = Math.sin((Math.PI * a) / life) * pow(u);
    if (k < 0.2) return;
    const x = Math.cos(ang) * R, y = Math.sin(ang) * R * SY;
    p.px(x, y, WHITE);
    if (k > 0.6) for (const [dx, dy] of [[1, 0], [-1, 0], [0, -1]]) p.px(x + dx, y + dy, C[6]);
  });
}
