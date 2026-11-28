import { fit, burst, stream, fly, ease, smooth, seg, sparkle, TAU, WHITE } from "../../core/index.js";
import { SCHOOL, floorRing, twinkle } from "./_lib.js";

const D = 1.3, APPEAR = 0.16, HIT = 0.26;

export const meta = {
  name: "Judgement",
  desc: "A paladin's Judgement: a hammer of golden light forms over the target, slams down onto it in a white flash, rings of light run out over the floor, the hammer breaks into shards and golden twinkles rise off the body.",
  tags: ["classic", "holy", "judgement", "paladin", "strike", "hammer", "one-shot"],
  size: [80, 100],
  origin: [40, 84],
  duration: D,
  loop: false,
  fps: 30,
  bg: "ground",
  actor: 2,
  options: { palette: SCHOOL.holy, h: 28, seed: 5, hammer: true },
};

// the hammer of light, head down, its striking face at (0, 0): r rim, b body, w white heart
const HAMMER = [
  "....rrr....",
  "....rbr....",
  ".....r.....",
  ".....b.....",
  ".....b.....",
  ".....b.....",
  ".....b.....",
  ".....b.....",
  "rrrrrrrrrrr",
  "rbbbbwbbbbr",
  "rbwwwwwwwbr",
  "rbbbbwbbbbr",
  "rrrrrrrrrrr",
];

function hammer(p, C, x, y, a, white) {
  const W = HAMMER[0].length, H = HAMMER.length;
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++) {
      const ch = HAMMER[j][i];
      if (ch === ".") continue;
      const c = white ? WHITE : ch === "r" ? C[5] : ch === "b" ? C[6] : WHITE;
      p.dot(x + i - 5, y + j - H + 1, c, a);
    }
  p.glow(x, y - 3, 12, C[5], 0.45 * a);
}

export function drawBack(p, t, o) {
  const C = fit(o.palette, 8);
  const ru = seg(t, HIT, HIT + 0.45);
  if (ru > 0 && ru < 1) {
    floorRing(p, 0, 0, 5 + ease.outCubic(ru) * 20, 0.28, ru < 0.3 ? WHITE : C[6], 1 - ru, true);
    floorRing(p, 0, 0, 3 + ease.outCubic(ru) * 11, 0.28, C[5], (1 - ru) * 0.8, true);
  }
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8), h = o.h, top = -h - 14, strikeY = -h * 0.62;
  // the hammer: it forms over the target, hangs a beat, then slams down (hammer: false keeps the light and drops the hammer: Smite, Holy Shock)
  if (t < HIT + 0.04) {
    const a = smooth(0, APPEAR, t), drop = ease.inQuad(seg(t, APPEAR, HIT));
    const y = top + (strikeY - top) * drop;
    if (o.hammer !== false) {
      // the air it cuts: streaks above it as it falls
      if (drop > 0) for (const sx of [-3, 0, 3]) p.line(sx, y - 12 - drop * 10, sx, y - 10, sx ? C[5] : C[6], 0.6 * drop);
      hammer(p, C, 0, y, a, t >= HIT);
    }
    // light gathering into it as it forms
    if (t < APPEAR)
      burst(7, o.seed, (R) => {
        const a0 = R.range(0, TAU), d = 14 * (1 - t / APPEAR);
        p.dot(Math.cos(a0) * d, top - 4 + Math.sin(a0) * d * 0.7, C[6], t / APPEAR);
      });
  }
  if (t >= HIT) {
    const u = t - HIT;
    // the blow: a white flash on the body and a column of light, a star on the struck spot
    p.glow(0, strikeY, 30, C[5], 1.1 * Math.exp(-u * 7));
    p.glow(0, -h * 0.5, 16, WHITE, 0.6 * Math.exp(-u * 14));
    if (u < 0.12) sparkle(p, 0, strikeY, 9 * (1 - u / 0.12), C[6], C[5], 0.7);
    if (u < 0.16) {
      const k = 1 - u / 0.16;
      p.glowLine(0, strikeY - 30, 0, 0, 5, C[6], 0.6 * k);
      p.line(0, strikeY - 26 * k, 0, 0, WHITE, k);
    }
    // the hammer breaks into shards of light thrown out and falling
    burst(16, o.seed + 1, (R) => {
      const life = R.range(0.3, 0.6);
      if (u > life) return;
      const a = R.range(-Math.PI, 0) + R.range(-0.4, 0.4), sp = R.range(50, 110);
      const [x, y] = fly(R.range(-4, 4), strikeY - R.range(0, 4), Math.cos(a) * sp, Math.sin(a) * sp, u, 260, 3);
      const q = u / life;
      p.dot(x, y, q < 0.3 ? WHITE : C[6], 1 - q * q);
      if (q < 0.5) p.dot(x, y + 1, C[5], 1 - q * 2);
      p.light(x, y, C[5], 0.35 * (1 - q));
    });
    // the rings, near half
    const ru = seg(t, HIT, HIT + 0.45);
    if (ru > 0 && ru < 1) {
      floorRing(p, 0, 0, 5 + ease.outCubic(ru) * 20, 0.28, ru < 0.3 ? WHITE : C[6], 1 - ru, false);
      floorRing(p, 0, 0, 3 + ease.outCubic(ru) * 11, 0.28, C[5], (1 - ru) * 0.8, false);
      p.glow(0, 0, 18, C[4], 0.4 * (1 - ru));
    }
    // golden twinkles rising off the body
    stream(t, HIT + 0.08, D - 0.45, 10, o.seed + 2, (g) => g.range(0.3, 0.5), (age, life, R) => {
      const q = age / life;
      twinkle(p, R.range(-8, 8), -R.range(h * 0.15, h * 0.95) - q * 6, 1.5 * Math.sin(q * Math.PI), C, Math.sin(q * Math.PI));
    });
  }
}
