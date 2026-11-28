import { fit, rng, smooth, TAU, WHITE } from "../../core/index.js";
import { tdot } from "./_lib.js";
import { HEAL_GOLD, pxOf, scr, axisOf, travel, keyed, births, glint } from "./_priest-heals.js";

// Renew held on the healed, read from the classic client's own aura (spells/renew_base.m2, at the base of the healed, its 1.87 s "Hold"
// sequence looping): four emitters in time with one pulse a loop that peaks 0.63 s in and is calm by 1.17 s (the rate climbs from 16 to 21
// a second and falls to 6, and the spawn area opens from 0.15 to 0.7 yard and closes): gold dust (yellow_glow3a, 0.4 px, orange to white,
// 21 px/s up) off the shoulders at 1.43 yards, a second plane of tiny eight-rayed stars (star8b, #ff9c00 to #feff9c) over the head at 2.24
// yards, a third emitter of those stars that turns once about the forward axis in 1.33 s and throws them 26 px/s, and a column of dim
// stars (yellow_star_dim, 15 px/s, 1.2 s, 16 a second for the second half of the pulse) rising off the hips at 0.73 yard. A gentle shimmer of
// gold round the head and shoulders that breathes once a loop.
// On purpose: the client's specks are under a pixel, so the dust is drawn as 1 px dots and the stars as 2 to 3 px glints, twice as many; the
// turning emitter turns once in the loop (1.87 s), not in 1.33 s, so the loop has no seam; the crown rides 4 px higher (the body is 28 px, the
// client's 2 yards are 24) so it clears the head; the glow on the chest is a little lit.

const D = 1.867;

export const meta = {
  name: "Renew, lasting",
  desc: "Renew held on an ally: gold dust and little stars shimmer round the head and shoulders, swelling and calming once a pulse, dim stars rising off the hips. Loops.",
  tags: ["classic", "holy", "heal", "hot", "renew", "priest", "aura", "character", "loop"],
  size: [56, 80],
  origin: [28, 66],
  duration: D,
  loop: true,
  fps: 30,
  bg: "ground",
  actor: 2,
  options: { palette: HEAL_GOLD, h: 28, density: 1, seed: 6 },
};

/** The pulse's strength over the loop: the client's rate keys (16, 21 at 0.63 s, 6 at 1.17 s, 16) as 0..1. */
const RATE = [[0, 15.9], [0.634, 20.9], [1.167, 5.9], [1.867, 15.9]];
const PULSE = (t) => keyed(RATE, t) / 20.9;

/** A particle born at tb that lives `life`, as seen at t in a loop of D: its age, or -1 when it is not alive. */
function age(t, tb, life) {
  const a = (((t - tb) % D) + D) % D;
  return a < life ? a : -1;
}

function layer(p, t, o, back) {
  const C = fit(o.palette, 8), px = pxOf(o.h), S = o.seed;
  const pulse = PULSE(t), ph = (t / D) * TAU;
  if (!back) {
    // the breath of light on the shoulders and over the head
    p.glow(0, -1.43 * px, 14, C[3], 0.06 + 0.12 * pulse);
    p.glow(0, -2.1 * px, 10, C[4], 0.05 + 0.11 * pulse);
  }

  // the gold dust off the shoulders: 1 px dots rising 21 px/s for 0.78 s, drag 0.5, the plane opening and closing with the pulse
  births(RATE, 0, D, 0.9 * o.density).forEach((tb, i) => {
    const a = age(t, tb, 0.78);
    if (a < 0) return;
    const R = rng(S, i, 3), q = a / 0.78, w = keyed([[0, 0.15], [0.1, 0.7], [0.533, 0.15], [1.867, 0.15]], tb) + 0.1;
    const [x, y, d] = scr(px, R.range(-w, w) * 0.5, R.range(-w, w) * 0.5, 1.43 + travel(1.778, 0.5, a));
    if (d > 0 !== back) return;
    tdot(p, x, y, q < 0.3 ? C[6] : q < 0.7 ? C[4] : C[3], Math.sin(q * Math.PI) ** 0.7 * (back ? 0.65 : 0.95));
  });

  // the crown: tiny eight-rayed stars over the head, falling a little as they fade (the plane opens to 0.9 yard and closes)
  births([[0, 21.8], [0.067, 26.8], [0.667, 11.8], [1.867, 21.8]], 0, D, 0.8 * o.density).forEach((tb, i) => {
    const a = age(t, tb, 0.78);
    if (a < 0) return;
    const R = rng(S + 1, i, 5), q = a / 0.78, w = keyed([[0, 0.32], [0.067, 0.88], [0.667, 0.32], [1.867, 0.32]], tb) * 0.5;
    const [x, y, d] = scr(px, R.range(-w, w) * 1.4, R.range(-w, w), 2.65 + R.range(-0.1, 0.2) - travel(0.6, 0.5, a) * 0.5);
    if (d > 0 !== back) return;
    const s = Math.sin(q * Math.PI);
    if (s > 0.6 && R.chance(0.35)) glint(p, x, y, 1 + s, C, s * (back ? 0.6 : 0.9), true);
    else tdot(p, x, y, q < 0.4 ? WHITE : C[5], s * (back ? 0.6 : 0.9));
  });

  // the turning emitter: stars thrown along an axis that turns once a loop, a second long at 26 px/s
  births([[0, 14], [D, 14]], 0, D, 0.5 * o.density).forEach((tb, i) => {
    const a = age(t, tb, 1);
    if (a < 0) return;
    const R = rng(S + 2, i, 7), q = a / 1, th = (tb / D) * TAU + R.range(-0.3, 0.3), ax = axisOf(th);
    const d = travel(2.133, 0, a), area = 0.3;
    const rx = R.range(-0.55, 0.55), ry = R.range(-area, area);
    const [x, y, dp] = scr(px, rx + ax[0] * d * 0.3, ry * Math.cos(th) + ax[1] * d * 0.6, 0.9 + R.range(0, 0.7) + Math.abs(ax[2]) * d * 0.5);
    if (dp > 0 !== back || y > 0) return;
    glint(p, x, y, 1 + 1.2 * Math.sin(q * Math.PI), C, Math.sin(q * Math.PI) ** 0.9 * (back ? 0.6 : 0.9), true);
  });

  // the dim stars: a column off the hips, 15 px/s for 1.2 s, in the second half of the pulse (0.53 to 1.13 s)
  births([[0.53, 16], [1.13, 16]], 0.53, 1.13, 0.9 * o.density).forEach((tb, i) => {
    const a = age(t, tb, 1.19);
    if (a < 0) return;
    const R = rng(S + 3, i, 9), q = a / 1.19;
    const [x, y, d] = scr(px, R.range(-0.27, 0.27), R.range(-0.27, 0.27), 0.73 + 1.244 * a);
    if (d > 0 !== back) return;
    glint(p, x, y, 1.2 + 1.4 * Math.sin(q * Math.PI), C, Math.sin(q * Math.PI) * (back ? 0.6 : 0.9));
  });
}

export function drawBack(p, t, o) {
  layer(p, t, o, true);
}

export function draw(p, t, o) {
  layer(p, t, o, false);
}
