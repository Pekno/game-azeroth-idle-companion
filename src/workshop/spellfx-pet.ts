import { petLines } from '../content/index.ts';
import type { ClassSpellLine, Content } from '../content/types.ts';
import { raceById } from '../sim/hero.ts';
import { beastId } from '../sim/pet.ts';
import { demonOf } from '../sim/posture.ts';
import { isCasterPet } from '../sim/combat/stats.ts';

/*
 * The pet a class brings to the workshop's spell effects, from the game's own data: a hunter's is its race's beast (sim/pet.ts
 * `beastId`, the race's `pet` in the base), a warlock's the demon of the first of its lines that summons one (the Imp, what its
 * first posture gives). No creature is named here: a class with no pet has none, and the lines are the world's `petSpells`.
 */

export interface FxPet {
  /** The creature (`npc:<entry>`) whose ability lines (`content.petSpells`) the pet casts. */
  creature: string;
  /** What the preview calls it. */
  name: string;
  /** Its client display (the baked sheet it is drawn from). */
  display: number;
  /** Whether it casts (the Imp: the dump's UnitClass is mage) instead of swinging, so it stands behind its owner. */
  caster: boolean;
  /** A warlock's demon is a creature of the world on its Mate; a hunter's beast is its race's (`Mate.creature` stays unset, as in the sim). */
  demon: boolean;
  lines: ClassSpellLine[];
}

/** The pet of a class played as a race, or null when it has none (every class but the hunter and the warlock). */
export function fxPetOf(content: Content, cls: string, race: string): FxPet | null {
  if (cls === 'Chasseur') {
    const beast = raceById(content, race)?.pet;
    const creature = beastId(content, race);
    if (!beast || !creature) return null;
    return { creature, name: beast.name, display: beast.display, caster: isCasterPet(content, creature), demon: false, lines: petLines(content, creature) };
  }
  for (const l of content.classSpells[cls]?.lines ?? []) {
    const creature = demonOf(content.spells[l.ranks[0].id]);
    if (!creature || !petLines(content, creature).length) continue;
    const c = content.creatures[creature];
    return { creature, name: content.minionNames[creature] ?? c.name, display: c.display, caster: isCasterPet(content, creature), demon: true, lines: petLines(content, creature) };
  }
  return null;
}
