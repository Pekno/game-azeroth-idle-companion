import { SCHOOLS } from '../../../content/types.ts';
import type { Fight, Unit } from '../types.ts';
import type { TalentScript } from './index.ts';

/*
 * The warlock's talent scripts (the hand-written effects of its talents: the importer's tools/import-cmangos/talents/Démoniste.json names each by
 * an id; see ./index.ts for the hooks and how a script is written). This lane's file only: add entries to the map, nothing else changes.
 *
 * - `warlock.masterDemonologist` (Master Demonologist, `to: 'pet'`, `v` the rank 1 to 5): the aura each demon gets from the talent
 *   (spell_pet_auras 23785, 23822-23825 → the demon's aura of the rank): the Imp 4 % less threat a rank (aura 10, bp -5 .. -21), the Voidwalker 2 % less
 *   physical damage taken a rank (aura 87 misc 1), the Succubus 2 % more damage a rank (aura 79), the Felhunter 0.2 resistance to every school but the
 *   physical a rank and level (aura 22 misc 126, EffectRealPointsPerLevel 0.2 .. 1.0).
 * - `warlock.felStamina` / `warlock.felIntellect` (`to: 'pet'`, `v` the percent, 3 a rank): the demon's stamina or intellect that much higher (its aura 107 over
 *   the pet scaling auras of the dump, read as the stat it says). A pet has no class constants, so the stat's life (10 a point) and mana (15 a point) are
 *   added here, as the engine does for a person.
 * - `warlock.soulLink` (Soul Link, the talent's spell 19028 and its pet aura 25228, on the warlock and on the demon): 3 % more damage (`v2`: aura 79, bp 2)
 *   and a share of the damage the warlock takes goes to the demon (`v`, 30 %: aura 81 SPLIT_DAMAGE_PCT, bp 29). In Classic the spell is cast and stays up
 *   while the demon lives; here it is always on, the demon being there from the pull.
 */

/** The warlock's demons (world creature ids). */
const IMP = 'npc:416';
const VOIDWALKER = 'npc:1860';
const SUCCUBUS = 'npc:1863';
const FELHUNTER = 'npc:417';

const NON_PHYSICAL = SCHOOLS.filter((s) => s !== 'physical');

/** The warlock's living demon in the fight, or undefined. */
function demonOf(fight: Fight, owner: Unit): Unit | undefined {
  for (const u of fight.units.values()) if (u.owner === owner.id && u.kind === 'pet' && u.alive) return u;
  return undefined;
}

export const SCRIPTS_WARLOCK: Record<string, TalentScript> = {
  'warlock.masterDemonologist': {
    stats(s, u, rank) {
      switch (u.creature?.id) {
        case IMP:
          s.threatMult *= 1 - (4 * rank) / 100;
          break;
        case VOIDWALKER:
          s.damageTaken.physical = (s.damageTaken.physical ?? 0) - 2 * rank;
          break;
        case SUCCUBUS:
          s.damageDone.all = (s.damageDone.all ?? 0) + 2 * rank;
          break;
        case FELHUNTER:
          for (const sc of NON_PHYSICAL) s.resist[sc] = (s.resist[sc] ?? 0) + 0.2 * rank * u.level;
          break;
        default:
          break;
      }
    },
  },
  'warlock.felStamina': {
    stats(s, _u, pct) {
      const d = (s.sta * pct) / 100;
      s.sta += d;
      s.hpMax += d * 10;
    },
  },
  'warlock.felIntellect': {
    stats(s, _u, pct) {
      const d = (s.int * pct) / 100;
      s.int += d;
      if (s.manaMax > 0) s.manaMax += d * 15;
    },
  },
  /**
   * Improved Drain Mana (the talent's description: the dump's script has no number): `v` percent of the mana each tick of Drain Mana drains hurts the foe as shadow damage, through
   * its armor of resistances and its absorbs. The fight tells the script the mana drained as the `dealt` of the tick's `periodic` event.
   */
  'warlock.improvedDrainMana': {
    onEvent(fight, by, to, ev, spell, _crit, v, _v2, dealt) {
      if (ev !== 'periodic' || !spell || spell.line !== 'Drain Mana' || !dealt || dealt <= 0) return;
      fight.scriptBlow(by, to, (dealt * v) / 100, 'shadow', spell.id);
    },
  },
  /**
   * Improved Healthstone (ClassScripts/Warlock.cpp:120-170, GetUsableHealthStoneItemType): the stone a warlock with the talent creates is the item of the same tier that heals `v` percent more
   * (the core's items 19004 to 19013). Read when the stone is made (sim/stones.ts), not in a fight.
   */
  'warlock.improvedHealthstone': {},
  'warlock.soulLink': {
    stats(s, _u, _share, damagePct) {
      s.damageDone.all = (s.damageDone.all ?? 0) + damagePct;
    },
    onTaken(fight, u, by, amount, school, spellId, share) {
      // (The demon holds the same script, for its 3 % more damage: it has no demon of its own to hand anything to.)
      if (u.kind === 'pet' || amount <= 0) return amount;
      const demon = demonOf(fight, u);
      if (!demon) return amount;
      const given = (amount * share) / 100;
      fight.splitTo(demon, by, given, school, spellId);
      return amount - given;
    },
  },
};
