import { fit, cycle, TAU } from "../../core/index.js";
import { tdot } from "./_lib.js";
import { FEAR, skull, runeRing, tendrils } from "./_priest-fear.js";

// Fear, lasting (Psychic Scream's, Fear's): the Hold of the classic client's fear state on the feared body (spells/fear_state_base.m2 at
// the base and spells/fear_state_head.m2 at the head). Over the head a violet skull hovers in the middle of a rune circle that turns
// once every 1.07 s (the client's rune quad, standing upright, a deep violet under the model's #90008b tint; the skull is its #9578ff);
// the skull trembles in quick steps and chatters; at the head itself a star of curved violet tendrils (shockwave9, #c123fb then
// #ab22eb, going gold as it dies) grows and fades in 0.7 s, once every 1.07 s. Here the whole thing hangs a skull's height over the head
// instead of the client's three yards, and the skull and the runes are larger, so that it reads on a 28 px body. Loops (two turns).

const D = 2.134, PULSE = 1.067, LIFE = 0.69;

export const meta = {
  name: "Fear, lasting",
  desc: "A fear held on a head: a violet skull trembling and chattering in the middle of a turning rune circle above it, a star of violet tendrils pulsing at the head. Loops.",
  tags: ["classic", "priest", "psychic scream", "fear", "debuff", "skull", "runes", "shadow", "character", "loop"],
  size: [60, 90],
  origin: [30, 74],
  duration: D,
  loop: true,
  fps: 30,
  bg: "dark",
  actor: 2,
  // h: the body's height; palette: the skull's tones, dark to bright
  options: { palette: FEAR, h: 28, seed: 52 },
};

export function drawBack(p, t, o) {
  const C = fit(o.palette, 8), ky = -o.h - 12;
  // the dark pall behind the circle and the far half of it
  runeRing(p, 0, ky, 7, 11.5, (t / PULSE) % 1, 0.9, true);
  p.glow(0, ky, 13, C[2], 0.14);
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8), h = o.h, ky = -h - 12, hy = -h * 0.82;
  // the skull: trembling in quick steps, bobbing a little, its jaw chattering
  const step = Math.floor(t * 30), shake = [0, 1, 0, -1][step % 4] * 0.6, bob = Math.sin((t / D) * TAU) * 0.8;
  const open = Math.floor(t * 15) % 2;
  skull(p, shake, ky + bob, open, 1, C);
  runeRing(p, 0, ky, 7, 11.5, (t / PULSE) % 1, 1, false);

  // the tendril star at the head, once a pulse
  const age = t % PULSE;
  if (age < LIFE) {
    const q = age / LIFE, a = Math.min(1, q * 6) * (1 - q * q);
    tendrils(p, 0, hy, q, 3, 10, t * 0.5, a);
  }

  // violet sparks shaken off the skull, the client's gradient64flipa streaks
  cycle(t, D, 6, o.seed, 0.5, (age2, L, R) => {
    const q = age2 / L, a = R.range(0, TAU), d = 5 + q * R.range(8, 14), al = Math.sin(q * Math.PI);
    const x = Math.cos(a) * d, y = ky + Math.sin(a) * d * 0.9;
    tdot(p, x, y, q < 0.4 ? C[6] : C[4], al);
    if (q < 0.6) tdot(p, x - Math.cos(a), y - Math.sin(a) * 0.9, C[3], al * 0.7);
    p.light(x, y, C[4], 0.25 * al);
  });
}
