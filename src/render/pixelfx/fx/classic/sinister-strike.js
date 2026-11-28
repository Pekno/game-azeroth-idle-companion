import { fit, hex, mix, burst, fly, seg, lerp, ease, TAU, WHITE } from "../../core/index.js";
import { tdot } from "./_lib.js";
import { spikeRing, glint, mote } from "./_rogue-strikes.js";

// Sinister Strike's impact, read from the classic client's own model (spells/sinisterstrike_impact_chest.m2, on the chest of the one
// struck and of the one who strikes, 1.5 s). Its look is violet with a red heat at its start: a flat burst of the model's spiky rings
// (shockwave10d, born red-orange then blue-violet, swelling to about 7 px across and shrinking; shockwave10c, a steady deep indigo
// ring swelling to 11 px as it fades), a violet star (red_star2, tinted #5920fc) with a tall thin sliver of light through it and a
// purple glow (purple_glow) round them, and a spray of violet motes (gradient64flipa, 25 a second, 40 px/s, black to #6900f8 to
// #3e22a6) flying out in a sphere and spinning for up to 0.8 s.
// On purpose: the client's rings, star and glow only start at 0.43 s into its model (the emitters switch on there and the mesh's
// weights rise from 0.3 s), here they start at once so the blow lands on the hit; the rings are a third bigger (up to 17 px across)
// and the star bigger and sharper than the client's sub-pixel quads, so they read on a 28 px body; the motes are fewer, drawn as
// pixels with a light (they are under 2 px in the client).

const D = 0.85;

export const meta = {
  name: "Sinister Strike",
  desc: "A violet blow on a chest: spiky rings swell red-hot then blue-violet, a violet star and a thin vertical glint flash, motes fly out and fade.",
  tags: ["classic", "rogue", "melee", "impact", "hit", "strike", "sinister strike", "ring", "violet", "one-shot"],
  size: [96, 80],
  origin: [48, 52],
  duration: D,
  loop: false,
  fps: 30,
  bg: "dark",
  // palette: dark indigo to white through violet; heat: the first red of the rings; chest: the chest's height (px, up negative)
  options: { palette: ["#0a0420", "#1c0c5c", "#2814a6", "#4a28d8", "#6900f8", "#a060ff", "#dcb8ff", "#ffffff"], heat: "#ff2a1a", chest: -13, seed: 6 },
};

export function draw(p, t, o) {
  const C = fit(o.palette, 8), cy = o.chest, S = o.seed, heat = hex(o.heat);
  if (t >= D) return;

  // the glow: the purple_glow plane, blooming at once and falling away
  {
    const f = Math.exp(-t * 6.5);
    p.glow(0, cy, 15, C[3], 0.55 * f);
    p.glow(0, cy, 8, C[5], 0.5 * f * (t < 0.1 ? 1 : 0.6));
    if (t < 0.08) p.glow(0, cy, 5, WHITE, 0.7 * (1 - t / 0.08));
    if (t < 0.2) p.glow(0, cy, 11, heat, 0.55 * (1 - t / 0.2));
  }
  // the star and its sliver of light: opens in a few frames, then thins
  {
    const q = seg(t, 0, 0.5), R = q < 0.18 ? lerp(2, 10, q / 0.18) : lerp(10, 0.5, ease.inQuad((q - 0.18) / 0.82));
    const a = q < 0.12 ? 1 : 1 - ease.inQuad((q - 0.12) / 0.88);
    glint(p, 0, cy, R, 17 * (q < 0.2 ? q / 0.2 : 1 - (q - 0.2) / 0.8), a, C, 0.2);
  }
  // shockwave10d: four spiky rings born 70 ms apart, red-hot at birth, going violet, swelling then shrinking, 0.3 s each
  for (let k = 0; k < 4; k++) {
    const u = (t - k * 0.07) / 0.3;
    if (u < 0 || u >= 1) continue;
    const rad = u < 0.4 ? lerp(1, 10, ease.outCubic(u / 0.4)) : lerp(10, 5, (u - 0.4) / 0.6), a = u < 0.4 ? 1 - u * 0.4 : 0.84 * (1 - (u - 0.4) / 0.6);
    const hot = mix(heat, C[4], Math.min(1, u * 1.6));
    spikeRing(p, 0, cy, Math.max(0.5, rad - 3.4), 3.6, 14, k * 0.4 + S, (v, b) => (b > 0.8 && u < 0.5 ? WHITE : v < 0.5 ? hot : mix(hot, C[3], v)), a, S + k);
  }
  // shockwave10c: the deep indigo ring, 1.3 px to 17 across, steady in colour, fading out
  for (let k = 0; k < 2; k++) {
    const u = (t - 0.01 - k * 0.1) / 0.4;
    if (u < 0 || u >= 1) continue;
    const rad = lerp(2, 13, ease.outQuad(u)), a = u < 0.5 ? 1 : 1 - (u - 0.5) / 0.5;
    spikeRing(p, 0, cy, rad - 3, 4, 18, k * 0.3 + 1 + S, (v) => (v < 0.45 ? C[5] : C[3]), a, S + 9 + k);
    p.glowRing(0, cy, rad, 3, C[2], 0.3 * a);
  }
  // the motes: a sphere of them flying out, black through violet to indigo, spinning as they go
  burst(16, S, (R, i) => {
    const t0 = R.range(0.02, 0.28), life = R.range(0.45, 0.8), u = (t - t0) / life;
    if (u < 0 || u >= 1) return;
    const g = R.range(0, TAU), sp = R.range(24, 52) * (i % 3 === 0 ? 0.6 : 1);
    const [x, y] = fly(0, cy, Math.cos(g) * sp, Math.sin(g) * sp * 0.85, t - t0, 0, 1.6);
    const a = u < 0.12 ? u / 0.12 : 1 - ((u - 0.12) / 0.88) ** 1.6;
    mote(p, x, y, Math.cos(g), Math.sin(g) * 0.85, u < 0.3 ? C[6] : u < 0.65 ? C[5] : C[3], a, C[4], 0.4);
    if (u < 0.6) { tdot(p, x + 1, y, C[4], a * 0.8); tdot(p, x, y + 1, C[4], a * 0.8); }
  });
}
