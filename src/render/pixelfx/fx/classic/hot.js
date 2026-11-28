import { fit, stream, burst, smooth, seg, ease, TAU, WHITE } from "../../core/index.js";
import { SCHOOL, envelope, twinkle } from "./_lib.js";
import { bodyRing, leaflet, riseMote } from "./_auras.js";

const D = 1.1;

export const meta = {
  name: "Heal over time",
  desc: "A heal over time taking hold of an ally: a thin ring of light opens at the feet, soft motes (or leaflets with kind 'leaf') drift up round the body in a lazy wave, a gentle glow settles on the chest and a last glint winks over the head. Subtler than the direct heal.",
  tags: ["classic", "heal", "hot", "renew", "rejuvenation", "regrowth", "character", "one-shot"],
  size: [56, 80],
  origin: [28, 66],
  duration: D,
  loop: false,
  fps: 30,
  bg: "ground",
  actor: 2,
  options: { palette: SCHOOL.holy, h: 28, kind: "mote", seed: 3 },
};

// the drifting things: each born on its own beat low on the body, rising in a slow wave to over the shoulder
function drift(p, t, o, C, back) {
  const h = o.h, leaf = o.kind === "leaf";
  stream(t, 0.03, 0.46, leaf ? 16 : 26, o.seed, (g) => g.range(0.45, 0.6), (age, life, R) => {
    const q = age / life, x0 = R.range(-8, 8), ph = R.range(0, TAU), x = x0 + Math.sin(q * 4.2 + ph) * 2.4;
    const y = -2 - ease.outQuad(q) * R.range(0.7, 1.0) * (h + 2);
    const far = R.chance(0.4);
    if (far !== back) return;
    const a = Math.min(1, q * 7) * (1 - smooth(0.7, 1, q)) * (back ? 0.6 : 1);
    if (leaf) leaflet(p, x, y, -0.9 + Math.sin(q * 5 + ph) * 0.8, R.chance(0.35) ? 7 : 6, C, a, q * 5 + ph);
    else riseMote(p, x, y, C, a, R.chance(0.2));
  });
}

export function drawBack(p, t, o) {
  const C = fit(o.palette, 8), h = o.h;
  const env = envelope(t, 0, D - 0.1, 0.12);
  p.glow(0, -1, 15, C[4], 0.28 * env);
  const ru = smooth(0, 0.35, t);
  bodyRing(p, 0, 0, 5 + 5 * ease.outQuad(ru), 0.3, (g) => (Math.sin(g * 3 + t * 5) > 0.2 ? C[6] : C[4]), env * 0.65, true);
  drift(p, t, o, C, true);
  void h;
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8), h = o.h;
  const env = envelope(t, 0, D - 0.1, 0.12);
  // the glow on the chest: it comes up quickly and settles, a slow breath
  const settle = smooth(0, 0.25, t) * (1 - smooth(0.55, D - 0.05, t));
  p.glow(0, -h * 0.5, 17, C[5], 0.42 * settle * (0.9 + 0.1 * Math.sin(t * 12)));
  p.glow(0, -h * 0.5, 10, C[6], 0.2 * envelope(t, 0, 0.4, 0.25));
  const ru = smooth(0, 0.35, t);
  bodyRing(p, 0, 0, 5 + 5 * ease.outQuad(ru), 0.3, (g) => (Math.sin(g * 3 + t * 5) > 0.2 ? WHITE : C[5]), env * 0.8, false);
  // the second, fainter ring: the heal ticks
  const r2 = seg(t, 0.35, 0.8);
  if (r2 > 0 && r2 < 1) bodyRing(p, 0, 0, 4 + 6 * ease.outQuad(r2), 0.3, C[5], (1 - r2) * 0.55, false);
  drift(p, t, o, C, false);
  // a few twinkles on the body as it takes
  burst(3, o.seed + 4, (R) => {
    const t0 = R.range(0.2, 0.65), life = R.range(0.22, 0.32), q = (t - t0) / life;
    if (q < 0 || q > 1) return;
    twinkle(p, R.range(-6, 6), -R.range(h * 0.2, h * 0.85), 1 + 0.6 * Math.sin(q * Math.PI), C, Math.sin(q * Math.PI) * 0.8);
  });
  // a last glint over the head
  const g = seg(t, 0.62, 0.95);
  if (g > 0 && g < 1) twinkle(p, 1, -h - 4, 1.5 * Math.sin(g * Math.PI), C, Math.sin(g * Math.PI) * 0.7);
}
