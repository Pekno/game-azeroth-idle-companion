import { fit, mix, TAU } from "../../core/index.js";
import { puff, tdot } from "./_lib.js";
import { steady } from "./_auras.js";
import { DISEASE } from "./bestow-disease.js";

// Serpent Sting's lasting poison (the client's Hold sequence of spells/bestowdisease_impact_chest.m2, on the chest): the olive
// cloud keeps coming, 20 puffs a second (clouds8x8fade: dark green #123700 to olive #6a9200 to yellow-green #a3c440, 2.7 px swelling to
// 8.3 px, rising 3 px/s for 2.5 s, translucent), with the star glints (stargradient64, 10 a second) breathing in and out of the chest.
// Here a dozen puffs rise off the chest and thin out above the shoulders, three star glints breathe on the chest and a few green
// motes lift off the cloud, so that it reads on a 28 px body. Loops.

const D = 2.4;

export const meta = {
  name: "Bestow disease (lasting)",
  desc: "A lasting poison on the body: an olive cloud rising off the chest and thinning above the shoulders, star glints breathing on the chest, green motes lifting. Loops. Serpent Sting.",
  tags: ["classic", "hunter", "serpent sting", "poison", "disease", "dot", "character", "loop"],
  size: [56, 84],
  origin: [28, 68],
  duration: D,
  loop: true,
  fps: 30,
  bg: "dark",
  actor: 2,
  // h: the body's height
  options: { palette: DISEASE, h: 28, seed: 23 },
};

const swell = (q) => Math.sin(q * Math.PI);

export function draw(p, t, o) {
  const C = fit(o.palette, 8), cy = -o.h * 0.47;
  // the cloud: puffs born on the chest, dark green, rising and swelling into olive and yellow-green
  steady(t, D, 13, o.seed, (g) => g.range(1.5, 1.9), (age, life, R, i) => {
    const q = age / life;
    const x = (((i * 0.618 + R.range(0, 0.25)) % 1) - 0.5) * 11 + Math.sin(q * 3.2 + R.range(0, TAU)) * 2 + q * R.range(-2.5, 2.5);
    const y = cy + 2 - q * R.range(10, 19);
    const c = q < 0.35 ? mix(C[2], C[4], q / 0.35) : mix(C[4], C[5], (q - 0.35) / 0.65);
    puff(p, x, y, 1.3 + q * 3.2, c, q < 0.6 ? C[5] : C[6], swell(Math.min(1, q * 1.05)) * (0.12 + 0.2 * Math.min(1, q * 2.5)));
  });
  // the star glints breathing on the chest
  steady(t, D, 3, o.seed + 1, 1.1, (age, life, R, i) => {
    const q = age / life, s = swell(q), x = (i - 1) * 4.5 + R.range(-1.5, 1.5), y = cy + R.range(-4, 3), arm = 0.6 + s * 1.9;
    tdot(p, x, y, C[7], s);
    for (let k = 1; k <= Math.round(arm); k++) for (const [dx, dy] of [[k, 0], [-k, 0], [0, k], [0, -k]]) tdot(p, x + dx, y + dy, k === 1 ? C[6] : C[5], s * 0.8);
    p.glow(x, y, 3 + arm * 2, C[4], 0.4 * s);
  });
  // the motes lifting off the cloud
  steady(t, D, 5, o.seed + 3, (g) => g.range(0.7, 1.0), (age, life, R) => {
    const q = age / life, x = R.range(-1, 1) * 6 + Math.sin(q * 6 + R.range(0, TAU)) * 1.2, y = cy - 3 - q * R.range(8, 15);
    tdot(p, x, y, q < 0.4 ? C[7] : C[5], swell(q) * 0.9);
    if (q < 0.6) tdot(p, x, y + 1, C[4], swell(q) * 0.7);
    p.light(x, y, C[4], 0.28 * swell(q));
  });
  p.glow(0, cy, 9, C[3], 0.1 + 0.03 * Math.sin((t / D) * TAU * 2));
}
