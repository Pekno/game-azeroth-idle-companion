import { fit } from "../../core/index.js";
import { LUST, lustHand } from "./_rogue-bleeds.js";

// The rogue's held hand, read from the classic client's own bloodlust_state_hand.m2 (a "state" model, kept on the hand while an aura
// lasts: Riposte's parry window): a red glow breathing on the hand, red cloud wisps curling off it and shrinking, and a few slow
// gold motes cooling to red, over and over. The same look as bloodlust-hand, one second a turn, seamless.

export const meta = {
  name: "Bloodlust hand, held",
  desc: "A rogue's hand held charged with blood: a red glow breathing on it, red wisps curling off and gold motes cooling to red. Loops.",
  tags: ["classic", "rogue", "blood", "hand", "aura", "riposte", "physical", "loop"],
  size: [44, 44],
  origin: [22, 24],
  duration: 1,
  loop: true,
  fps: 30,
  bg: "dark",
  options: { palette: LUST, seed: 3 },
};

export function draw(p, t, o) {
  lustHand(p, t, fit(o.palette, 8), o.seed, 1);
}
