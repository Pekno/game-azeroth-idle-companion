import { fit, burst, stream, smooth, seg, ease, TAU, WHITE } from "../../core/index.js";
import { SCHOOL, puff, tdot, envelope } from "./_lib.js";

const D = 0.85;

export const meta = {
  name: "Damage over time",
  desc: "A damage-over-time spell biting a body, lighter than a curse: a flare of the school's light on the chest, then kind 'shadow' seeps wisps of smoke up it, 'fire' licks small flames and 'poison' lifts green bubbles that pop.",
  tags: ["classic", "dot", "corruption", "pain", "immolate", "sting", "swarm", "character", "one-shot"],
  size: [56, 80],
  origin: [28, 66],
  duration: D,
  loop: false,
  fps: 30,
  bg: "ground",
  actor: 2,
  options: { palette: SCHOOL.shadow, h: 28, kind: "shadow", seed: 13 },
};

// a small flame: base (x, y), height f, width w, flickering with ph; hot at the bottom, dark red at the tip
export function flame(p, x, y, f, w, ph, C, a) {
  for (let j = 0; j < f; j++) {
    const u = j / f, half = w * Math.pow(1 - u, 0.8) * (0.8 + 0.2 * Math.sin(ph + j)), sway = Math.sin(ph * 1.3 + u * 3) * u * 1.4;
    const c = u < 0.2 ? C[7] : u < 0.45 ? C[6] : u < 0.7 ? C[5] : C[4];
    for (let dx = -Math.floor(half); dx <= Math.floor(half); dx++) {
      const e = half > 0 ? Math.abs(dx) / (half + 0.5) : 0;
      tdot(p, x + sway + dx, y - j, e > 0.7 ? (u < 0.5 ? C[4] : C[3]) : c, a * (1 - u * 0.35));
    }
  }
  p.glow(x, y - f * 0.4, 5 + f * 0.5, C[4], 0.4 * a);
}

// a bubble: a ring with a lit upper-left curl and a bright pip, its inside faintly filled
export function bubble(p, x, y, r, C, a) {
  p.circle(x, y, r, C[3], a * 0.35);
  p.ring(x, y, r, 1, C[5], a);
  tdot(p, x - r * 0.45, y - r * 0.5, WHITE, a);
  if (r > 2.2) tdot(p, x - r * 0.1, y - r * 0.7, C[7], a * 0.8);
  p.light(x, y, C[5], 0.3 * a);
}

function wisps(p, t, o, C, h) {
  stream(t, 0.05, D - 0.55, 22, o.seed, (g) => g.range(0.4, 0.55), (age, life, R) => {
    const q = age / life, x0 = R.range(-6, 6), y0 = -R.range(h * 0.15, h * 0.75);
    const x = x0 + Math.sin(q * 6 + R.range(0, TAU)) * 2.2, y = y0 - q * R.range(9, 15);
    puff(p, x, y, 1.2 + q * 2.2, q < 0.4 ? C[5] : C[4], q < 0.5 ? C[6] : C[5], Math.sin(q * Math.PI) * 0.8);
    if (q < 0.7) tdot(p, x, y - 1, C[7], Math.sin(q * Math.PI) * 0.8);
  });
}

function flames(p, t, o, C, h) {
  for (let i = 0; i < 4; i++) {
    const t0 = 0.05 + i * 0.1, life = 0.38 + (i % 2) * 0.06, q = (t - t0) / life;
    if (q < 0 || q > 1) continue;
    const x = (i - 1.5) * 4.5 + Math.sin(i * 2.7) * 1.5, y = -h * (0.25 + 0.17 * ((i * 3) % 4)), k = Math.sin(Math.min(1, q) * Math.PI) ** 0.6;
    flame(p, x, y, Math.round(2 + 5 * k), 1 + 1.6 * k, t * 40 + i * 2, C, Math.min(1, k * 2));
  }
  // embers lifting off
  stream(t, 0.1, D - 0.5, 12, o.seed, (g) => g.range(0.3, 0.45), (age, life, R) => {
    const q = age / life, x = R.range(-6, 6) + Math.sin(q * 7 + R.range(0, TAU)), y = -R.range(0.2, 0.7) * h - q * R.range(8, 14);
    tdot(p, x, y, q < 0.4 ? C[6] : C[4], Math.sin(q * Math.PI));
    p.light(x, y, C[5], 0.3 * Math.sin(q * Math.PI));
  });
}

function bubbles(p, t, o, C, h) {
  stream(t, 0.06, D - 0.5, 13, o.seed, (g) => g.range(0.35, 0.5), (age, life, R) => {
    const q = age / life, r = R.range(1.4, 2.8), x = R.range(-6, 6) + Math.sin(q * 7 + R.range(0, TAU)) * 1.4, y = -R.range(0.15, 0.6) * h - ease.outQuad(q) * R.range(8, 16);
    if (q > 0.88) {
      // it pops: four specks
      const u = (q - 0.88) / 0.12;
      for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) tdot(p, x + dx * (r + u * 2), y + dy * (r + u * 2), C[6], 1 - u);
      return;
    }
    bubble(p, x, y, r, C, Math.min(1, q * 6));
  });
}

export function drawBack(p, t, o) {
  const C = fit(o.palette, 8), h = o.h;
  if (o.kind === "shadow") wisps(p, t, o, C, h);
  // the pool on the floor under it
  p.glow(0, -1, 13, C[3], 0.28 * envelope(t, 0, D - 0.05, 0.12));
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8), h = o.h, cy = -h * 0.55;
  // the bite: a flare on the chest, a hot knot for a frame or two
  p.glow(0, cy, 17, C[4], 0.75 * Math.exp(-t * 7));
  if (t < 0.07) {
    p.circle(0, cy, 1.5 * (1 - t / 0.07) + 0.6, C[6]);
    p.px(0, cy, WHITE);
  }
  // a lingering stain of light on the body
  p.glow(0, cy, 12, C[4], 0.2 * smooth(0.05, 0.2, t) * (1 - smooth(0.5, D - 0.05, t)));
  const ru = seg(t, 0, 0.35);
  if (ru > 0 && ru < 1) p.ring(0, cy, 3 + ru * 6, 1, C[6], 1 - ru);
  if (o.kind === "fire") flames(p, t, o, C, h);
  else if (o.kind === "poison") bubbles(p, t, o, C, h);
  else {
    // shadow: motes shed up with the wisps
    burst(6, o.seed + 3, (R) => {
      const t0 = R.range(0.05, 0.4), life = R.range(0.3, 0.45), q = (t - t0) / life;
      if (q < 0 || q > 1) return;
      const x = R.range(-6, 6), y = -R.range(0.2, 0.8) * h - q * 12;
      tdot(p, x, y, q < 0.4 ? C[7] : C[6], Math.sin(q * Math.PI));
      p.light(x, y, C[5], 0.3 * Math.sin(q * Math.PI));
    });
  }
}
