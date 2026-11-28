import { fit } from "../../core/index.js";
import { ringAt, glyph, TURN } from "./_head-states.js";

// A confusion held on a head, read from the classic client's own state model (spells/confused_state_head.m2, Scatter Shot's aura):
// the four glyphs of one texture, @ # ? !, in white (each over a blue #3636ff glow) circling the head on a ring, once every 1.83 s.
// See _head-states.js for the model and what is changed on purpose.

export const meta = {
  name: "Confused (client)",
  desc: "A confusion held on a head: four white glyphs, @ # ? !, circle it on a slanted ring over blue glows once every 1.8 s, the far ones behind dimmer. Loops.",
  tags: ["classic", "confused", "disorient", "glyphs", "debuff", "scatter shot", "hunter", "loop"],
  size: [48, 64],
  origin: [24, 54],
  duration: TURN,
  loop: true,
  fps: 30,
  bg: "dark",
  actor: 2,
  // h: the body's height (feet at the origin); palette: the glows' ramp (the client's blue by default)
  options: { palette: ["#06062a", "#0c0c5a", "#1a1a9a", "#2a2ad8", "#3636ff", "#8c8cff", "#cfcfff", "#ffffff"], h: 28, seed: 3 },
};

const GLYPHS = [
  [".###.", "#...#", "#.###", "#.#.#", ".####"],
  [".#.#.", "#####", ".#.#.", "#####", ".#.#."],
  ["###", "..#", ".##", "...", ".#."],
  ["#", "#", "#", ".", "#"],
];

export function draw(p, t, o) {
  const C = fit(o.palette, 8);
  for (let i = 0; i < 4; i++) {
    const s = ringAt(t, i, 4, o.h), a = s.near ? 1 : 0.55;
    p.glow(s.x, s.y, s.near ? 6 : 4.5, C[4], 0.4 * a);
    p.disc(s.x, s.y, s.near ? 3.2 : 2.6, C[3], 0.22 * a);
    glyph(p, GLYPHS[i], s.x, s.y, s.near ? C[7] : C[6], a);
  }
}
