import { fit, ease, TAU } from "../../core/index.js";
import { SCHOOL, puff, tdot } from "./_lib.js";
import { steady } from "./_auras.js";
import { flame, bubble } from "./dot.js";

const D = 2.4;

export const meta = {
  name: "Damage over time, lasting",
  desc: "A damage over time held on a body: 'shadow' seeps smoke up the chest and sheds motes, 'fire' licks small flames and lifts embers, 'poison' raises green bubbles that pop. Loops.",
  tags: ["classic", "dot", "corruption", "pain", "immolate", "sting", "swarm", "character", "loop"],
  size: [56, 80],
  origin: [28, 66],
  duration: D,
  loop: true,
  fps: 30,
  bg: "ground",
  actor: 2,
  options: { palette: SCHOOL.shadow, h: 28, kind: "shadow", seed: 13 },
};

const swell = (q) => Math.sin(q * Math.PI);
// where particle i starts across the body: spread by the golden ratio, so that neighbours never bunch on one side
const across = (i, R, w = 12) => (((i * 0.618 + R.range(0, 0.2)) % 1) - 0.5) * w;

// shadow: thin smoke seeping up the body, most of it in front, the rest behind it
function wisps(p, t, o, C, h, back) {
  steady(t, D, 8, o.seed, (g) => g.range(1.0, 1.4), (age, life, R, i) => {
    const q = age / life, x0 = across(i, R), y0 = -R.range(h * 0.15, h * 0.7);
    const x = x0 + Math.sin(q * 5 + R.range(0, TAU)) * 2, y = y0 - q * R.range(9, 15);
    if (R.chance(0.35) !== back) return;
    puff(p, x, y, 1.2 + q * 2.2, q < 0.4 ? C[5] : C[4], q < 0.4 ? C[6] : C[5], swell(q) * (back ? 0.6 : 0.5));
    if (q < 0.5) tdot(p, x, y - 1, C[7], swell(q) * 0.5 * (back ? 0.6 : 1));
  });
}

// shadow: motes shed up off the body, in front
function motes(p, t, o, C, h) {
  steady(t, D, 6, o.seed + 3, (g) => g.range(0.7, 1.0), (age, life, R, i) => {
    const q = age / life, x = across(i, R) + Math.sin(q * 6 + R.range(0, TAU)) * 1.2, y = -R.range(0.2, 0.75) * h - q * 12;
    tdot(p, x, y, q < 0.4 ? C[7] : C[6], swell(q) * 0.9);
    p.light(x, y, C[5], 0.25 * swell(q));
  });
}

// fire: a few small flames at hot spots that flare and die back in turn, and embers lifting off them
function flames(p, t, o, C, h) {
  // 10 whole turns of the flicker per loop, so that 1.3 times that is a whole number too
  const ph = (t / D) * TAU * 10;
  steady(t, D, 5, o.seed, (g) => g.range(0.8, 1.1), (age, life, R, i) => {
    const q = age / life, k = swell(q) ** 0.6;
    const x = across(i, R), y = -h * R.range(0.28, 0.72);
    flame(p, x, y, Math.round(1 + 4 * k), 0.8 + 1.2 * k, ph + i * 2, C, Math.min(1, k * 2) * 0.9);
  });
  steady(t, D, 5, o.seed + 5, (g) => g.range(0.7, 1.0), (age, life, R, i) => {
    const q = age / life, x = across(i, R) + Math.sin(q * 7 + R.range(0, TAU)), y = -R.range(0.25, 0.7) * h - q * R.range(8, 14);
    tdot(p, x, y, q < 0.4 ? C[6] : C[4], swell(q));
    p.light(x, y, C[5], 0.25 * swell(q));
  });
}

// poison: bubbles rising on the body and popping into four specks
function bubbles(p, t, o, C, h) {
  steady(t, D, 6, o.seed, (g) => g.range(0.8, 1.1), (age, life, R, i) => {
    const q = age / life, r = R.range(1.6, 2.8);
    const x = across(i, R) + Math.sin(q * 7 + R.range(0, TAU)) * 1.2, y = -R.range(0.15, 0.6) * h - ease.outQuad(q) * R.range(7, 14);
    if (q > 0.86) {
      const u = (q - 0.86) / 0.14;
      for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) tdot(p, x + dx * (r + u * 2), y + dy * (r + u * 2), C[6], (1 - u) * 0.9);
      return;
    }
    bubble(p, x, y, r, C, Math.min(1, q * 6) * 0.9);
  });
}

export function drawBack(p, t, o) {
  const C = fit(o.palette, 8), h = o.h, ph = (t / D) * TAU;
  if (o.kind === "shadow") wisps(p, t, o, C, h, true);
  // the pool of the school's light on the floor, breathing
  p.glow(0, -1, 13, C[3], 0.3 + 0.06 * Math.sin(ph * 2));
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8), h = o.h, cy = -h * 0.55, ph = (t / D) * TAU;
  // a stain of light on the body, pulsing like the ticks
  p.glow(0, cy, 11, C[4], 0.26 + 0.07 * Math.sin(ph * 3));
  if (o.kind === "fire") flames(p, t, o, C, h);
  else if (o.kind === "poison") bubbles(p, t, o, C, h);
  else (wisps(p, t, o, C, h, false), motes(p, t, o, C, h));
}
