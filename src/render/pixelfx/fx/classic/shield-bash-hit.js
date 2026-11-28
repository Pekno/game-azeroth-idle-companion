import { fit } from "../../core/index.js";
import { BASH, implode } from "./_warrior-area.js";

// Shield Bash and Shield Slam landing on a chest, read from the classic client's own impact (spells/shieldbash_impact_chest.m2): a
// sphere of tiny gold sparks about two yards across (glowball: 400 a second for a quarter of a second, flying inward at 73 px/s, gold
// #d2cb00 going dark red #ae0000) closes onto the chest, then a pop of round star flares (the flare texture, 3 to 5 px, gold to dark
// red) is thrown out all round, slowing and thinning.
// On purpose: the client lets the flares go off 0.43 s into its sequence; here they pop as the sparks arrive (0.22 s), so the blow
// lands when the sparks do; the sparks are drawn as streaks pointing back to where they came from, and a white heart is added to the
// pop so it reads at 1x.

const D = 0.7;

export const meta = {
  name: "Shield Bash hit",
  desc: "A shield blow on a chest: a sphere of gold sparks closes onto it in a quarter of a second, then a pop of gold-red star flares is thrown out all round.",
  tags: ["classic", "warrior", "shield bash", "shield slam", "impact", "hit", "physical", "one-shot"],
  size: [64, 56],
  origin: [32, 28],
  duration: D,
  loop: false,
  fps: 30,
  bg: "dark",
  // palette: the client's gold to red by default; size: scale of the whole burst
  options: { palette: BASH, size: 1, seed: 21 },
};

export function draw(p, t, o) {
  const C = fit(o.palette, 8), z = o.size;
  implode(p, t, C, o.seed, { r: 22 * z, sy: 1, n: 34, pop: 0.22, flares: 18, reach: 17 * z });
}
