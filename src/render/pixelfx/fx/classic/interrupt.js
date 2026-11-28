import { fit, burst, fly, seg, ease, TAU, WHITE } from "../../core/index.js";
import { STEEL, ray, diamond } from "./_blows.js";
import { tdot } from "./_lib.js";

export const meta = {
  name: "Interrupt",
  desc: "An interrupt landing on a caster: a sharp white star snaps open over the head, a thin cutting line across it, a ring and motes in the palette, gone in a third of a second.",
  tags: ["classic", "interrupt", "kick", "pummel", "shield bash", "earth shock", "silence", "star", "flash", "one-shot"],
  size: [48, 56],
  origin: [24, 46],
  duration: 0.36,
  loop: false,
  fps: 30,
  bg: "ground",
  // h: the body's height (feet at the origin); palette: white steel by default, an interrupt with a school tints its rim
  options: { palette: STEEL, h: 28, seed: 2 },
};

export function draw(p, t, o) {
  const C = fit(o.palette, 8), h = o.h, cy = -h - 1, S = o.seed;
  const f = t / 0.033;
  // the star: long vertical and horizontal rays round a white diamond, snapping open then thinning out
  const k = f < 1 ? 1 : f < 2 ? 0.85 : f < 3.2 ? 0.55 : 0;
  if (k > 0) {
    const w = f < 1 ? 1.5 : f < 2 ? 1 : 0.5;
    ray(p, 0, cy, -Math.PI / 2, 10 * k + 2, w, C);
    ray(p, 0, cy, Math.PI / 2, 5 * k + 1, w, C);
    ray(p, 0, cy, 0, 11 * k + 2, w, C);
    ray(p, 0, cy, Math.PI, 11 * k + 2, w, C);
    if (f < 2) for (const a of [-Math.PI / 4, -3 * Math.PI / 4, Math.PI / 4, 3 * Math.PI / 4]) ray(p, 0, cy, a, 4, 0.6, C);
    diamond(p, 0, cy, f < 1 ? 2 : 1, C);
  }
  // the cut: a thin line across it, drawn out from the middle and fading
  const u = seg(t, 0.02, 0.2);
  if (u > 0 && u < 1) {
    const L = 16 * ease.outCubic(u);
    for (let d = 0; d <= L; d++) {
      const a = (1 - u) * (1 - d / 20);
      tdot(p, d, cy + 0.5, d < 3 ? WHITE : C[6], a);
      tdot(p, -d, cy + 0.5, d < 3 ? WHITE : C[6], a);
    }
  }
  // the ring running out over the head
  const r = seg(t, 0.03, 0.14);
  if (r > 0 && r < 1) {
    const rr = 3 + ease.outQuad(r) * 10, n = Math.ceil(rr * TAU * 1.4);
    for (let i = 0; i < n; i++) tdot(p, Math.cos((i / n) * TAU) * rr, cy + Math.sin((i / n) * TAU) * rr * 0.75, r < 0.35 ? C[6] : C[4], (1 - r) * 0.7);
  }
  p.glow(0, cy, 16, C[5], 0.6 * Math.exp(-t / 0.06));
  p.glow(0, cy, 6, WHITE, 0.3 * Math.exp(-t / 0.035));
  // motes thrown off, falling
  burst(7, S, (R) => {
    const life = R.range(0.14, 0.3);
    if (t > life) return;
    const a = R.range(0, TAU), sp = R.range(30, 80), [x, y] = fly(0, cy, Math.cos(a) * sp, Math.sin(a) * sp * 0.8, t, 160, 2.5), q = t / life;
    p.dot(x, y, q < 0.4 ? WHITE : C[6], 1 - q * q);
    p.light(x, y, C[5], 0.3 * (1 - q));
  });
}
