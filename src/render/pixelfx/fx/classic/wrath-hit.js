import { fit, burst, TAU, WHITE, mix, hex, ease } from "../../core/index.js";
import { tdot } from "./_lib.js";
import { WRATH, zap, starflash } from "./_balance.js";

// Wrath landing, read from the classic client's own impact (spells/wrath_impact_chest.m2, on the chest, played on the target): a
// starflash of yellow-green light (starflashgrnyellow, a mesh) flaring and fading in about 1.7 s, and for 1.27 s a sixty-a-second spray
// of small lightning squiggles (lightning_green, 5 px shrinking to nothing, 0.2 s each, thrown out at 40 px/s in every direction,
// twinkling), seven short bolts flickering round the heart on the model's bones; then, from 1.4 s, a grey toon smoke (toonsmoke16_2,
// 4 to 8 px) puffing off the chest for a second. Changes on purpose: the smoke starts sooner (0.55 s) and is thinner.

const D = 2.1;

export const meta = {
  name: "Wrath hit",
  desc: "Wrath landing on a body: a yellow-green starflash, a spray of lightning squiggles thrown out all round, short bolts crackling at the heart, then a thin grey smoke puffing off it.",
  tags: ["classic", "nature", "wrath", "druid", "impact", "hit", "lightning", "one-shot"],
  size: [72, 64],
  origin: [36, 36],
  duration: D,
  loop: false,
  fps: 30,
  bg: "dark",
  options: { palette: WRATH, size: 1, seed: 9 },
};

const SMOKE = ["#f0ece4", "#b4b0a8", "#7a7670"].map(hex);
const smokeCol = (q) => (q < 0.5 ? mix(SMOKE[0], SMOKE[1], q * 2) : mix(SMOKE[1], SMOKE[2], (q - 0.5) * 2));

export function draw(p, t, o) {
  const C = fit(o.palette, 8), S = o.seed, z = o.size;

  // the starflash: bright at once, turning a little, gone by 1.7 s; a pool of light under it
  const fl = t < 0.06 ? t / 0.06 : Math.max(0, 1 - (t - 0.06) / 1.5) ** 1.5;
  if (fl > 0.02) starflash(p, 0, 0, (4 + 9 * fl) * z, C, Math.min(1, fl * 1.3), t * 1.2);
  p.glow(0, 0, 20 * z, C[3], 0.55 * fl);

  // the squiggles: lightning bits thrown out all round, each a small three-point bolt that shrinks as it flies, 60 a second for 1.27 s
  burst(60, S, (R, i) => {
    const t0 = (i / 60) * 1.27, life = 0.2 + R.range(-0.03, 0.04);
    if (t < t0 || t > t0 + life) return;
    const u = t - t0, q = u / life, a = R.range(0, TAU), sp = R.range(26, 54) * z, d0 = 2 + sp * u, d1 = d0 + (5 * (1 - q) + 1.5) * z;
    const ca = Math.cos(a), sa = Math.sin(a), tw = Math.sin(u * 60 + i) > -0.3 ? 1 : 0.4;
    zap(p, ca * d0, sa * d0, ca * d1, sa * d1, S + i, t, { n: 2, jag: 1.4, c: q < 0.25 ? C[6] : C[5], core: q < 0.5 ? C[6] : C[5], a: (1 - q * q) * tw, glow: 0.2 });
  });

  // the seven bolts at the heart, flickering while the spray lasts
  if (t < 1.27 && Math.floor(t * 14) % 3 !== 2) {
    const k = Math.floor(t * 14), fade = 1 - t / 1.4;
    for (let i = 0; i < 7; i++) {
      const a = (((i * 0.8 + k * 1.7) % 7) / 7) * TAU, r1 = (5 + (i % 3) * 2) * z;
      zap(p, Math.cos(a) * 1.5, Math.sin(a) * 1.5, Math.cos(a) * r1, Math.sin(a) * r1, S + 50 + i, t, { n: 3, jag: 1.5, c: C[5], a: 0.9 * fade, pin: false });
    }
  }

  // the smoke: a thin grey puff off the chest, swelling and rising, from 0.55 s
  burst(16, S + 2, (R, i) => {
    const t0 = 0.55 + (i / 16) * 0.7, life = 0.8;
    if (t < t0 || t > t0 + life) return;
    const u = t - t0, q = u / life, x = R.range(-4, 4) + Math.sin(u * 4 + i) * 1.5, y = -u * 9 - 3;
    p.disc(x, y, (1.8 + 3 * ease.outQuad(q)) * z, smokeCol(q), 0.17 * Math.sin(Math.min(1, q * 1.2) * Math.PI));
  });
}
