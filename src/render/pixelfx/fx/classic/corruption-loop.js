import { fit, smooth, TAU, mix, hex } from "../../core/index.js";
import { puff, tdot } from "./_lib.js";
import { steady } from "./_auras.js";
import { SICK } from "./corruption.js";

// Corruption's lasting mark (Siphon Life's too), read from the classic client's spells/pestilence_impact_chest.m2 on the head,
// its Hold sequence: a sickly green cloud hangs over the head (the client's clouds8x8fade puffs, dark green at their birth, olive,
// then pale yellow-green, swelling from 3 px to 8 px as they rise 3 px/s for 2.5 s, 20 a second) in front of a dark glow that
// fades in and out behind the head. Here a dozen translucent puffs rise a little further and a few green motes lift off them,
// so that it reads on a 28 px body. Loops.

const D = 2.5;

export const meta = {
  name: "Corruption (plague cloud, lasting)",
  desc: "A sickly green cloud hangs over the head in front of a dark glow, puffs rising from dark green through olive to pale yellow-green, with a few green motes. Loops.",
  tags: ["classic", "warlock", "corruption", "siphon life", "dot", "shadow", "plague", "character", "loop"],
  size: [56, 84],
  origin: [28, 68],
  duration: D,
  loop: true,
  fps: 30,
  bg: "dark",
  actor: 2,
  // h: the body's height; sick: the plague's green, dark to bright
  options: { sick: null, h: 28, seed: 22 },
};

meta.options.sick = SICK;

const swell = (q) => Math.sin(q * Math.PI);
const DARK = hex("#07020f");

export function drawBack(p, t, o) {
  const hy = -o.h * 0.86, ph = (t / D) * TAU;
  // the dark glow that breathes in and out behind the head, a green pall at its edge
  p.disc(0, hy - 1, 8 + 1.2 * Math.sin(ph), DARK, 0.34 + 0.08 * Math.sin(ph));
  p.glow(0, hy - 2, 13, fit(o.sick, 8)[2], 0.1 + 0.04 * Math.sin(ph));
}

export function draw(p, t, o) {
  const G = fit(o.sick, 8), hy = -o.h * 0.97;
  // the cloud: puffs born round the head, dark green, rising and swelling into pale yellow-green
  steady(t, D, 14, o.seed, (g) => g.range(2.0, 2.4), (age, life, R, i) => {
    const q = age / life;
    const x = (((i * 0.618 + R.range(0, 0.25)) % 1) - 0.5) * 10 + Math.sin(q * 3 + R.range(0, TAU)) * 2.2 + q * R.range(-3, 3);
    const y = hy + 2 - q * R.range(8, 17);
    const c = q < 0.35 ? mix(G[1], G[3], q / 0.35) : mix(G[3], G[4], (q - 0.35) / 0.65);
    puff(p, x, y, 1.1 + q * 3, c, q < 0.6 ? G[4] : G[5], swell(Math.min(1, q * 1.05)) * (0.1 + 0.17 * smooth(0, 0.4, q)));
  });
  // motes lifting off it: the client's green sparks, a few at a time
  steady(t, D, 5, o.seed + 3, (g) => g.range(0.7, 1.0), (age, life, R, i) => {
    const q = age / life, x = (R.range(-1, 1)) * 6 + Math.sin(q * 6 + R.range(0, TAU)) * 1.2, y = hy - 1 - q * R.range(8, 13);
    tdot(p, x, y, q < 0.4 ? G[6] : G[4], swell(q) * 0.9);
    if (q < 0.6) tdot(p, x, y + 1, G[3], swell(q) * 0.7);
    p.light(x, y, G[3], 0.28 * swell(q));
  });
  // and a pale flicker of the cloud's heart
  p.glow(0, hy - 4, 8, G[3], 0.1 + 0.03 * Math.sin((t / D) * TAU * 2));
}
