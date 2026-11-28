import { drawAura, HOLD_S } from "./_paladin-auras.js";

// The paladin's aura held (Devotion, Retribution, Sanctity), read from the classic client's own models, their Hold sequence
// (spells/devotionaura_base.m2, retributionaurared_base.m2, resistanceaura_base.m2, 9.23 s): the same flat runes as the aura
// going up (paladin-aura) but nothing shows for the first 7.8 s; then the runes' bones swell and their textures fade in
// (the big rune ring from x1.0 to x1.62 over 0.8 s, the arrows 0.5 s after it), and everything fades again before the loop
// restarts. So the held aura is a pulse of runes on the ground every 9.2 s, and nothing in between.
// On purpose: as the aura going up, drawn 1.4 times the client's size so the runes read.

export const meta = {
  name: "Paladin aura, held (a rune pulse every 9 s)",
  desc: "A paladin aura held: every 9 s a pulse of runes swells over the ground with four rune arrows pointing out (Devotion blue, Retribution red, Sanctity orange), then fades.",
  tags: ["classic", "holy", "paladin", "aura", "devotion", "retribution", "sanctity", "runes", "ground", "buff", "loop"],
  size: [112, 56],
  origin: [56, 28],
  duration: HOLD_S,
  loop: true,
  fps: 30,
  bg: "ground",
  // aura: devotion | retribution | sanctity; palette: null for the client's colours, else a ramp in which every layer is drawn;
  // size: the client's scale (1 = 12 px a yard); tilt: how flat the floor lies (1 is seen from above)
  options: { aura: "devotion", palette: null, size: 1.4, tilt: 0.46, seed: 1 },
};

export function drawBack(p, t, o) {
  // the client's last 0.06 s are empty already: run 0.7 % fast so the last frame of the loop is empty too
  drawAura(p, o.aura, "hold", Math.min(HOLD_S, t * 1.007), o);
}

// everything lies on the ground, behind the body
export function draw() {}
