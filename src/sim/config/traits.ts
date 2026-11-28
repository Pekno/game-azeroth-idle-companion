/**
 * The strangers' traits (members.ts newMember). A stranger has a good trait at their hero's rank's `goodTraits`
 * chance (CONFIG.rep.ranks), drawn first: then they have no bad one. Else the bad ones, by role, at these chances.
 */
export const traits = {
  /** Chance that a stranger DPS is a ninja: clamp(base - rep/100, min, max), × nonHunter unless Chasseur. */
  ninja: { base: 0.85, min: 0.08, max: 0.9, nonHunter: 0.45 },
  leeroy: 0.3,
  gear: 0.25,
  quitter: 0.4,
  afk: 0.2,

  /**
   * A carry (zone partners only): `levels` over the hero (never past the cap), the party hits harder (combat.mods.carry), gone
   * after `quests` quest; never recruited.
   */
  carry: { levels: 5, quests: 1 },
} as const;
