import { fit, clamp, cycle, noise2, TAU, WHITE } from "../../core/index.js";
import { WATER } from "./_lib.js";

export const meta = {
  name: "Hull wake",
  desc: "Foam along a ship's waterline: wavelets slap the hull at rest; under way a bow wave throws spray, foam streams back and a wash trails the stern.",
  tags: ["water", "boat", "wake", "foam", "bow", "waterline", "loop"],
  size: [420, 44],
  origin: [80, 30],
  duration: 2,
  loop: true,
  fps: 30,
  bg: "ground",
  // w: the hull's length (x 0 to w, bow at the right); speed: 0 at rest .. 1 sailing right. The canvas fits w = 300.
  options: { palette: WATER, seed: 5, w: 300, speed: 0 },
};

const D = meta.duration, WASH = 70;

export function draw(p, t, o) {
  const C = fit(o.palette, 8), S = o.seed, w = o.w, sp = clamp(o.speed), ph = t / D, rest = 1 - sp;
  // the broken foam line hugging the waterline: clumps of every length that drift, swell, break up and re-form
  const R = 3.5, cr = R * Math.cos(TAU * ph), sr = R * Math.sin(TAU * ph);
  for (let x = 0; x < w; x++) {
    const vn = 0.75 * noise2(x * 0.085 + cr, sr, S) + 0.45 * noise2(x * 0.27 - cr, sr + 9, S + 3);
    const vs = 0.6 * Math.sin(TAU * (x / 23 + 2 * ph)) + 0.5 * Math.sin(TAU * (x / 9.7 + 3 * ph + 0.3)) + 0.3 * Math.sin(TAU * (x / 4.1 + 5 * ph));
    const v = rest * vn + sp * vs * 0.8;
    if (v > -0.3) p.dot(x, 0, v > 0.55 ? WHITE : v > 0.1 ? C[5] : C[4], 1);
    if (v > -0.05) p.dot(x, 1, v > 0.3 ? C[5] : C[4], 0.9);
    if (v > 0.3) p.dot(x, 2, C[3], 0.7);
    if (v > 0.1 && v < 0.3) p.dot(x, -1, C[4], 0.5);
  }
  // wavelets slapping the hull: little crests rising 1..3 px and falling back
  const n = Math.floor(w / 24);
  for (let i = 0; i < n; i++) {
    const x = Math.round(6 + i * (w - 12) / Math.max(1, n - 1) + 7 * Math.sin(i * 12.9)), k = (((ph * 1 + (i * 0.37) % 1) % 1) + 1) % 1, hh = Math.round(3 * Math.sin(Math.PI * k) * (0.4 + 0.6 * rest));
    for (let dx = -1; dx <= 1; dx++) {
      const c = hh - Math.abs(dx);
      for (let y = 0; y < c; y++) p.dot(x + dx, -y - 1, y === c - 1 && c > 2 ? WHITE : y === c - 1 ? C[6] : C[4], 0.6 + 0.4 * rest);
    }
  }
  // droplets thrown off the slapping crests
  cycle(t, D, 8, S, 0.5, (age, life, r) => {
    if (r.next() > rest) return;
    const x = r.range(6, w - 6), vx = r.range(-14, 14), vy = r.range(35, 60), y = -(vy * age - 0.5 * 220 * age * age) - 3;
    if (y <= 0) p.dot(x + vx * age, y, age < 0.15 ? WHITE : C[6], 1 - age / life);
  });
  // the bow wave at x = w: spray thrown forward and up, falling back
  cycle(t, D, 34, S + 9, 0.7, (age, life, r) => {
    if (r.next() > sp) return;
    const vx = r.range(18, 70), vy = r.range(55, 120), x = w + 2 + vx * age, y = -(vy * age - 0.5 * 360 * age * age) - 2;
    if (y > 1) return;
    const a = 1 - age / life;
    p.dot(x, y, age < 0.2 ? WHITE : r.next() > 0.5 ? C[6] : C[5], a);
    if (vy > 95 && age < 0.3) p.dot(x - 1, y + 1, C[5], a * 0.7);
  });
  if (sp > 0.05) for (let i = 0; i < 6; i++) p.dot(w - i + 1, -Math.round(((6 - i) * 0.5 * sp) * (0.7 + 0.3 * Math.sin(TAU * (ph * 2 + i / 5)))) , i < 2 ? WHITE : C[6], sp);
  // the wash trailing behind the stern, widening and fading
  const L = WASH * sp;
  for (let x = 0; x > -L; x--) {
    const d = -x / L, wid = 3 + 5 * d, fade = (1 - d) * sp;
    for (let y = 0; y < wid; y++) {
      const v = 0.5 * (Math.sin(TAU * (x / 8 + ph * 3 + y * 0.17)) + Math.sin(TAU * (x / 4.7 + ph * 5 - y * 0.23))) + 0.3 * Math.sin(TAU * (x / 13.3 + ph * 2 + y * 0.4));
      if (v > 0.1 + d * 0.8 + y * 0.12) p.dot(x, y, y < 1 ? WHITE : v > 0.7 ? C[6] : C[5], fade);
    }
  }
}
