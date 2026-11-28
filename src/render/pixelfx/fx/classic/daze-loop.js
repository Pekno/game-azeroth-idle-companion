import { fit } from "../../core/index.js";
import { ringAt, star, TURN } from "./_head-states.js";

// A daze held on a head, read from the classic client's own state model (spells/sap_state_head.m2, Concussive Shot's aura): four
// gold stars (the star texture, tinted cyan #00eaf3, each over a white glow) circling the head on a ring, once every 1.83 s. See
// _head-states.js for the model and what is changed on purpose.

export const meta = {
  name: "Daze (client)",
  desc: "A daze held on a head: four small cyan stars circle it on a slanted ring once every 1.8 s, the far ones passing behind dimmer. Loops.",
  tags: ["classic", "daze", "stars", "debuff", "concussive shot", "hunter", "slow", "loop"],
  size: [48, 64],
  origin: [24, 54],
  duration: TURN,
  loop: true,
  fps: 30,
  bg: "dark",
  actor: 2,
  // h: the body's height (feet at the origin); palette: the stars' ramp (the client's cyan by default)
  options: { palette: ["#001a24", "#003a4a", "#007a92", "#00bcd0", "#00eaf3", "#a0f8ff", "#d8fdff", "#ffffff"], h: 28, seed: 3 },
};

export function draw(p, t, o) {
  const C = fit(o.palette, 8);
  for (let i = 0; i < 4; i++) {
    const s = ringAt(t, i, 4, o.h), a = s.near ? 1 : 0.6;
    p.glow(s.x, s.y, s.near ? 6 : 4.5, C[4], 0.35 * a);
    star(p, s.x, s.y, C, a, s.near);
  }
}
