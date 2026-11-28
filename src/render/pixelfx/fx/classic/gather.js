import { burst, seg, smooth, ease, TAU, WHITE, fit } from "../../core/index.js";
import { floorRing, twinkle, tdot } from "./_lib.js";
import { leaflet, riseMote } from "./_auras.js";

const D = 0.9, G = 150;

export const meta = {
  name: "Gather",
  desc: "Something picked off the ground (an herb, ore): a white pluck, a puff of dust, leaflets (or stone chips with `chips`) flung up to tumble and fall, glints, motes lifting away.",
  tags: ["classic", "gather", "herb", "herbalism", "mining", "pickup", "collect", "one-shot"],
  size: [56, 48],
  origin: [28, 38],
  duration: D,
  loop: false,
  fps: 30,
  bg: "ground",
  options: { palette: ["#08200c", "#103a14", "#1d5e1e", "#33882a", "#58b23a", "#94dc5a", "#d2f6a0", "#ffffff"], h: 12, chips: false, seed: 5 },
};

// one bit flung from the node: where it is at age `a` (s), up and out, then falling to the floor, where it rests
function flung(r, h, a) {
  const ang = -Math.PI / 2 + r.range(-1.15, 1.15), sp = r.range(38, 70);
  const vx = Math.cos(ang) * sp, vy = Math.sin(ang) * sp;
  const x0 = r.range(-2, 2), y0 = -h * r.range(0.35, 0.7);
  const x = x0 + vx * a * Math.max(0.35, 1 - a * 0.9), y = Math.min(r.range(-1, 1), y0 + vy * a + 0.5 * G * a * a);
  return [x, y];
}

// a stone chip: a lit top-left pixel over a darker one
function chip(p, x, y, C, a, big) {
  tdot(p, x, y, C[6], a);
  tdot(p, x + 1, y + 1, C[3], a);
  if (big) {
    tdot(p, x + 1, y, C[5], a);
    tdot(p, x, y + 1, C[4], a);
  }
  p.light(x, y, C[5], 0.2 * a);
}

export function drawBack(p, t, o) {
  const C = fit(o.palette, 8);
  const ru = seg(t, 0, 0.35);
  if (ru > 0 && ru < 1) floorRing(p, 0, 0, 3 + ease.outCubic(ru) * 8, 0.3, C[4], (1 - ru) * 0.35, true);
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8), h = o.h, cy = -h * 0.5;
  // the pluck: a white heart and a short cross, gone in a few frames
  if (t < 0.12) {
    const k = 1 - t / 0.12;
    p.glow(0, cy, 12, C[5], 0.7 * k);
    p.glow(0, cy, 5, WHITE, 0.8 * k);
    if (t < 0.05) p.circle(0, cy, 1.5, WHITE);
    const L = Math.round(2 + 4 * k);
    for (let i = 1; i <= L; i++) {
      const c = i < 2 ? WHITE : C[6];
      tdot(p, -i, cy, c, k);
      tdot(p, i, cy, c, k);
      tdot(p, 0, cy - i, c, k * 0.8);
    }
  }
  // the dust it stirs: the near half of the ring on the floor
  const ru = seg(t, 0, 0.35);
  if (ru > 0 && ru < 1) floorRing(p, 0, 0, 3 + ease.outCubic(ru) * 8, 0.3, ru < 0.15 ? C[6] : C[5], (1 - ru) * 0.55, false);
  // a little dust kicked up at its foot, swelling and thinning
  burst(3, o.seed + 4, (r, i) => {
    const u = seg(t, 0.02, r.range(0.4, 0.55));
    if (u <= 0 || u >= 1) return;
    const x = (i - 1) * r.range(3, 5), y = -1 - ease.outCubic(u) * 2;
    p.disc(x, y, 1.5 + ease.outCubic(u) * 2.5, (d) => (d < 0.4 ? C[5] : C[3]), 0.35 * (1 - u));
  });
  // the bits flung up: they tumble, fall, rest a moment and fade
  burst(o.chips ? 7 : 6, o.seed + 1, (r, i) => {
    const delay = r.range(0, 0.06), life = r.range(0.6, 0.8), a = t - delay;
    if (a <= 0 || a >= life) return;
    const [x, y] = flung(r, h, a), fade = 1 - smooth(life * 0.6, life, a);
    if (o.chips) chip(p, x, y, C, fade, i % 2 === 0);
    else leaflet(p, x, y, r.range(0, TAU) + a * r.range(-9, 9), r.range(2.5, 4), C, fade, a * r.range(8, 16));
  });
  // glints winking on the spot as it is taken
  burst(3, o.seed + 2, (r) => {
    const at = r.range(0.06, 0.4), a = t - at, life = 0.28;
    if (a <= 0 || a >= life) return;
    const k = Math.sin((a / life) * Math.PI);
    twinkle(p, Math.round(r.range(-6, 6)), Math.round(-h * r.range(0.2, 0.95)), 1 + (k > 0.7 ? 1 : 0), C, k);
  });
  // motes lifting away, slowing and thinning
  burst(5, o.seed + 3, (r, i) => {
    const at = r.range(0.04, 0.3), a = t - at, life = r.range(0.4, 0.55);
    if (a <= 0 || a >= life) return;
    const q = a / life;
    riseMote(p, Math.round(r.range(-5, 5) + Math.sin(q * 5 + i) * 1.5), Math.round(cy - ease.outCubic(q) * r.range(12, 20)), C, Math.sin(q * Math.PI) * 0.9, i === 0);
  });
  p.glow(0, cy, 14, C[4], 0.25 * (1 - smooth(0, 0.5, t)));
}
