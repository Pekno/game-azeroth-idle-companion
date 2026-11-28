import { fit, rng } from "../../core/index.js";
import { tdot } from "./_lib.js";

// A sleep held on a head (Wyvern Sting's), read from the classic client's own state model (spells/sleep_state_head.m2, a 3.2 s stand
// and a 3.2 s hold over the target's head): three flat letters Z (green64, green #00e500 with a white core and a halo of green_glow2),
// each 0.4 yard tall, rise off the head one after the other (their bones start 0.6 s apart): a Z comes up from just under the head attach
// to a yard above it in two seconds, swinging a third of a yard out to the side and back, fading in as it leaves and out as it goes.
// On purpose: the letters are 6 by 7 px with a dark rim (the model's are 5 px tall and soft), and a Z is born every 1.07 s so that
// there are always two or three in the air.

const D = 3.2;

/** The client's sleep greens, dark to bright (#00e500 is its letter). */
export const SLEEP = ["#021a04", "#06430c", "#08882a", "#00b81e", "#00e500", "#5cff7a", "#b6ffc2", "#f2fff4"];

export const meta = {
  name: "Sleep, lasting",
  desc: "A sleep held on a head: green letters Z rise off it one after the other, swinging aside and back, fading in and out, each in a halo. Loops. Wyvern Sting.",
  tags: ["classic", "hunter", "wyvern sting", "sleep", "zzz", "debuff", "control", "character", "loop"],
  size: [56, 84],
  origin: [28, 68],
  duration: D,
  loop: true,
  fps: 30,
  bg: "dark",
  actor: 2,
  // h: the body's height (feet at the origin)
  options: { palette: SLEEP, h: 28, seed: 31 },
};

// the letter, from its top-left corner: five wide, six tall
const Z = ["#####", "...##", "..##.", ".##..", "##...", "#####"];

function letter(p, x, y, C, a) {
  // the dark rim first, so the letter reads on any ground, then the green, then a white core down the diagonal
  for (let r = 0; r < Z.length; r++) {
    for (let c = 0; c < Z[r].length; c++) {
      if (Z[r][c] !== "#") continue;
      for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) tdot(p, x + c + dx, y + r + dy, C[1], a * 0.8);
    }
  }
  for (let r = 0; r < Z.length; r++) {
    for (let c = 0; c < Z[r].length; c++) {
      if (Z[r][c] !== "#") continue;
      const edge = r === 0 || r === Z.length - 1;
      tdot(p, x + c, y + r, edge ? C[5] : C[4], a);
    }
  }
  tdot(p, x + 2, y + 2, C[7], a * 0.9);
  tdot(p, x + 3, y + 3, C[6], a * 0.8);
}

export function draw(p, t, o) {
  const C = fit(o.palette, 8), hy = -o.h * 0.84;
  // the head's own faint green breath behind the letters
  for (let k = 0; k < 3; k++) {
    const age = (((t - (k * D) / 3) % D) + D) % D, u = age / 2.0;
    if (u >= 1) continue;
    const R = rng(o.seed, k), sway = 3.7 * Math.sin(u * Math.PI) * (k % 2 ? -1 : 1);
    // fade in over the first third, out over the rest
    const a = u < 0.3 ? u / 0.3 : 1 - (u - 0.3) / 0.7;
    const x = Math.round(-2.5 + sway + R.range(-0.6, 0.6)), y = Math.round(hy - 3 - u * 16);
    p.glow(x + 2.5, y + 3, 8, C[3], 0.35 * a);
    letter(p, x, y, C, Math.min(1, a * 1.25));
    p.light(x + 2.5, y + 3, C[5], 0.3 * a);
    // a mote shed behind it now and then
    if (u > 0.15 && u < 0.85 && Math.floor(age * 30) % 4 === 0) tdot(p, x + 2 + R.range(-2, 2), y + 8 + R.range(0, 2), C[5], a * 0.7);
  }
}
