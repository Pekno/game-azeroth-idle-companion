import { fit, burst, stream, smooth, seg, ease, sparkle, TAU, WHITE } from "../../core/index.js";
import { SCHOOL, floorRing, twinkle, envelope } from "./_lib.js";

const D = 1.4;

export const meta = {
  name: "Holy heal",
  desc: "A priest's heal landing: a soft gold light blooms on the body, a ring of light at the feet, two spirals of golden motes wind up round it to over the head, twinkles pop on the body and a last glint shines at the top.",
  tags: ["classic", "holy", "heal", "priest", "spiral", "character", "one-shot"],
  size: [64, 88],
  origin: [32, 76],
  duration: D,
  loop: false,
  fps: 30,
  bg: "ground",
  actor: 2,
  options: { palette: SCHOOL.holy, h: 28, seed: 2 },
};

// the motes: two spirals, each mote born on its own beat, climbing from the feet to over the head while it turns
function motes(p, t, C, h, S, back) {
  for (let j = 0; j < 2; j++)
    for (let i = 0; i < 11; i++) {
      const t0 = 0.04 + i * 0.045 + j * 0.02, life = 0.55, age = t - t0;
      if (age < 0 || age > life) continue;
      const q = age / life, rise = ease.outQuad(q);
      for (let k = 0; k < 3; k++) {
        const qq = Math.max(0, rise - k * 0.04), th = j * Math.PI + i * 0.55 + qq * TAU * 1.1, r = 9 - qq * 4;
        const x = Math.cos(th) * r, y = -qq * (h + 6) - 1;
        if (Math.sin(th) < 0 !== back) continue;
        const a = (1 - smooth(0.75, 1, q)) * (back ? 0.65 : 1);
        p.dot(x, y, k === 0 ? (back ? C[6] : WHITE) : k === 1 ? C[6] : C[5], a);
        if (k === 0) p.light(x, y, C[5], 0.4 * a);
      }
    }
}

export function drawBack(p, t, o) {
  const C = fit(o.palette, 8), h = o.h;
  const env = envelope(t, 0, D - 0.2, 0.08);
  p.glow(0, -2, 22, C[4], 0.35 * env);
  floorRing(p, 0, 0, 7 + 3 * smooth(0, 0.3, t), 0.3, (g) => (Math.sin(g * 3 + t * 6) > 0 ? C[6] : C[4]), env * 0.6, true);
  motes(p, t, C, h, o.seed, true);
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8), h = o.h;
  const env = envelope(t, 0, D - 0.2, 0.08);
  // the light on the body
  p.glow(0, -h * 0.5, 18, C[5], 0.45 * env);
  p.glow(0, -h * 0.5, 8, WHITE, 0.25 * envelope(t, 0, 0.5, 0.2));
  floorRing(p, 0, 0, 7 + 3 * smooth(0, 0.3, t), 0.3, (g) => (Math.sin(g * 3 + t * 6) > 0 ? WHITE : C[5]), env * 0.75, false);
  motes(p, t, C, h, o.seed, false);
  // twinkles popping on the body
  burst(7, o.seed + 4, (R) => {
    const t0 = R.range(0.15, 0.85), life = R.range(0.25, 0.4), q = (t - t0) / life;
    if (q < 0 || q > 1) return;
    twinkle(p, R.range(-7, 7), -R.range(h * 0.1, h * 0.95), 1 + 1.2 * Math.sin(q * Math.PI), C, Math.sin(q * Math.PI));
  });
  // a last glint over the head as the spirals arrive
  const g = seg(t, 0.55, 0.85);
  if (g > 0 && g < 1) sparkle(p, 0, -h - 6, 5 * Math.sin(g * Math.PI), C[6], C[5], 0.6);
  // sparks of light drifting down after
  stream(t, 0.6, D - 0.35, 12, o.seed + 7, (gg) => gg.range(0.35, 0.5), (age, life, R) => {
    const q = age / life;
    p.dot(R.range(-9, 9), -h - 4 + q * R.range(8, 16), R.chance(0.4) ? WHITE : C[6], Math.sin(q * Math.PI));
  });
}
