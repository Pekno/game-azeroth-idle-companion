/**
 * The Town's training dummy (sim/dummy.ts): `bossLevels` levels above the hero's in its « boss » setting (Classic's skull level, +3: the hit,
 * glancing and crit suppression of a raid boss), a life nothing in the game reaches (`hp`, refilled under half), at most `tries` archived tries,
 * and the hero's level, role and gear score looked at again every `syncMs` of game time (a change archives the try and the fight starts over).
 */
export const dummy = { bossLevels: 3, hp: 1_000_000_000, tries: 5, syncMs: 1000 } as const;
