/**
 * The hunter's pet (sim/pet.ts): tamed at `level` (Classic's Tame Beast), it takes the monsters' blows in the hero's
 * place and is revived after the fight. In the fight it is a unit of the engine (combat/stats.ts petUnit:
 * the dump's pet stats, its Growl). `reviveHp`: the life % Revive Pet brings it back at; `life`: its max life as a share
 * of the hero's (the party frame's numbers, render). `demonTanks`: the warlock's demons that tank (they growl; the others fight
 * as damage dealers): the Voidwalker. The demon is the warlock's posture (sim/posture.ts), a pet like the hunter's.
 */
export const pet = {
  level: 10,
  /**
   * Classic's Tame Beast (spell 1515): a channel of 20 s, cast out of a fight on a beast of the hero's level or under. The 20 s is the spell's duration in Classic's client
   * (Spell.dbc 1515); the world's dump has no row for it (a test checks that, and compares the length if a later import adds it): to check in the dump.
   */
  tame: { ms: 20_000 }, reviveHp: 30,
  /** CMaNGOS's PET_XP_FACTOR: a tamed pet's level costs this share of the genre's XP for that level (Pet::GetXPForPetLevel); to check in the dump. */
  xpFactor: 0.05,
  /**
   * The stable (Classic's, in the Town's « Écuries »): slots bought one after the other, 5 s then 5 g, in copper. The prices are Classic's
   * StableSlotPrices table (the client's DBC, read by CMaNGOS in `Player::GetStableSlotPrice`): 5 s, then 5 g. The dump has no row for it, so a test pins the order only: to check in the dump.
   */
  stable: { slots: 2, prices: [500, 50_000] as readonly number[] },
  life: 1,
  demonTanks: ['npc:1860'] as readonly string[],
} as const;
