import { CONFIG } from '../../config.ts';
import { flagsOf } from '../mods.ts';
import type { TalentScript } from './index.ts';

/** The family flag of Fire Nova's totem passive, the spell whose pulse Improved Fire Totems brings forward (the talent's spell_affect row 16086, effect 0). */
const FIRE_NOVA_PASSIVE = 32n;

/*
 * The shaman's talent scripts (the hand-written effects of its talents: the importer's tools/import-cmangos/talents/Chaman.json names each by
 * an id; see ./index.ts for the hooks and how a script is written). This lane's file only: add entries to the map, nothing else changes.
 *
 * - `shaman.shieldSpecialization` (Shield Specialization, its second effect, MOD_SHIELD_BLOCKVALUE_PCT): `v` percent more block value, with a shield worn (the
 *   hand table scopes it to `shield`). The first effect, the block chance, is a plain stat.
 * - `shaman.ancestralKnowledge` (MOD_INCREASE_ENERGY_PERCENT): `v` percent more maximum mana. It reads the mana before the auras (an Intellect buff's
 *   mana is added after, so it is not multiplied).
 * - `shaman.fireNovaDelay` (Improved Fire Totems, its first effect: SPELLMOD_ACTIVATION_TIME, op 19): `v` ms (negative: sooner) on the time between the pulses of Fire Nova's
 *   totem passive; the totem shares its owner's modifiers (`SpellMods.periodMs`, read where the aura is applied, fight.ts `addAura`). The second effect shortens the totem's life.
 * - `shaman.parry` (Parry, a skill grant: the spell teaches the Parry skill): the parry chance the classes that parry have (`CONFIG.combat.classes`, 5).
 */

export const SCRIPTS_SHAMAN: Record<string, TalentScript> = {
  'shaman.shieldSpecialization': {
    stats(s, _u, v) {
      s.blockValue *= 1 + v / 100;
    },
  },
  'shaman.ancestralKnowledge': {
    stats(s, _u, v) {
      if (s.manaMax > 0) s.manaMax *= 1 + v / 100;
    },
  },
  'shaman.fireNovaDelay': {
    mods(_u, spell, m, v) {
      if (spell.family === 11 && (flagsOf(spell) & FIRE_NOVA_PASSIVE) !== 0n) m.periodMs += v;
    },
  },
  'shaman.parry': {
    stats(s) {
      s.parry += CONFIG.combat.classes.Guerrier.parry;
    },
  },
};
