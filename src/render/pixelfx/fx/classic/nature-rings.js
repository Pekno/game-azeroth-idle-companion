import { fit, stream, smooth, ease, TAU, WHITE, mix, hex } from "../../core/index.js";
import { tdot } from "./_lib.js";

// The spinning crescent rings of the classic client's nature wards, read from its own model (spells/natureresistance_impact_base.m2, one-shot on the
// target's feet: the shaman's Windfury Weapon and the Nature Resistance Totem's aura): a ring texture of two bright crescents (shockringcrescent)
// thrown out 8.9 times a second for 1.4 s, each living 1.77 s: it grows from 1.8 px across through 7.9 to 20.8 while it turns 8.2 rad/s (so the two
// crescents whirl), yellow #faf100 through green #27ba31 to #00e130, its alpha rising from 0.5 to 0.98 at mid-life and gone at the end.
// On purpose: a ring lives 1.2 s and they are thrown for 0.9 s, so a weapon's imbue is over in about two seconds instead of three; the rings are
// drawn on a slightly squashed ellipse (a body is tall, a ring round its middle would cut the ground).

const D = 2.1;
// the client's yellow to green, dark to bright
export const NATURE_RINGS = ["#04200a", "#0a4a14", "#139a2a", "#27ba31", "#00e130", "#7cf040", "#faf100", "#ffffff"];

export const meta = {
  name: "Nature rings",
  desc: "A nature ward on the feet: yellow-then-green rings, each two bright crescents whirling, are thrown out one after another and grow round the body.",
  tags: ["classic", "nature", "ring", "windfury", "windfury weapon", "nature resistance", "shaman", "character", "one-shot"],
  size: [64, 80],
  origin: [32, 56],
  duration: D,
  loop: false,
  fps: 30,
  bg: "ground",
  actor: 2,
  options: { palette: NATURE_RINGS, h: 28, seed: 7 },
};

// one ring of radius r at (0, cy): two bright crescents (the texture's) that whirl with `spin`, thin and faint between them; far half or near half
function ring(p, cy, r, sy, spin, c, a, back) {
  const n = Math.max(14, Math.ceil(r * TAU * 1.5));
  for (let i = 0; i < n; i++) {
    const g = (i / n) * TAU, y0 = Math.sin(g) * sy;
    if (y0 < 0 !== back) continue;
    // two crescents: bright where the angle is near the spin or its opposite
    const k = Math.cos(g - spin) ** 2, w = 0.25 + 0.75 * k * k;
    if (w < 0.32 && i % 2) continue;
    tdot(p, Math.cos(g) * r, cy + y0 * r, k > 0.85 ? mix(c, WHITE, 0.45) : c, a * w);
    // a second, fainter line inside the first once the ring is wide: the client's ring is a soft band, not a thread
    if (r > 5 && k > 0.5) tdot(p, Math.cos(g) * (r - 1), cy + y0 * (r - 1), c, a * w * 0.5);
  }
}

function rings(p, t, o, back) {
  const h = o.h, Y = hex("#faf100"), G = hex("#27ba31"), B = hex("#00e130");
  // 8.9 a second for 0.9 s (eight rings), each 1.2 s
  stream(t, 0, 0.9, 8.9, o.seed, 1.2, (age, life, R, i) => {
    const q = age / life, r = 1.2 + 9.5 * ease.outQuad(q), spin = age * 8.2 + R.range(0, TAU);
    const c = q < 0.3 ? mix(Y, G, q / 0.3) : mix(G, B, (q - 0.3) / 0.7), a = q < 0.5 ? 0.5 + 0.48 * (q / 0.5) : 0.98 * (1 - smooth(0.5, 1, q));
    ring(p, -h * 0.4 + 2 * (1 - q), r * 1.15, 0.62, spin, c, a, back);
    if (!back) p.light(0, -h * 0.4, c, 0.14 * a);
  });
}

export function drawBack(p, t, o) {
  const C = fit(o.palette, 8);
  p.glow(0, -2, 14, C[4], 0.22 * smooth(0, 0.15, t) * (1 - smooth(1.2, D - 0.1, t)));
  rings(p, t, o, true);
}

export function draw(p, t, o) {
  rings(p, t, o, false);
  // the first ring's flash
  if (t < 0.2) p.glow(0, -o.h * 0.4, 8, hex("#faf100"), 0.5 * (1 - t / 0.2));
}
