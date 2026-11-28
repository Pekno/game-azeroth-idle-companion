import { fit } from "../../core/index.js";
import { DISARM, converge } from "./_warrior-strikes.js";

// Read from the client's disarm_impact_chest.m2 (Disarm): the same model as Sunder Armor's without the ring and in red: red motes
// (flare, #a30000 to #e60202) fly in to the chest from a sphere about a yard wide for half a second, then at 500 ms a small burst
// of bright red (#ff1d1d) sparks flies out. The client plays it again, with the hand's bloodlust, when the disarm ends.
// Changes on purpose: the pop comes at 0.42 s, and a white flash at the pop.

const D = 0.85;

export const meta = {
  name: "Disarm hit",
  desc: "Red motes gather in on the chest, then pop: a white flash and bright red sparks flung out. Disarm.",
  tags: ["classic", "warrior", "melee", "impact", "disarm", "debuff", "gather", "red", "one-shot"],
  size: [56, 56],
  origin: [28, 28],
  duration: D,
  loop: false,
  fps: 30,
  bg: "dark",
  // origin = the point struck (the chest). palette: the client's red; size: scale; pop: when the motes arrive and it bursts (s)
  options: { palette: DISARM, size: 1, pop: 0.42, seed: 8 },
};

export function draw(p, t, o) {
  converge(p, t, o, fit(o.palette, 8), null);
}
