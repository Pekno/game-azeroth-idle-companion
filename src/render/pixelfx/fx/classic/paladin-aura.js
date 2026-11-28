import { drawAura, STAND_S } from "./_paladin-auras.js";

// The paladin's aura going up (Devotion, Retribution, Sanctity), read from the classic client's own models
// (spells/devotionaura_base.m2, retributionaurared_base.m2, resistanceaura_base.m2: played at the base of the paladin, and again at
// the base of each member of the party the aura reaches, the Stand sequence, 1.43 s). They are flat meshes lying on the ground,
// no particles: a soft coloured glow, a pinwheel of runes (the quarter of a rune turned four times) that swells to 1.6 times its
// size, a smaller one that flashes first, and four rune-carved arrows set north, west, south and east pointing away from the
// middle, each fading in and out on the model's own weights. Devotion Aura is blue, Retribution Aura red and orange (three rings
// and two sets of arrows), Sanctity Aura peach and orange with a red glow (a gear, then two thick arcs).
// On purpose: the pictures are the client's textures sampled down to ten levels and tilted onto the game's floor, and the whole
// is drawn 1.4 times the client's size (a body is 28 px, the client's yard 12) so the runes read; nothing else is added.

export const meta = {
  name: "Paladin aura (runes on the ground)",
  desc: "A paladin aura going up: a glow, a pinwheel of runes swelling on the ground and four rune arrows pointing out (Devotion blue, Retribution red, Sanctity orange).",
  tags: ["classic", "holy", "paladin", "aura", "devotion", "retribution", "sanctity", "runes", "ground", "buff", "one-shot"],
  size: [112, 56],
  origin: [56, 28],
  duration: STAND_S,
  loop: false,
  fps: 30,
  bg: "ground",
  // aura: devotion | retribution | sanctity; palette: null for the client's colours, else a ramp in which every layer is drawn;
  // size: the client's scale (1 = 12 px a yard); tilt: how flat the floor lies (1 is seen from above)
  options: { aura: "devotion", palette: null, size: 1.4, tilt: 0.46, seed: 1 },
};

export function drawBack(p, t, o) {
  drawAura(p, o.aura, "stand", t, o);
}

// everything lies on the ground, behind the body
export function draw() {}
