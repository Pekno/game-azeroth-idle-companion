import { fit, mix, hex, TAU, WHITE, ease, rng } from "../../core/index.js";
import { tdot, puff } from "./_lib.js";
import { BREATH, streak } from "./_priest-shadow.js";

// Silence held on its victim, read from the classic client's own model (spells/shadowwordsilence_breath.m2, on the target's breath
// attach, the mouth): the model's Stand sequence (1.17 s) is a breath drawn IN: eighty a second of fine streaks (gradient64flipb, additive:
// lilac #c079ed, violet #6500e2, and a green-to-pink one) fly in from a sphere a yard across at 40 px/s and are gone at the mouth, and
// at the same time a smoke of grey-lilac whorls (toonsmoke16, a flipbook, both alpha and additive) thrown in the same way shrinks from 6.7
// px to nothing at the mouth. Its Hold sequence (4.2 s, the whole of the silence) keeps only what is quiet: a thin grey-lilac smoke
// swelling from 0.3 to 3.3 px as it drifts up at 3 px/s, and tiny twinkling stars, green and magenta (star5a).
// Here the loop keeps both: the breath is drawn in twice per 2.4 s (the client's Stand cycle, 1.2 s, doubled), and between the breaths the
// quiet Hold: small smoke wisps and green and magenta stars drifting up off the head.
// On purpose: the breath streaks are longer and brighter than the client's 0.3 px so they read at a head's size, and the inward sphere
// is 15 px across (the client's 18) so it stays round the head; the stars are 1 px.

const D = 2.4;
const BREATHS = [0, 1.2];

export const meta = {
  name: "Silence, lasting",
  desc: "Silence held on a head: violet streaks and smoke drawn in to the mouth twice a loop, thin wisps and green and magenta twinkles drifting up between. Loops.",
  tags: ["classic", "shadow", "priest", "silence", "debuff", "head", "breath", "aura", "loop"],
  size: [64, 80],
  origin: [32, 60],
  duration: D,
  loop: true,
  fps: 30,
  bg: "ground",
  actor: 2,
  // palette: the breath's violets, dark to bright; accent: the star's magenta; green: the other star's; h: the body's height (feet at the origin); reach: where the breath starts (px)
  options: { palette: BREATH, accent: "#e825ef", green: "#9de68c", h: 28, reach: 15, seed: 11 },
};

/** The client's grey smoke (#323232 to #c0c0be) lifted into the violet it is lit with, so it does not read as a dark box. */
const GREYS = ["#4a2a8a", "#7a5ab8", "#cdbcf0"].map(hex);

export function draw(p, t, o) {
  const C = fit(o.palette, 8), S = o.seed, h = o.h, R0 = o.reach, MAG = hex(o.accent), GRN = hex(o.green);
  const hx = 1, hy = -h * 0.76; // the mouth: a little forward, low on the head
  const ph = t % D;

  // how drawn-in the breath is: 1 at the start of each breath, easing out
  let breath = 0;
  for (const b of BREATHS) {
    const u = ph - b;
    if (u >= 0 && u < 0.9) breath = Math.max(breath, 1 - ease.outQuad(u / 0.9));
  }
  p.glow(hx, hy, 11, C[3], 0.14 + 0.2 * breath);
  p.glow(hx, hy, 5, C[5], 0.08 + 0.2 * breath);

  BREATHS.forEach((b, k) => {
    const u = ph - b;
    if (u < 0 || u > 1.0) return;
    // the fine streaks, in from the sphere: lilac, violet and pink-green, 0.5 s each, born in the first 0.45 s
    for (let i = 0; i < 26; i++) {
      const R = rng(S + k * 31, i), t0 = R.range(0, 0.45), life = R.range(0.38, 0.5), age = u - t0;
      if (age < 0 || age > life) continue;
      const q = age / life, a = R.range(0, TAU), kind = i % 3;
      const r = R0 * R.range(0.7, 1) * (1 - q * q * 0.85) + 1; // fast at first, slowing in as it is drawn to the mouth
      const rt = Math.max(1, r + 5);
      const cx = Math.cos(a), cy = Math.sin(a) * 0.9;
      const head = kind === 0 ? C[6] : kind === 1 ? C[4] : mix(MAG, GRN, 0.35);
      const tail = kind === 0 ? C[3] : kind === 1 ? C[2] : mix(MAG, C[1], 0.4);
      streak(p, hx + cx * rt, hy + cy * rt, hx + cx * r, hy + cy * r, tail, head, Math.sin(Math.min(1, q * 1.4) * Math.PI) ** 0.6, 0.2);
    }
    // the smoke thrown in with them, shrinking to nothing at the mouth: grey-lilac, 0.75 s each
    for (let i = 0; i < 7; i++) {
      const R = rng(S + k * 17 + 5, i), t0 = R.range(0.1, 0.45), life = 0.7, age = u - t0;
      if (age < 0 || age > life) continue;
      const q = age / life, a = R.range(0, TAU), r = (R0 * 0.6 * R.range(0.6, 1)) * (1 - ease.inOutQuad(q));
      const sz = 2.6 * (1 - q) + 0.2;
      const c = q < 0.5 ? mix(GREYS[2], mix(C[4], GREYS[1], 0.5), q * 2) : mix(mix(C[4], GREYS[1], 0.5), GREYS[0], (q - 0.5) * 2);
      puff(p, hx + Math.cos(a) * r, hy + Math.sin(a) * r * 0.9, sz, c, C[5], Math.sin(q * Math.PI) * 0.55);
    }
  });

  // the quiet: thin smoke wisps rising off the head, swelling as they drift, greys and lilac, born all round the loop
  for (let i = 0; i < 8; i++) {
    const R = rng(S + 91, i), born = (i / 8) * D + R.range(0, 0.15), life = 1.5;
    const age = (((ph - born) % D) + D) % D;
    if (age > life) continue;
    const q = age / life, x = R.range(-3.5, 3.5) + Math.sin(q * 4 + R.range(0, TAU)) * 1.2, y = hy - 4 - q * R.range(6, 10);
    const c = mix(mix(C[3], GREYS[1], 0.55), GREYS[2], q * 0.6);
    puff(p, x, y, 0.8 + q * 2.4, c, q > 0.3 ? C[5] : 0, Math.sin(q * Math.PI) * 0.4);
  }
  // the twinkles: green and magenta, 1 px, with a light, drifting up in a column over the head
  for (let i = 0; i < 9; i++) {
    const R = rng(S + 77, i), born = (i / 9) * D + R.range(0, 0.2), life = 1.2;
    const age = (((ph - born) % D) + D) % D;
    if (age > life) continue;
    const q = age / life, x = R.range(-6, 6) + Math.sin(q * 3 + R.range(0, TAU)) * 1.4, y = hy - 3 - q * R.range(8, 14);
    const tw = Math.sin(q * Math.PI) * (Math.sin(age * 22 + i) > -0.3 ? 1 : 0.3);
    const c = i % 2 ? MAG : GRN;
    tdot(p, x, y, c, tw);
    if (tw > 0.5) {
      tdot(p, x - 1, y, mix(c, WHITE, 0.2), tw * 0.5);
      tdot(p, x + 1, y, mix(c, WHITE, 0.2), tw * 0.5);
      tdot(p, x, y - 1, mix(c, WHITE, 0.2), tw * 0.5);
      tdot(p, x, y + 1, mix(c, WHITE, 0.2), tw * 0.5);
    }
    p.light(x, y, c, 0.28 * tw);
  }
}
