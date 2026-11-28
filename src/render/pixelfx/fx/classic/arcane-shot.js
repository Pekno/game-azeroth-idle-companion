import { wake, projectile, SHOT_OPTIONS } from "./_shots.js";

// The hunter's arcane missile, read from the classic client's own model (spells/arcaneshot_missile.m2, Arcane Shot, Concussive
// Shot and Aimed Shot's flight, a particle model attached to the ammo): violet glows (genericglow5, #1622a8 through #4e21c9 to
// #cb67ff) drifting along the path, two spinning specks of blue and white, a dense wake of deep blue dots (a flare, 100 a second)
// that lighten to violet and a near white as they age, and a thin white ribbon; the arrow flies in the middle of it.

const D = 0.6;

export const meta = {
  name: "Arcane shot (client)",
  desc: "An arrow with the client's arcane lights: violet glows, a wake of blue-violet dots lightening to white, specks and a thin ribbon. Head at the origin, flying right.",
  tags: ["classic", "arcane", "projectile", "missile", "arrow", "bullet", "hunter", "arcane shot", "concussive shot", "aimed shot", "shot", "directional", "loop"],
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
export const ARCANE = {
  halo: ["#1622a8", "#4e21c9", "#cb67ff"],
  haloA: [0.59, 0.98, 0],
  flares: [["#4d0fcf", "#723bbe", "#a5deff"], ["#5400ed", "#835eed", "#b7e3ff"]],
  spark: ["#00009a", "#6143cf", "#f5f5ec"],
  sparkA: [0.39, 1, 0.2],
  sparkW: [2.3, 1.7, 0.3],
  ribbon: "#ffffff",
  ribbonA: 0.25,
};

export function draw(p, t, o) {
  wake(p, t, o, ARCANE);
  projectile(p, t, o);
}
