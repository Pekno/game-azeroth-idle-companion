import { fit } from "../../core/index.js";
import { SUNDER, converge } from "./_warrior-strikes.js";

// Read from the client's sunder_impact_chest.m2 (Sunder Armor): blue-violet motes (flare, #4e00a6 to #9e1df0) fly in to the chest from a
// sphere about a yard wide for half a second, then at 500 ms a small burst of violet sparks flies out and a blue ring (shockwave10b2,
// #3a13ff) runs out to 17 px wide. Changes on purpose: the pop comes at 0.42 s instead of 0.5 (the gathering is short enough to read as
// one blow), a white flash at the pop, the burst's streaks and the ring slightly bigger.

const D = 1;

export const meta = {
  name: "Sunder hit",
  desc: "Blue-violet motes gather in on the chest, then pop: a white flash, violet sparks flung out and a blue ring running out. Sunder Armor.",
  tags: ["classic", "warrior", "melee", "impact", "sunder armor", "armor", "debuff", "gather", "ring", "violet", "one-shot"],
  size: [56, 56],
  origin: [28, 28],
  duration: D,
  loop: false,
  fps: 30,
  bg: "dark",
  // origin = the point struck (the chest). palette: the client's blue-violet; size: scale; pop: when the motes arrive and it bursts (s)
  options: { palette: SUNDER, size: 1, pop: 0.42, seed: 5 },
};

const RING = ["#2a10d8", "#6a50ff"];

export function draw(p, t, o) {
  converge(p, t, o, fit(o.palette, 8), RING);
}
