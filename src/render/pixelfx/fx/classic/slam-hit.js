import { fit } from "../../core/index.js";
import { SLAM, implode } from "./_warrior-area.js";

// Slam and Concussion Blow landing on a chest, read from the classic client's own impact (spells/slam_impact_chest.m2): the same
// build as the shield blows (a ring of tiny sparks drawn in from two yards out onto the chest in a quarter of a second, then a pop
// of round star flares) in blue, #0092e6 deep to #0047fa and #1800c8 with a pale #91d0ee heart; its emitters spread over 180 degrees
// by 0, so the sparks come in on a disc standing round the chest rather than a ball.
// On purpose: the flares pop as the sparks arrive (0.22 s, the client waits 0.43 s), and a white heart is added to the pop.

const D = 0.7;

export const meta = {
  name: "Slam hit",
  desc: "A heavy blow on a chest: a disc of blue sparks closes onto it in a quarter of a second, then a pop of blue star flares is thrown out all round.",
  tags: ["classic", "warrior", "slam", "concussion blow", "impact", "hit", "physical", "one-shot"],
  size: [64, 56],
  origin: [32, 28],
  duration: D,
  loop: false,
  fps: 30,
  bg: "dark",
  // palette: the client's blue by default; size: scale of the whole burst
  options: { palette: SLAM, size: 1, seed: 22 },
};

export function draw(p, t, o) {
  const C = fit(o.palette, 8), z = o.size;
  implode(p, t, C, o.seed, { r: 22 * z, sy: 0.45, n: 34, pop: 0.22, flares: 18, reach: 17 * z });
}
