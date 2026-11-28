import { fit, TAU, WHITE, hex, mix, rng } from "../../core/index.js";
import { tdot } from "./_lib.js";

// Rockbiter Weapon taken by the shaman (the owner, 2026-11-25: "shouldn't cast greenish flies, but a small green glowing rock turning around the
// caster"): the nature school's green, a small rough stone of grey earth lit green from within, circling the body at chest height a little
// seen from above (the far half of the circle behind the body, the near half in front), three turns in 2.4 s, a faint green trail of motes behind it,
// rising in and sinking out. Not read from a client model: the client's Rockbiter Weapon has the nature hand and the weapon's own glow, the
// stone is the owner's. The stone is 4 to 5 px, its glow soft, so it does not clutter the fight.

const D = 2.4, TURNS = 3;

/** The nature green, dark to bright. */
export const ROCK_GREEN = ["#06200a", "#0f4a16", "#1f8a26", "#3fd23a", "#7cf04e", "#b6ff7a", "#e4ffc0", "#ffffff"];

export const meta = {
  name: "Rockbiter orbit",
  desc: "A small stone glowing green from within turns round the caster at chest height, three times, a faint trail of green motes behind it.",
  tags: ["classic", "nature", "shaman", "rockbiter weapon", "imbue", "stone", "orbit", "buff", "character", "one-shot"],
  size: [56, 60],
  origin: [28, 46],
  duration: D,
  loop: false,
  fps: 30,
  bg: "ground",
  actor: 2,
  // h: the body's height (px); size: scale of the orbit
  options: { palette: ROCK_GREEN, h: 28, size: 1, seed: 7 },
};

const STONE = ["#2a2c26", "#4a4e44", "#7a7e70", "#a8ac9a"].map(hex);

/** A stone's place at time t: [x, y, near]. */
function at(t, cy, rx, ry) {
  const a = (t / D) * TURNS * TAU;
  return [Math.cos(a) * rx, cy + Math.sin(a) * ry, Math.sin(a) > 0];
}

function pass(p, t, o, back) {
  const C = fit(o.palette, 8), z = o.size, cy = -o.h * 0.55, rx = 11 * z, ry = 4.2 * z;
  const env = Math.min(1, t / 0.25) * Math.min(1, (D - t) / 0.3);
  if (env <= 0.02) return;
  // the trail: motes left behind on the circle, fading
  for (let k = 1; k <= 9; k++) {
    const [x, y, near] = at(t - k * 0.035, cy, rx, ry);
    if (near === back) continue;
    const a = env * (1 - k / 10) * 0.8;
    tdot(p, x, y, k < 4 ? C[5] : C[4], a);
    if (k % 3 === 0) p.light(x, y, C[3], 0.2 * a);
  }
  const [x, y, near] = at(t, cy, rx, ry);
  if (near === back) return;
  const dim = back ? 0.75 : 1, R = rng(o.seed, Math.floor(t * 30), 3);
  // the glow from within, breathing, then the stone: a rough lump of three pixels across with a lit side
  const pulse = 0.85 + 0.15 * Math.sin(t * 14);
  p.glow(x, y, 6.5 * z * pulse, C[3], 0.42 * env * dim);
  p.glow(x, y, 3 * z, C[5], 0.4 * env * dim);
  const bits = [[0, 0, 2], [-1, 0, 1], [1, 0, 2], [0, -1, 3], [0, 1, 0], [1, 1, 1], [-1, -1, 2]];
  for (const [dx, dy, s] of bits) p.dot(x + dx, y + dy, mix(STONE[s], C[3], 0.35), env * dim);
  // the green seams lit in it, a spark of white now and then
  p.dot(x, y, C[6], env * dim);
  if (R.chance(0.25)) tdot(p, x + R.range(-2, 2), y - R.range(1, 3), WHITE, env * dim * 0.8);
}

export function drawBack(p, t, o) {
  pass(p, t, o, true);
}

export function draw(p, t, o) {
  pass(p, t, o, false);
}
