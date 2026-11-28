import { hex, mix, TAU, WHITE } from "../../core/index.js";

// Shared by the hunter's two head states (files starting with _ are helpers, not effects): sap_state_head.m2 (Concussive Shot's daze)
// and confused_state_head.m2 (Scatter Shot's confusion) are one mesh in two skins: four quads round a ring about a quarter of a
// yard in radius, each over a soft glow (purple_glow, yellow_glow3), the ring turning once every 1.83 s about the head (bone 1,
// 358 degrees in 1833 ms) and rocking as it goes (bone 0, 56 degrees in 2 s), popping in from nothing to one and a half times its
// size and back to one in the first 0.43 s. The daze's quads are a gold star tinted cyan, the confusion's are the four glyphs of
// one texture, @ # ? !, in white over a blue glow.
// On purpose: the ring is drawn as wide as a head (9 px) and slanted, the far half passing behind the head dimmer, so it reads
// from the side; the pop-in is left out (the loop is held, and a loop cannot play an entrance).

export const TURN = 1.8333;

/** Where the i-th of `n` quads of the ring is at time t: its screen position, whether it passes in front and its depth 0..1. */
export function ringAt(t, i, n, h) {
  const th = TAU * (t / TURN + i / n), cy = -h - 4 + Math.sin(TAU * (t / TURN) * 0.5) * 0.6;
  const rx = 9, ry = 3.2;
  return { th, x: Math.cos(th) * rx, y: cy + Math.sin(th) * ry, near: Math.sin(th) >= 0, depth: (Math.sin(th) + 1) / 2 };
}

/** A glyph from rows of `#` and `.` at (x, y) (its middle), in colour c. */
export function glyph(p, rows, x, y, c, a = 1) {
  const w = rows[0].length, h = rows.length;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (rows[j][i] === "#") p.dot(Math.round(x - w / 2 + i), Math.round(y - h / 2 + j), c, a);
}

const STAR = ["..#..", ".###.", "#####", ".###.", ".#.#."];

/** The client's gold star (the daze's quad), tinted by the ramp: a five-pointed star with a lit middle, a plus when it is far (`big` false). */
export function star(p, x, y, C, a, big) {
  const X = Math.round(x), Y = Math.round(y);
  if (!big) {
    p.dot(X, Y, C[6], a);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) p.dot(X + dx, Y + dy, C[4], a);
    return;
  }
  for (let j = 0; j < 5; j++) for (let i = 0; i < 5; i++) if (STAR[j][i] === "#") p.dot(X - 2 + i, Y - 2 + j, j === 2 && i > 0 && i < 4 ? C[6] : j > 0 && j < 4 && i > 0 && i < 4 ? C[5] : C[4], a);
  p.dot(X, Y, WHITE, a);
}
export { mix, hex };
