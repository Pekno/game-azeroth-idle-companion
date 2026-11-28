import { wake, projectile, SHOT_OPTIONS } from "./_shots.js";

// The hunter's Multi-Shot in flight, read from the classic client's own model (spells/multishot_missile.m2, a particle model
// attached to the ammo, no glow of its own): two specks (yellow through orange to blue) spinning off the path, a wake of dots
// (a flare, 100 a second) going from blue through gold to orange as they age, a broader white ribbon (2 px, a third alpha). Where
// the arcane shot is a violet comet this is a golden spark trail, and its blue start gives the head a cold rim.

const D = 0.6;

export const meta = {
  name: "Multi-Shot (client)",
  desc: "An arrow in flight with the client's Multi-Shot lights: a wake of dots going blue, gold, orange, yellow and blue specks and a broad pale ribbon. Head at the origin, flying right.",
  tags: ["classic", "projectile", "missile", "arrow", "bullet", "hunter", "multi-shot", "shot", "directional", "loop"],
  size: [64, 24],
  origin: [54, 12],
  duration: D,
  loop: true,
  fps: 30,
  bg: "dark",
  // speed: px a second (how fast the wake falls behind); tail: its length; shape: "arrow" or "bullet" (a gun's slug)
  options: { ...SHOT_OPTIONS },
};

/** The client's colours: the two specks, the wake, the ribbon (the model has no glow). */
export const MULTISHOT = {
  halo: null,
  flares: [["#ebd800", "#f9a828", "#4190f2"], ["#ede500", "#ffbe0e", "#1e9de6"]],
  spark: ["#2897ff", "#f7d90f", "#d28500"],
  sparkA: [0.39, 1, 0.2],
  sparkW: [1.7, 1, 0.3],
  ribbon: "#fff4c8",
  ribbonA: 0.3,
};

export function draw(p, t, o) {
  wake(p, t, o, MULTISHOT);
  projectile(p, t, o);
}
