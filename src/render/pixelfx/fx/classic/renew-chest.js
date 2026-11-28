import { fit, rng, mix, hex, smooth, TAU, WHITE } from "../../core/index.js";
import { HEAL_GOLD } from "./_priest-heals.js";

// Renew landing, read from the classic client's own impact (spells/renew_chest.m2, played on the chest of the healed, a second and a half):
// for 0.7 s two emitters at the chest throw, 9.2 times a second each and for 0.76 s, a water-ripple ring (shockwavewater1, a wobbling
// ring with a dark centre, additive, #ff9d03 then #fadb08 then #fdb314, alpha 0.15 to 0.57 to 0) that swells from 3.3 to 13 px across,
// and a soft gold glow (yellow_glow3a, orange then white, alpha up to 0.45) that swells from 2.7 to 8.4 px and thins to 6.7. Six or seven
// pulses of warm rings and glows, one after the other, like a heartbeat: the heal that goes on ticking.
// On purpose: the client's alpha 0.57 is nothing on a lit body, so the rings are drawn solid while they are bright and the glow is
// lit a little more; the first ring starts with a bright flash (the landing needs a beat); the rings are `size` times the client's and come 6 a second, not 9.2 (seven rings a pixel apart read as a disc, five read as ripples).

const D = 1.5;

export const meta = {
  name: "Renew landing",
  desc: "A heal over time landing on a chest: six or seven rings of warm gold ripple out of it one after another with a soft glow, a heartbeat of light.",
  tags: ["classic", "holy", "heal", "hot", "renew", "priest", "chest", "ripple", "ring", "one-shot"],
  size: [56, 56],
  origin: [28, 28],
  duration: D,
  loop: false,
  fps: 30,
  bg: "dark",
  // size: the rings' width against the client's (13 px at most)
  options: { palette: HEAL_GOLD, size: 1.35, seed: 9 },
};

const RATE = 6.2, WINDOW = 0.7, LIFE = 0.76;

export function draw(p, t, o) {
  const C = fit(o.palette, 8), S = o.seed, k = o.size, ORANGE = C[3], YELLOW = C[4], AMBER = mix(C[3], C[4], 0.45);
  // the first beat: a flash as it lands
  const fl = 1 - smooth(0, 0.22, t);
  if (fl > 0) {
    p.glow(0, 0, 11 * k, C[4], 0.5 * fl);
    p.disc(0, 0, 3.2 * k, WHITE, (d) => 0.55 * fl * (1 - d));
  }
  const n = Math.floor(WINDOW * RATE) + 1;
  for (let i = 0; i < n; i++) {
    const R = rng(S, i, 4), tb = i / RATE, age = t - tb;
    if (age < 0 || age > LIFE) continue;
    const q = age / LIFE, ox = R.range(-0.5, 0.5), oy = R.range(-0.5, 0.5);
    // the ripple: 3.3 to 5.9 to 13.1 px across, alpha 0.15 to 0.57 to 0
    const dia = (q < 0.5 ? 3.3 + (5.9 - 3.3) * (q / 0.5) : 5.9 + (13.1 - 5.9) * ((q - 0.5) / 0.5)) * k, r = dia / 2;
    const a = q < 0.5 ? 0.15 + 0.42 * (q / 0.5) : 0.57 * (1 - (q - 0.5) / 0.5);
    const col = q < 0.35 ? ORANGE : q < 0.7 ? YELLOW : AMBER;
    // the wobbling ring: its radius ripples round the circle, a rim of 1 to 1.5 px
    const m = Math.max(12, Math.ceil(r * TAU * 1.6)), ph = R.range(0, TAU), wob = R.range(2, 4) | 0;
    for (let j = 0; j < m; j++) {
      const g = (j / m) * TAU, rr = r + Math.sin(g * wob + ph + age * 6) * 0.5 * Math.min(1, r / 5);
      const x = ox + Math.cos(g) * rr, y = oy + Math.sin(g) * rr;
      p.blend(x, y, q < 0.2 ? C[6] : col, Math.min(0.9, a * 1.3 + 0.2));
    }
    // the glow that goes with it: 2.7 to 8.4 to 6.7 px across, orange then white
    const gd = (q < 0.5 ? 2.7 + (8.4 - 2.7) * (q / 0.5) : 8.4 - (8.4 - 6.7) * ((q - 0.5) / 0.5)) * k, ga = Math.sin(q * Math.PI) * 0.12;
    p.disc(ox, oy, gd / 2, q < 0.4 ? mix(ORANGE, C[5], q / 0.4) : C[5], (d) => ga * (1 - d * d));
    p.glow(ox, oy, gd, C[4], 0.5 * ga);
  }
}
