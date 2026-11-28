import { fit, burst, stream, fly, flyV, smooth, ease, mix, rng, TAU, WHITE } from "../../core/index.js";
import { ZAP, VIOLET, zigPath, inkZap, knot } from "./_zap.js";
import { starFlash } from "./_strikes.js";

// The shaman's lightning landing on a chest, read from the classic client's own impacts:
// `kind: "bolt"` is spells/lightningbolt_impact_chest.m2 (Lightning Bolt): a ball of crackle at the heart (zap1 sprites, 60 a second, each
// 5 px shrinking to 0.3 over 0.2 s, spat out at 40 px/s for 1.27 s), a cyan eight-rayed star flash (cyanstarflash, 26 px) fading over 1.6 s,
// and after it a drift of grey smoke (toonsmoke16_2, 25 a second, 4 to 8 px, rising at 5 px/s);
// `kind: "chain"` is chainlightning_impact_chest.m2 (Chain Lightning, on every body it hits): a far bigger star flash (star7b and star6,
// 4 yd across: 48 px), a burst of blue-white glow balls (blue_glow2, 55 a second for half a second, 100 px/s braking hard so they stop 20 px
// out, 5 px shrinking to 1, white fading to violet #b986f9), the crackle and the grey smoke;
// `kind: "shock"` is shock_impact_chest.m2 (Stormstrike): the same star flash and crackle, no glow balls and no smoke.
// On purpose: the client's models are 3.7 s long and most of that is the flash fading; here the star flash is shorter and thicker so it
// reads at the pace of a fight, the star is a third as wide for the chain (a 48 px star would cover three bodies), and the smoke is a faint wisp.

const D = { bolt: 1.5, chain: 1.5, shock: 1.1 };

export const meta = {
  name: "Lightning hit",
  desc: "A shaman's lightning landing on a chest: a star flash and a knot of crackle; the chain's hit blasts blue glow balls out, the bolt's leaves a wisp of smoke.",
  tags: ["classic", "lightning", "storm", "shaman", "impact", "hit", "lightning bolt", "chain lightning", "stormstrike", "one-shot"],
  size: [96, 84],
  origin: [48, 42],
  duration: 1.5,
  loop: false,
  fps: 30,
  bg: "dark",
  // kind: "bolt", "chain" or "shock"; size: scale of the flash
  options: { palette: ZAP, kind: "bolt", size: 1, seed: 4 },
};

export function draw(p, t, o) {
  const C = fit(o.palette, 8), S = o.seed, z = o.size, kind = o.kind, chain = kind === "chain", shock = kind === "shock";
  if (t >= D[kind]) return;

  // ---- the flash: a star that blooms and thins, the light it throws
  const big = chain ? 16 : shock ? 14 : 13, T = chain ? 0.42 : 0.48;
  const fa = Math.max(0, 1 - t / T);
  p.glow(0, 0, (chain ? 26 : 20) * z, C[3], 0.7 * Math.exp(-t * (chain ? 6 : 7)));
  p.glow(0, 0, 9 * z, C[6], 0.7 * Math.exp(-t * 12));
  if (fa > 0) {
    // the eight rays: four long ones and four shorter between them, the star7b look
    const arm = (2 + big * ease.outQuad(Math.min(1, t / 0.05)) * fa ** 0.6) * z;
    // the eight rays: the star flash the paladin's impacts share (_strikes.js), here in lightning's blues
    starFlash(p, 0, 0, arm, 0.95 * fa ** 0.5, C, 0.2);
    p.light(0, 0, C[4], 0.6 * fa);
  }
  if (t < 0.07) p.circle(0, 0, (3.5 * (1 - t / 0.07) + 1) * z, C[6]);
  if (t < 0.05) p.circle(0, 0, 1.5 * z, WHITE);

  // ---- the crackle: a knot at the heart while it lasts, re-rolled every other frame, and short zaps spat out of it
  const knotEnd = shock ? 0.4 : 0.8;
  if (t < knotEnd) knot(p, 0, 0, (chain ? 7 : 5.5) * z, Math.floor(t * 15), S, C, { n: chain ? 7 : 6, k: 1 - smooth(knotEnd * 0.5, knotEnd, t), glow: 0.2, heart: 0.6 });
  stream(t, 0, knotEnd, 60, S + 1, 0.2, (age, life, R) => {
    const q = age / life, a = R.range(0, TAU), d = 2 + 40 * age * R.range(0.6, 1.1), L = (chain ? 5 : 4.5) * (1 - q * 0.8) * z;
    const x = Math.cos(a) * d, y = Math.sin(a) * d * 0.9, tick = Math.floor(age * 30);
    const Rj = rng(S + 2, tick, Math.floor(R.range(0, 999)));
    inkZap(p, zigPath(Rj, x, y, x + Math.cos(a + R.range(-0.5, 0.5)) * L, y + Math.sin(a) * L, 0.9, 2), C, { k: (1 - q) * 0.95, w: 0.7, glow: 0.15 });
  });

  // ---- the chain's glow balls: blue-white, braking hard, going violet as they thin
  if (chain)
    burst(26, S + 3, (R) => {
      const t0 = R.range(0, 0.28), life = R.range(0.4, 0.58), age = t - t0;
      if (age < 0 || age > life) return;
      const q = age / life, a = R.range(0, TAU), sp = R.range(80, 120) * 0.9;
      const [x, y] = fly(0, 0, Math.cos(a) * sp, Math.sin(a) * sp * 0.9, age, 0, 4.35);
      const r = (3.4 - 2.2 * q) * z, c = mix(WHITE, VIOLET, smooth(0.25, 0.9, q));
      p.glow(x, y, r + 3, q < 0.6 ? C[4] : VIOLET, 0.6 * (1 - q));
      p.dot(Math.round(x), Math.round(y), c, 1 - q * q);
      if (r > 1.7) p.dot(Math.round(x) + 1, Math.round(y), c, 0.7 * (1 - q));
    });

  // ---- the smoke: a faint grey wisp rising off the chest after the flash (bolt and chain)
  if (!shock)
    stream(t, 0.3, 0.7, 12, S + 4, 0.7, (age, life, R) => {
      const q = age / life, x = R.range(-5, 5) + Math.sin(age * 3 + R.range(0, TAU)) * 1.5, y = -age * 9 - R.range(0, 5);
      p.disc(x, y, (2 + 4 * q) * z, mix(hexGrey(0.68), hexGrey(0.44), q), 0.13 * (1 - q) * Math.min(1, age * 8));
    });

  // ---- sparks thrown off the chest, falling
  burst(chain ? 12 : 8, S + 5, (R) => {
    const life = R.range(0.2, 0.4);
    if (t > life) return;
    const a = R.range(0, TAU), sp = R.range(50, 110), q = t / life;
    const [x, y] = fly(0, 0, Math.cos(a) * sp, Math.sin(a) * sp - 25, t, 380, 3), [vx, vy] = flyV(Math.cos(a) * sp, Math.sin(a) * sp - 25, t, 380, 3), v = Math.hypot(vx, vy) || 1, L = Math.min(3, v / 40);
    p.line(x, y, x - (vx / v) * L, y - (vy / v) * L, (w) => (w < 0.4 ? WHITE : C[5]), 1 - q * q);
    p.light(x, y, C[5], 0.3 * (1 - q));
  });
}

const hexGrey = (v) => ((255 << 24) | (Math.round(v * 255) << 16) | (Math.round(v * 255) << 8) | Math.round(v * 255)) >>> 0;
