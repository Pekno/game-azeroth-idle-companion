/**
 * The emergency spells cast by hand (sim/hand.ts, the action bar's glow): a click casts them at once, the hero's automatic rule
 * (`conditions.defensiveBelow`) stays as it is.
 */
export const emergency = {
  /** A defensive or a protection spell glows when the life of the hero (or of the friend to protect) is under this share: an alert player picks a button earlier than the automatic rule's 30 %. */
  glowBelow: 0.5,
  /** Innervate glows when a healer's mana is under this share of its pool: a healer runs dry before it is a crisis, the rule's `evocationBelow` stays the automatic threshold. */
  manaGlowBelow: 0.3,
} as const;
