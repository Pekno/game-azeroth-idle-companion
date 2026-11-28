import { pawStrike, CLAW } from "./_claws.js";

// A cat's paw raking (Rake), the owner's rework (2026-11-25: "rather a bear paw animation" / "a cat paw animation"; the client's own model of it, maul.m2 / rake.m2, is a ghost panther's head, which he did not want):
// a paw raised behind and above the striker comes down in an arc through the one struck, with ghost images trailing it, then claw gashes tear open where it lands
// (four fine ones, long curved claws, the panther's slate skin) with the blood spray. Origin: the striker's feet, facing right; `reach` is where the paw lands.

export const meta = {
  name: "Rake",
  desc: "A cat's paw raised behind the striker rakes down through the target, four fine claw gashes tearing open where it lands, blood flying. Facing right.",
  tags: ["classic", "druid", "feral", "rake", "cat", "panther", "paw", "claw", "blood", "directional", "one-shot"],
  size: [104, 88],
  origin: [20, 56],
  duration: 0.95,
  loop: false,
  fps: 30,
  bg: "dark",
  // reach: x of the paw when it lands (px from the feet); palette: the blood and claw ramp
  options: { palette: CLAW, reach: 34, seed: 6 },
};

export function draw(p, t, o) {
  pawStrike(p, t, o, "cat", 1.42, 24);
}
