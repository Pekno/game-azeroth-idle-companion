import { fit, burst, fly, smooth, seg, ease, TAU, WHITE } from "../../core/index.js";
import { SCHOOL, floorRing, twinkle, tdot } from "./_lib.js";

const D = 0.7;

export const meta = {
  name: "Party heal",
  desc: "A group heal glowing on one member, short enough to play on every body at once: a bloom of light on the body, a quick ring at the feet, thin rays of light and motes climbing, a twinkle at the top.",
  tags: ["classic", "heal", "group", "prayer of healing", "tranquility", "holy nova", "character", "one-shot"],
  size: [56, 80],
  origin: [28, 66],
  duration: D,
  loop: false,
  fps: 30,
  bg: "ground",
  actor: 2,
  options: { palette: SCHOOL.holy, h: 28, seed: 8 },
};

export function drawBack(p, t, o) {
  const C = fit(o.palette, 8);
  const env = Math.exp(-t * 3.2) * smooth(0, 0.04, t);
  p.glow(0, -1, 17, C[4], 0.45 * env);
  const ru = seg(t, 0, 0.4);
  if (ru > 0 && ru < 1) floorRing(p, 0, 0, 4 + ease.outCubic(ru) * 8, 0.3, ru < 0.3 ? C[6] : C[5], 1 - ru, true);
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8), h = o.h;
  // the bloom: bright on the first frames, then it eases back
  const env = Math.exp(-t * 3.6) * smooth(0, 0.04, t);
  p.glow(0, -h * 0.5, 17, C[5], 0.6 * env);
  p.glow(0, -h * 0.5, 9, WHITE, 0.55 * Math.exp(-t * 11));
  const ru = seg(t, 0, 0.4);
  if (ru > 0 && ru < 1) floorRing(p, 0, 0, 4 + ease.outCubic(ru) * 8, 0.3, ru < 0.3 ? WHITE : C[6], 1 - ru, false);
  // thin rays climbing the body, each its own height and beat
  burst(10, o.seed, (R) => {
    const t0 = R.range(0.02, 0.2), life = R.range(0.26, 0.38), q = (t - t0) / life;
    if (q < 0 || q > 1) return;
    const x = R.range(-7, 7), L = R.range(5, 9), y = -2 - ease.outQuad(q) * h * R.range(0.8, 1.05), a = Math.sin(Math.min(1, q * 1.4) * Math.PI * 0.5) * (1 - smooth(0.6, 1, q));
    for (let i = 0; i < L; i++) tdot(p, x, y + i, i === 0 ? WHITE : i < 3 ? C[6] : C[5], a * (1 - i / L));
    p.light(x, y, C[5], 0.35 * a);
  });
  // motes thrown up off the shoulders, braking, then drifting
  burst(13, o.seed + 1, (R) => {
    const t0 = R.range(0.04, 0.22), life = R.range(0.3, 0.45), u = t - t0;
    if (u < 0 || u > life) return;
    const [x, y] = fly(R.range(-6, 6), -R.range(h * 0.3, h * 0.8), R.range(-8, 8), -R.range(30, 60), u, 0, 4), q = u / life;
    tdot(p, x, y, q < 0.3 ? WHITE : C[6], 1 - q * q);
    tdot(p, x, y + 1, C[5], (1 - q * q) * 0.8);
    tdot(p, x, y + 2, C[4], (1 - q * q) * 0.45);
    p.light(x, y, C[5], 0.3 * (1 - q));
  });
  const g = seg(t, 0.22, 0.6);
  if (g > 0 && g < 1) twinkle(p, 0, -h - 3, 1.3 * Math.sin(g * Math.PI), C, Math.sin(g * Math.PI) * 0.85);
  void TAU;
}
