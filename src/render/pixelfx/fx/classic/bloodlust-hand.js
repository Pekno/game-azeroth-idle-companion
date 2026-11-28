import { fit, seg, smooth } from "../../core/index.js";
import { LUST, lustHand } from "./_rogue-bleeds.js";

// The rogue's cast hand, read from the classic client's own bloodlust_state_hand.m2 (Rupture's and Expose Armor's cast, a second): a
// red glow breathing on each hand, red cloud wisps curling off it and shrinking, and a few slow gold motes that cool to red.
// The model is a "state" (a held aura model: Riposte keeps it on the hand while the parry window lasts), so bloodlust-hand-loop holds
// the same look; this one-shot is the cast's, it comes up, smoulders for the model's second and dies away. Both hands: play it twice.

const D = 1;

export const meta = {
  name: "Bloodlust hand",
  desc: "A rogue's hand charged with blood: a red glow breathing on it, red wisps curling off and gold motes cooling to red, for a second.",
  tags: ["classic", "rogue", "blood", "hand", "cast", "rupture", "expose armor", "physical", "one-shot"],
  size: [44, 44],
  origin: [22, 24],
  duration: D,
  loop: false,
  fps: 30,
  bg: "dark",
  options: { palette: LUST, seed: 3 },
};

export function draw(p, t, o) {
  const C = fit(o.palette, 8);
  lustHand(p, t, C, o.seed, smooth(0, 0.18, t) * (1 - smooth(0.7, 1, t)));
}
