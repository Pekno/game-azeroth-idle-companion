import { pawStrike, CLAW } from "./_claws.js";

// A bear's paw mauling (Maul), the owner's rework (2026-11-25: "rather a bear paw animation" / "a cat paw animation"; the client's own model of it, maul.m2 / rake.m2, is a ghost bear's head, which he did not want):
// a paw raised behind and above the striker comes down in an arc through the one struck, with ghost images trailing it, then claw gashes tear open where it lands
// (three broad ones, blunt claws, the bear's brown skin) with the blood spray. Origin: the striker's feet, facing right; `reach` is where the paw lands.

export const meta = {
  name: "Maul",
  desc: "A bear's paw raised behind the striker comes down through the target, three broad claw gashes tearing open where it lands, blood flying. Facing right.",
  tags: ["classic", "druid", "feral", "maul", "bear", "paw", "claw", "blood", "directional", "one-shot"],
  size: [104, 88],
  origin: [20, 56],
  duration: 0.95,
  loop: false,
  fps: 30,
  bg: "dark",
  // reach: x of the paw when it lands (px from the feet); palette: the blood and claw ramp
  options: { palette: CLAW, reach: 34, seed: 3 },
};

export function draw(p, t, o) {
  pawStrike(p, t, o, "bear", 1.3, 24);
}
