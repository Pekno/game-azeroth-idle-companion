import { fit, hex, mix, burst, fly, seg, lerp, ease, TAU, WHITE } from "../../core/index.js";
import { spikeRing, glint, mote } from "./_rogue-strikes.js";

// The impact of Backstab and Ambush (and Gouge, which reuses it), read from the classic client's own model
// (spells/backstab_impact_chest.m2, on the chest of the one struck and of the one who strikes, 1.5 s): the same model as Sinister
// Strike's but in fire colours and with no mote spray. Two sorts of spiky ring (shockwave10d, born orange #ffa200 and going red,
// swelling to 7 px across and shrinking; shockwave10c, born white and going red, swelling to 11 px as it fades), round an orange
// star (red_star2, tinted #fc7700) with a tall thin sliver of light through it and a red glow (red_glow3).
// On purpose: the client's rings and star only switch on at 0.43 s into its model, here they start at once so the blow lands on the
// hit; the rings are a third bigger (up to 17 px across) and the star bigger and sharper than the client's sub-pixel quads, so they
// read on a 28 px body; a few red embers are added (the client has none) because a stab with only rings reads as a pulse.

const D = 0.65;

export const meta = {
  name: "Backstab hit",
  desc: "A fiery stab on a chest: spiky rings swell white-orange then red, an orange star and a thin vertical glint flash, a few embers fall away.",
  tags: ["classic", "rogue", "melee", "impact", "hit", "strike", "backstab", "ambush", "gouge", "ring", "orange", "one-shot"],
  size: [96, 80],
  origin: [48, 52],
  duration: D,
  loop: false,
  fps: 30,
  bg: "dark",
  // palette: dark red to white through orange; heat: the first colour of the rings (orange); chest: the chest's height (px, up negative)
  options: { palette: ["#1a0400", "#4a0a02", "#8c1404", "#d01a06", "#fc5a00", "#ff9a14", "#ffd070", "#ffffff"], heat: "#ffa200", chest: -13, seed: 4 },
};

export function draw(p, t, o) {
  const C = fit(o.palette, 8), cy = o.chest, S = o.seed, heat = hex(o.heat);
  if (t >= D) return;

  // the glow (red_glow3): blooming at once and falling away, white-hot in its first frames
  {
    const f = Math.exp(-t * 7);
    p.glow(0, cy, 15, C[3], 0.55 * f);
    p.glow(0, cy, 8, C[4], 0.55 * f);
    if (t < 0.09) p.glow(0, cy, 6, WHITE, 0.75 * (1 - t / 0.09));
    if (t < 0.2) p.glow(0, cy, 11, heat, 0.5 * (1 - t / 0.2));
  }
  // the star and its sliver of light
  {
    const q = seg(t, 0, 0.5), R = q < 0.16 ? lerp(2, 10, q / 0.16) : lerp(10, 0.5, ease.inQuad((q - 0.16) / 0.84));
    const a = q < 0.12 ? 1 : 1 - ease.inQuad((q - 0.12) / 0.88);
    glint(p, 0, cy, R, 17 * (q < 0.2 ? q / 0.2 : 1 - (q - 0.2) / 0.8), a, C, 0.35);
  }
  // shockwave10d: four spiky rings born 70 ms apart, orange at birth and going red, swelling then shrinking, 0.3 s each
  for (let k = 0; k < 4; k++) {
    const u = (t - k * 0.07) / 0.3;
    if (u < 0 || u >= 1) continue;
    const rad = u < 0.4 ? lerp(1, 10, ease.outCubic(u / 0.4)) : lerp(10, 5, (u - 0.4) / 0.6), a = u < 0.4 ? 1 - u * 0.4 : 0.84 * (1 - (u - 0.4) / 0.6);
    const hot = mix(heat, C[3], Math.min(1, u * 1.5));
    spikeRing(p, 0, cy, Math.max(0.5, rad - 3.4), 3.6, 14, k * 0.4 + S, (v, b) => (b > 0.8 && u < 0.5 ? C[7] : v < 0.5 ? hot : mix(hot, C[3], v)), a, S + k);
  }
  // shockwave10c: the big ring, white at birth and going red, 1.3 px to 17 across, fading out
  for (let k = 0; k < 2; k++) {
    const u = (t - 0.01 - k * 0.1) / 0.4;
    if (u < 0 || u >= 1) continue;
    const rad = lerp(2, 13, ease.outQuad(u)), a = u < 0.5 ? 1 : 1 - (u - 0.5) / 0.5;
    const c = mix(WHITE, C[3], Math.min(1, u * 1.3));
    spikeRing(p, 0, cy, rad - 3, 4, 18, k * 0.3 + 1 + S, (v) => (v < 0.45 ? c : mix(c, C[2], 0.5)), a, S + 9 + k);
    p.glowRing(0, cy, rad, 3, C[3], 0.3 * a);
  }
  // a few embers thrown off and falling
  burst(7, S + 20, (R) => {
    const t0 = R.range(0.02, 0.15), life = R.range(0.3, 0.55), u = (t - t0) / life;
    if (u < 0 || u >= 1) return;
    const g = R.range(-2.6, 0.4), sp = R.range(40, 80);
    const [x, y] = fly(0, cy, Math.cos(g) * sp, Math.sin(g) * sp - 10, t - t0, 220, 2);
    mote(p, x, y, Math.cos(g), Math.sin(g), u < 0.3 ? C[7] : u < 0.6 ? C[5] : C[3], 1 - u * u, C[4], 0.35);
  });
}
