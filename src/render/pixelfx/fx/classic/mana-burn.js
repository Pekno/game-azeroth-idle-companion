import { fit, burst, mix, TAU, WHITE } from "../../core/index.js";
import { tdot, puff } from "./_lib.js";
import { FLAME_VIOLET, SMOKE_VIOLET, lerp3, tongue } from "./_priest-shadow.js";

// Mana Burn's landing, read from the classic client's own impact (spells/manaburn_chest.m2, on the target's chest, two seconds): the
// same three emitters as Mind Blast's head fire (shadowburn.js) at twice the strength, set on a chest: a column of purple flame licks
// (flamelick_purple, a flipbook: #4f37ff at the root, #7e37ff, pink #d200ff at the tips) fed from nothing to 150 a second in a fifth of
// a second, held to 1.4 s and cut by 2 s, born in a patch 2.7 px wide and 5 high and lifted by a quick upward pull (25 px/s2) that
// shrinks each from 5 px to a point as it climbs, its spread 35 degrees (Mind Blast's is 70, its rate half); a scatter of violet lava
// lumps (lavalump2: #9600ff to blue, 2.5 a second, 2.25 s each) twinkling and rising slowly; and a thin violet smoke (toonsmoke16: #3c00ff
// over #3a2354, thinning to #b4a2c0) swelling from 3 to 12 px and rising. It is a tall narrow fire standing on the chest, not
// Shadowburn's head on fire.
// On purpose: the flames are about one and a half times the client's size, the column climbs to 18 px (the client's 12), the
// whole is run a little shorter (the fire cut at 1.8 s, the smoke done by 3.2 s) so that it ends with the hit.

const D = 3.3;
const FIRE_ON = [0, 0.2, 1.3, 1.8]; // rate keys: nothing, full, full, nothing

export const meta = {
  name: "Mana Burn (hit)",
  desc: "A column of blue-violet flame licks rising off the chest, pink at the tips, with twinkling lumps and a thin violet smoke swelling above. Tall and narrow.",
  tags: ["classic", "shadow", "priest", "mana burn", "impact", "hit", "burn", "chest", "flames", "one-shot"],
  size: [48, 64],
  origin: [24, 42],
  duration: D,
  loop: false,
  fps: 30,
  bg: "dark",
  // palette: the violet's, dark to bright; reach: how high the flames climb (px); size: the flames' scale
  options: { palette: FLAME_VIOLET, reach: 20, size: 1, seed: 8 },
};

/** The flame emitter's rate, 0..1, over time: the client's keys 0, 150, 150, 0 at 0, 0.2, 1.3, 1.8 s. */
const rate = (t) => {
  const [a, b, c, d] = FIRE_ON;
  return t < a || t > d ? 0 : t < b ? (t - a) / (b - a) : t < c ? 1 : 1 - (t - c) / (d - c);
};

export function draw(p, t, o) {
  const C = fit(o.palette, 8), S = o.seed, s = o.size, H = o.reach;
  const fire = rate(t);

  // the flash as it takes hold (a quick violet pop on the chest) and the pool of violet light under the fire
  if (t < 0.22) {
    const u = Math.sin((t / 0.22) * Math.PI);
    p.glow(0, 0, 13 * s, C[5], 0.5 * u);
    p.circle(0, 0, (0.5 + 2.2 * u) * s, mix(C[6], WHITE, 0.4), u);
  }
  p.glow(0, -3, 12 * s, C[3], 0.3 * fire);
  p.glow(0, -6, 6 * s, C[5], 0.2 * fire);

  // the flame licks: born in a narrow patch on the chest, pulled up quickly, shrinking as they climb, blue-violet then violet then pink
  burst(38, S, (R) => {
    const t0 = R.range(0, FIRE_ON[3]), life = R.range(0.8, 1.0);
    if (R.next() > rate(t0)) return;
    const u = t - t0;
    if (u < 0 || u > life) return;
    const q = u / life, ux = R.range(-1, 1);
    const x = ux * 3.2 * s + Math.sin(u * 9 + R.range(0, TAU)) * 0.8 * q, y = R.range(-1.5, 2.5) * s - H * s * (0.35 * q + 0.65 * q * q);
    // the flipbook's flame grows to 5 px then dies to a point
    const w = (0.6 + 2.2 * Math.sin(Math.min(1, q * 1.25) * Math.PI) ** 0.7) * s * (1 - q * 0.35);
    const ht = (3 + 8 * Math.sin(Math.min(1, q * 1.15) * Math.PI) ** 0.6) * s;
    const a = Math.min(1, (1 - q) * 2.4) * Math.min(1, q * 8 + 0.35);
    tongue(p, x, y + ht * 0.5, w, ht, ux * 1.4 * q, q, a * 0.95, C);
    if (q < 0.6) p.light(x, y, C[4], 0.12 * a * fire);
  });

  // the lava lumps: small twinkling violet points rising and drifting, slow
  burst(11, S + 1, (R) => {
    const t0 = R.range(0.2, 1.8), life = R.range(1.3, 1.7), u = t - t0;
    if (u < 0 || u > life) return;
    const q = u / life, x = R.range(-5, 5) * s + Math.sin(u * 4 + R.range(0, TAU)) * 1.2 + R.range(-1, 1) * u * 2.5, y = -2 - (1 - Math.exp(-2.2 * u)) * R.range(9, 18) * s;
    const tw = Math.sin(q * Math.PI) * (Math.sin(u * 26 + x) > -0.2 ? 1 : 0.3);
    tdot(p, x, y, q < 0.3 ? C[6] : q < 0.7 ? C[5] : C[3], tw);
    if (R.chance(0.5)) tdot(p, x, y - 1, C[4], tw * 0.6);
    p.light(x, y, C[4], 0.2 * tw);
  });

  // the smoke: thin violet puffs swelling from 3 to 12 px, rising on a drag, pale at the end
  burst(11, S + 2, (R) => {
    const t0 = R.range(0.2, 1.7), life = R.range(1.4, 1.7), u = t - t0;
    if (u < 0 || u > life) return;
    const q = u / life, x = R.range(-3, 3) * s + Math.sin(u * 2.5 + R.range(0, TAU)) * 1.6, y = -4 - (1 - Math.exp(-2.1 * u)) * R.range(12, 20) * s, r = (1.6 + 4.2 * q) * s;
    puff(p, x, y, r, lerp3(SMOKE_VIOLET, q), q < 0.6 ? mix(lerp3(SMOKE_VIOLET, q), C[5], 0.3) : 0, 0.42 * Math.sin(Math.min(1, q * 1.15) * Math.PI) * Math.max(0.35, fire + 0.3));
  });
}
