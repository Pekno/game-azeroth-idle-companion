/**
 * The hunter's pet (sim/pet.ts): tamed at `level` (Classic's Tame Beast), it takes the monsters' blows in the hero's
 * place and is revived after the fight. In the fight it is a unit of the engine (combat/stats.ts petUnit:
 * the dump's pet stats, its Growl). `reviveHp`: the life % Revive Pet brings it back at; `life`: its max life as a share
 * of the hero's (the party frame's numbers, render). `demonTanks`: the warlock's demons that tank (they growl; the others fight
 * as damage dealers): the Voidwalker. The demon is the warlock's posture (sim/posture.ts), a pet like the hunter's.
 */
export const pet = { level: 10, reviveHp: 30, life: 1, demonTanks: ['npc:1860'] as readonly string[] } as const;
