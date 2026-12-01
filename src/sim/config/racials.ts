/** Classic's racials: the numbers the dump's spells don't carry (the fight's own come from `world.racials`, read by the importer). */
export const racials = {
  /** The conditions that fire an active racial, by the spell's English name (rotation.ts `conditionOf`). */
  conditions: {
    'Blood Fury': 'burst', // 20572
    'Berserking': 'burst', // 20554
    'War Stomp': 'interrupt', // 20549
    'Will of the Forsaken': 'breakFree', // 7744
    'Stoneform': 'breakFree', // 20594
    'Escape Artist': 'breakFree', // 20589
  } as Record<string, 'burst' | 'interrupt' | 'breakFree'>,
  /** Diplomacy (20599, a dummy): the share more faction reputation, percent. Faction reputation only, never the finder's. */
  diplomacy: { repPct: 10 },
  /** Wisp Spirit (20585 and what it triggers; to check in the dump): the ghost run's extra speed, percent. */
  wispSpirit: { ghostSpeedPct: 75 },
  /** Berserking (20554; CMaNGOS's script, to check): the haste of the dump's points at full life (basePct), rising to maxPct once the caster's life is at or under fullBelowHpPct. */
  berserking: { basePct: 10, maxPct: 30, fullBelowHpPct: 30 },
  /** Cannibalize (20577 and 20578; to check): the life a tick gives, percent of the maximum, the tick, the length and the cooldown. */
  cannibalize: { hpPctPerTick: 7, tickMs: 2000, ms: 10000, cdMs: 120000 },
  /** Regeneration (20555; to check): the share more health rate while resting, percent. */
  regeneration: { restPct: 10 },
};
