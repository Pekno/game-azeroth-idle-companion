import { wake, projectile, SHOT_OPTIONS } from "./_shots.js";

// The hunter's Tranquilizing Shot in flight, read from the classic client's own model (spells/blindingshot_missile.m2, a particle
// model attached to the ammo): a pale blue glow (genericglow5, #7e9bf6 to #8bd0f7 to white) left along the path, two specks (cream
// and yellow going to pale blue and white), a wake of dots going from a light sky blue through cream to white, and a thin white
// ribbon. A cold, bright, nearly white comet: the arcane shot's shape in the colours of daylight.

const D = 0.6;

export const meta = {
  name: "Tranquilizing Shot (client)",
  desc: "An arrow with the client's blinding-shot lights: pale blue glows, a wake of sky-blue and cream dots lightening to white, a thin ribbon. Head at the origin, flying right.",
  tags: ["classic", "projectile", "missile", "arrow", "bullet", "hunter", "tranquilizing shot", "shot", "directional", "loop"],
  size: [64, 24],
  origin: [54, 12],
  duration: D,
  loop: true,
  fps: 30,
  bg: "dark",
  // speed: px a second (how fast the wake falls behind); tail: its length; shape: "arrow" or "bullet" (a gun's slug)
  options: { ...SHOT_OPTIONS },
};

/** The client's colours: the glow, the two specks, the wake, the ribbon. */
export const BLINDING = {
  halo: ["#7e9bf6", "#8bd0f7", "#ffffff"],
  haloA: [0.19, 0.77, 0],
  flares: [["#ebe59f", "#ecddc6", "#ffffff"], ["#ede500", "#5eb9ed", "#ffffff"]],
  spark: ["#add7ff", "#f8f9e7", "#f5f5ec"],
  sparkA: [0.39, 1, 0.2],
  sparkW: [1.7, 1, 0.3],
  ribbon: "#ffffff",
  ribbonA: 0.25,
};

export function draw(p, t, o) {
  wake(p, t, o, BLINDING);
  projectile(p, t, o);
}
