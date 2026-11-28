import { fit, burst, stream, ease, seg, smooth, mix, hex, sparkle, TAU, WHITE } from "../../core/index.js";
import { tdot } from "./_lib.js";

// Fade landing on the priest, read from the classic client's own impact (spells/invisibility_impact_chest.m2, played at the chest, 1.6 s,
// the same model for the caster and the target): four soft ring glows (genericglow2c, a hollow halo, white turning violet #8463f0) one after
// another, at 0.03, 0.30, 0.57 and 0.80 s, each two a pulse, collapsing from 40 px across to 3 px in 0.4 s onto the chest (alpha 0 then
// 0.23 then 0.39: brightest when smallest); pixies (pixies1, 1.3 to 1.9 px, 100 a second, violet #b848ff turning blue #4aa8f1 then white) drawn in
// from a sphere 28 px round, slowly and then faster (a negative drag); a burst of white glints at the chest (40 a second, from 0.47 s,
// stopped dead by a drag of 21, so a 3 px halo that winks); and, from 0.67 s to 1.13 s, a soft glow with a four-point star (genericglow64 and
// sparkle, three planes pulsing from one to 1.7 times their size six times a second) turning white, yellow #fff956, cyan #1decff, white,
// cut off at 1.17 s. The spell's aura (procedural type 14, 0.5) then holds the caster half transparent: the game does that on the body.
// On purpose: the rings start at 30 px across (three quarters of the client's, so they stay inside the scene), the pixies come in from
// a 26 px shell and in 0.8 s (the client's 1.14 s outlive the model), the glint halo reaches 8 px so it reads, the heart's star winks out
// over 0.15 s instead of being cut, and the body is shown half transparent (actorAlpha) from 0.5 s, as the aura leaves it.

const D = 1.8;
const KEEP = 0.5; // what the aura leaves of the body (the game's HIDDEN_ALPHA)

/** The client's violet, dark to bright: the rings' #8463f0 and the pixies' #b848ff. */
export const FADE_VIOLET = ["#0c0620", "#1f1048", "#3a1f8a", "#5a3fc8", "#8463f0", "#a98cf8", "#d8cdfc", "#ffffff"];

export const meta = {
  name: "Fade",
  desc: "Fade: soft rings collapse onto the chest while violet-blue pixies are drawn in, then a white-yellow-cyan star pulses and winks out. One-shot.",
  tags: ["classic", "shadow", "buff", "priest", "invisibility", "fade", "chest", "pixies", "character", "one-shot"],
  size: [96, 80],
  origin: [48, 62],
  duration: D,
  loop: false,
  fps: 30,
  bg: "ground",
  actor: 2,
  options: { palette: FADE_VIOLET, h: 28, seed: 4 },
};

/** The body's opacity while the effect plays: whole, then fading to half transparent from 0.5 s to 1.2 s, and staying so (the aura holds it). */
export function actorAlpha(t) {
  return 1 - (1 - KEEP) * ease.inOutQuad(seg(t, 0.5, 1.2));
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8), cy = -o.h * 0.47, S = o.seed;
  const VIO = hex("#8463f0"), PIX = hex("#b848ff"), BLU = hex("#4aa8f1"), YEL = hex("#fff956"), CYA = hex("#1decff");
  const end = 1 - ease.inQuad(seg(t, 1.5, D));

  // the rings: four pulses, two rings each, collapsing in 0.4 s from 15 px of radius to 1.3; faint at first, brightest when small
  for (let k = 0; k < 4; k++) {
    for (let j = 0; j < 2; j++) {
      const t0 = [0.033, 0.3, 0.567, 0.8][k] + j * 0.085, age = t - t0, life = 0.4;
      if (age < 0 || age > life) continue;
      const q = age / life, r = 1.3 + 13.7 * (1 - ease.outQuad(q) * 0.55 - q * 0.45), a = (0.25 + 0.75 * q) * (q > 0.9 ? 1 - (q - 0.9) * 10 : 1);
      const c = q < 0.25 ? WHITE : mix(WHITE, C[5], Math.min(1, (q - 0.25) / 0.5));
      const n = Math.max(12, Math.ceil(r * TAU * 1.4));
      for (let i = 0; i < n; i++) {
        const g = (i / n) * TAU + k;
        tdot(p, Math.cos(g) * r, cy + Math.sin(g) * r * 0.92, c, a * 0.9);
        if (i % 2 === 0) tdot(p, Math.cos(g) * (r + 1.2), cy + Math.sin(g) * (r + 1.2) * 0.92, C[4], a * 0.45);
      }
      p.glowRing(0, cy, r, 2.8, C[4], 0.5 * a);
    }
  }

  // the pixies drawn in from a 26 px shell, slowly and then faster, violet to blue to white
  burst(46, S + 2, (R, i) => {
    const t0 = (i / 46) * 0.9 + R.range(0, 0.04), life = 0.8, age = t - t0;
    if (age < 0 || age > life) return;
    const q = age / life, r0 = R.range(9, 26), g = R.range(0, TAU);
    const d = r0 * (1 - ease.inCubic(q)) + 0.5;
    const x = Math.cos(g + q * 0.9) * d, y = cy + Math.sin(g + q * 0.9) * d * 0.85;
    const c = q < 0.5 ? mix(PIX, BLU, q * 2) : mix(BLU, WHITE, (q - 0.5) * 2);
    const a = Math.min(1, q * 5) * (q > 0.9 ? 1 - (q - 0.9) * 10 : 1);
    p.dot(x, y, c, a);
    if (R.range(0, 1) < 0.6) { tdot(p, x + 1, y, c, a * 0.7); tdot(p, x, y + 1, c, a * 0.5); }
    p.light(x, y, c, 0.55 * a);
    if (R.range(0, 1) < 0.35) p.glow(x, y, 2.5, c, 0.25 * a);
  });

  // the glints at the chest: 40 a second from 0.47 s, thrown out and stopped within 8 px, winking
  stream(t, 0.467, 1.2, 36, S + 4, 0.7, (age, life, R) => {
    const q = age / life, g = R.range(0, TAU), reach = R.range(3, 8), d = reach * (1 - Math.exp(-age * 9));
    const x = Math.cos(g) * d, y = cy + Math.sin(g) * d * 0.9;
    const a = (q < 0.25 ? q / 0.25 : 1 - (q - 0.25) / 0.75 * 0.7) * (Math.floor(age * 18 + R.range(0, 4)) % 3 === 0 ? 0.35 : 1);
    p.dot(x, y, WHITE, Math.min(1, a) * end);
    if (R.range(0, 1) < 0.25 && a > 0.5) sparkle(p, x, y, 1, WHITE, C[6], 0.2 * a);
    p.light(x, y, C[5], 0.3 * a);
  });

  // the heart: a soft glow and a four-point star pulsing six times a second, white to yellow to cyan to white, winking out at 1.17 s
  if (t > 0.65 && t < 1.4) {
    const rise = smooth(0.65, 0.78, t), cut = 1 - smooth(1.13, 1.28, t);
    const ph = (t - 0.67) * 6.8, pulse = 1 + 0.73 * Math.max(0, Math.sin(ph * TAU * 0.5) ** 2 - 0.15) / 0.85;
    const col = t < 0.7 ? WHITE : t < 1.0 ? mix(YEL, CYA, (t - 0.7) / 0.3) : t < 1.2 ? mix(CYA, WHITE, (t - 1.0) / 0.2) : WHITE;
    const col0 = t < 0.7 ? mix(WHITE, YEL, (t - 0.65) / 0.05) : col;
    const k = rise * cut;
    p.glow(0, cy, 7.5 * pulse, col0, 0.5 * k);
    p.glow(0, cy, 3.5 * pulse, WHITE, 0.55 * k);
    sparkle(p, 0, cy, 4.5 * pulse, col0, WHITE, 0.55 * k);
    if (k > 0.5) p.px(0, Math.round(cy), WHITE);
  }
}
