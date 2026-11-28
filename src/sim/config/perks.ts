/** Racial traits: multipliers applied where each one acts (see PerkKind). */
export const perks = {
  /** Reputation gains (fair play, cleared dungeon). */
  rep: 1.25,
  /** Damage the hero takes in the zone. */
  damage: 0.9,
  /** Recovery speed while resting. */
  rest: 1.25,
  /** Gold dropped by zone monsters. */
  gold: 1.2,
  /** The hero's damage in a zone fight is ÷ this (combat-party.ts applyPerks). */
  fight: 0.92,
  /** The hero's damage taken in a dungeon or a raid is × this (run.ts startFight). */
  wipe: 0.85,
  /** The hero's damage in a dungeon or a raid is ÷ this (run.ts startFight). */
  dungeon: 0.9,
  /** Ghost run length, in the zone and in dungeons. */
  ghost: 0.6,
} as const;
