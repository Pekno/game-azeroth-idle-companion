import { fit, burst, fly, TAU, WHITE, mix, hex } from "../../core/index.js";
import { puff, tdot } from "./_lib.js";
import { streak } from "./_areas.js";
import { FEAR } from "./_priest-fear.js";

// Fear's landing (Psychic Scream's, Fear's), read from the Stand sequence of the classic client's fear state (spells/fear_state_base.m2,
// 0.57 s): where the skull will hover over the head a burst of violet sparks (gradient64flipa, black through #2e00b0 to #7022ff,
// 40 px/s, a hundred a second from 0.17 s to 0.37 s, each living 0.8 s) is thrown out in every direction, and a thin violet haze
// (toonsmoke16, additive, #2a0c9d through #3c0fcb to #616ecb) rises from it for about half a second. The skull and its rune circle
// are fear-loop.js, which the game holds from this moment: this one-shot is only the burst that announces them (a flash as they
// appear and a ring of the rune circle's size going out), so it draws no skull of its own. Here the sparks are streaks and the haze
// a little larger so that they read at game size.

const D = 1.55;

export const meta = {
  name: "Fear (landing)",
  desc: "A fear landing on a head: a flash and a ring where a skull will hover, violet sparks thrown out in every direction, a violet haze rising.",
  tags: ["classic", "priest", "psychic scream", "fear", "shadow", "impact", "character", "one-shot"],
  size: [60, 90],
  origin: [30, 74],
  duration: D,
  loop: false,
  fps: 30,
  bg: "dark",
  actor: 2,
  // h: the body's height; palette: the skull's tones, dark to bright
  options: { palette: FEAR, h: 28, seed: 53 },
};

const HAZE = ["#2a0c9d", "#3c0fcb", "#616ecb"].map(hex);
const haze3 = (q) => (q < 0.5 ? mix(HAZE[0], HAZE[1], q * 2) : mix(HAZE[1], HAZE[2], (q - 0.5) * 2));

export function draw(p, t, o) {
  const C = fit(o.palette, 8), S = o.seed, ky = -o.h - 12;

  // the flash as the skull appears, and the rune circle's ring going out from where it stands
  if (t < 0.25) {
    const k = 1 - t / 0.25;
    p.glow(0, ky, 15, C[4], 0.5 * k);
    p.glow(0, ky, 7, C[6], 0.5 * k);
    if (t < 0.1) p.circle(0, ky, 2 * (1 - t / 0.1) + 1, WHITE);
    const q = t / 0.25, rx = 7 + 9 * q, ry = 11.5 + 12 * q, n = Math.ceil(ry * 7);
    for (let i = 0; i < n; i++) {
      const g = (i / n) * TAU;
      tdot(p, Math.cos(g) * rx, ky + Math.sin(g) * ry, q < 0.5 ? C[5] : C[3], (1 - q) ** 1.6 * 0.8);
    }
  }

  // the sparks: streaks thrown in every direction from the skull, black-indigo through #2e00b0 to #7022ff in the client, violet here
  burst(26, S, (R) => {
    const t0 = 0.17 + R.range(0, 0.2), life = R.range(0.5, 0.8), u = t - t0;
    if (u < 0 || u > life) return;
    const q = u / life, a = R.range(0, TAU), sp = R.range(45, 75);
    const [x, y0] = fly(0, 0, Math.cos(a) * sp, Math.sin(a) * sp * 0.9, u, 0, 1.3), y = ky + y0;
    streak(p, x, y, Math.cos(a), Math.sin(a) * 0.9, 4 * (1 - q) + 1.5, q < 0.3 ? C[6] : C[5], C[4], C[2], Math.sin(Math.min(1, q * 1.4) * Math.PI) ** 0.5);
    p.light(x, y, C[4], 0.28 * (1 - q));
  });

  // the haze: puffs of violet rising off the skull, blue-violet going pale
  burst(6, S + 1, (R) => {
    const t0 = 0.17 + R.range(0, 0.4), life = R.range(0.7, 0.95), u = t - t0;
    if (u < 0 || u > life) return;
    const q = u / life, x = R.range(-6, 6) + Math.sin(u * 3 + R.range(0, TAU)) * 1.8, y = ky + R.range(-3, 4) - u * R.range(6, 12);
    puff(p, x, y, 1.8 + q * 2.4, haze3(q), q < 0.6 ? C[4] : C[6], Math.sin(Math.min(1, q * 1.1) * Math.PI) * 0.28);
  });
}
