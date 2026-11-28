import * as mana from "./mana-shield.js";

// Power Word: Shield held on whoever it ward while the absorb lasts, read from the classic client's own aura (spells/
// holydivineshield_state_base.m2, on the base of the caster and of the target, Stand 0.7 s then Hold, Decay 1.1 s at its end): the very
// mesh of the mage's Mana Shield (spells/manashield_state_base.m2: the same three billboard rings, the same bones, scaled in from nothing
// between 0.2 and 0.3 s and held, the same genericglow2b1 glow ring and shockwave10b / shockwave10d rings of radial streaks, the small
// ones 2.3 yd wide and 2.9 tall, the big 3.2 by 4.1) with the tint changed: #f7fd51, #ffe851 and #fff951, a lemon gold, no violet in it.
// So it is the same effect with the priest's gold: classic/mana-shield with this palette and its accent (the few streaks, the glints
// and the cast's flash that run violet in the mage's) turned a pale cream. On the cast the holy hands gather first (holy-hand, the
// paladin's holy precast the client plays for it too); the ring of light that runs out over the floor and the flash as the rings snap
// out are Mana Shield's own and read right in gold.
// On purpose: the ramp runs a touch warmer than the client's lemon (#f7fd51 reads green-yellow beside the gold hands); what Mana Shield changes (a little smaller than the client's big ring, and fading in 0.3 s when the absorb ends where the
// client's decay takes 1.1 s, which is the instance's own fade) holds here too.

/** The client's lemon gold (#f7fd51, #ffe851, #fff951) as a ramp, dark to bright. */
export const SHIELD_GOLD = ["#2c2208", "#5e4a10", "#9c7c18", "#dcb828", "#fbe858", "#fff7a8", "#fffde0", "#ffffff"];

export const meta = {
  name: "Power Word: Shield (held)",
  desc: "Power Word: Shield held while the absorb lasts: a lemon-gold bubble of radial streaks round the body, two rings turning against each other, a glint running round it. Loops.",
  tags: ["classic", "holy", "priest", "shield", "ward", "absorb", "bubble", "power word", "aura", "character", "loop"],
  size: mana.meta.size,
  origin: mana.meta.origin,
  duration: mana.meta.duration,
  loop: true,
  fps: 30,
  bg: "dark",
  actor: 2,
  // palette: the bubble; accent: the few streaks, the glints and the cast's flash that differ from it; h: the body's height (px)
  options: { palette: SHIELD_GOLD, accent: "#fff6b8", h: 28, seed: 6 },
};

export const create = mana.create;
