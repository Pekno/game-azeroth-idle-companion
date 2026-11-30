import type { AuraKind, School, SpellDef, SpellEffectDef } from '../../content/types.ts';
import { SCHOOLS } from '../../content/types.ts';
import type { Aura, Unit } from './types.ts';

/*
 * The immunities (docs/sim/combat-engine.md « Immunities »): an aura of the kinds below on a unit makes what is done to it count for nothing.
 * Classic's (CMaNGOS Unit.cpp: Unit::ApplySpellImmune's lists, read by IsImmuneToSpell, IsImmuneToSpellEffect and IsImmuneToDamage):
 *  - `immuneSchool` (aura 39, `misc` the schools' mask): IsImmuneToSpell's school list refuses the WHOLE spell of those schools (its damage, its auras, its
 *    heal), unless the immunity aura is itself helpful and the spell is too (a Divine Shield or an Ice Block spares a friend's heal; a creature's Banish
 *    does not); IsImmuneToDamage reads it as well (a blow of those schools);
 *  - `immuneDamage` (aura 40, a mask too): IsImmuneToDamage only: the damage of those schools, a spell's direct damage, a dot's tick, a white blow, and
 *    never an aura (SpellHitResult refuses a spell whole on it only when every effect of the spell is damage);
 *  - `immuneMechanic` (aura 77, `misc` a mechanic id: fear 5, stun 12, polymorph 17…): IsImmuneToSpell refuses the whole spell whose own `Mechanic` is
 *    that one (its damage too); IsImmuneToSpellEffect refuses only the effect whose `EffectMechanic` is (an aura, an interrupt);
 *  - `immuneState` (aura 38, `misc` an aura id: fear 7, stun 12, root 26…): IsImmuneToSpellEffect refuses the aura effect of that kind;
 *  - `immuneDispel` (aura 41, `misc` a dispel type): IsImmuneToSpell refuses the whole spell of that dispel type;
 *  - `immuneEffect` (aura 37, `misc` a spell effect id): not played (the data holds none a fight reads).
 * The mechanic, state and dispel lists have no side gate in Classic (a friend's Power Word: Shield, mechanic shield, is refused on a unit immune to it):
 * nothing but `ignoresImmunity` (SPELL_ATTR_NO_IMMUNITIES) goes through. Damage, though, is refused only from a foe here (`hostile`): the game has no
 * damage of one's own side.
 * A creature's own masks (`CreatureDef.mechImmune`, `schoolImmune`: Creature::IsImmuneToSpell, IsImmuneToSpellEffect, IsImmuneToDamage) go through the same
 * functions, as if the creature wore a permanent immunity: unless it casts on itself, its MechanicImmuneMask refuses the whole spell whose own Mechanic is in it
 * and the one effect whose EffectMechanic is, its SchoolImmuneMask refuses the whole spell of those schools and every blow of them (a white blow, a dot's tick).
 * They have no side gate and no aura: a creature immune to a school refuses a friend's heal of it as well.
 * A boss kept `away` for the first part of the fight (`Unit.away`) is immune to every blow and spell of a foe.
 */

/** The effects that are done to an enemy (what a hostile spell holds). */
export const enemyKinds = (e: SpellEffectDef): boolean => e.kind === 'damage' || e.kind === 'weapon' || e.kind === 'interrupt' || e.kind === 'taunt' || e.kind === 'threat' || ((e.kind === 'aura' || e.kind === 'powerDrain' || e.kind === 'powerBurn') && (e.target === 'enemy' || e.target === 'enemies'));

/** IsReflectableSpell (SpellMgr.h:1392): a harmful spell of magic class that does not go through immunities (the attribute checks of the core are not in the data). */
export const reflectable = (spell: SpellDef): boolean => spell.dmgClass === 'magic' && !spell.ignoresImmunity && spell.effects.some(enemyKinds);

/** The share of a spell's school the unit's reflect auras send back, in percent (Unit::GetReflectChance: the sum over the school); `seen` filters the auras a watcher has noticed. */
export function reflectChance(t: Unit, school: School, seen?: (a: Aura) => boolean): number {
  let chance = 0;
  for (const a of t.auras) if (a.kind === 'reflect' && ((a.misc ?? 0) & (1 << SCHOOLS.indexOf(school))) !== 0 && (!seen || seen(a))) chance += a.amount;
  return chance;
}

const bit = (school: School): number => 1 << SCHOOLS.indexOf(school);

/** Whether `by` is an enemy of `to`: the only damage an immunity refuses (a school immunity also refuses a foe's helpful spells, see `refusesSpell`). */
export const hostile = (by: Unit, to: Unit): boolean => by !== to && by.side !== to.side;

/** Whether the creature's MechanicImmuneMask (`holder`'s own, never an aura) holds `mech` (a mechanic id: bit `id - 1`). */
const maskedMech = (holder: Unit, mech: number | undefined): boolean => {
  const m = holder.creature?.mechImmune;
  return !!m && !!mech && mech >= 1 && mech <= 31 && (m & (1 << (mech - 1))) !== 0;
};

/** Whether the creature's SchoolImmuneMask holds `school`. */
const maskedSchool = (holder: Unit, school: School): boolean => {
  const m = holder.creature?.schoolImmune;
  return !!m && (m & bit(school)) !== 0;
};

/**
 * The creature's immunities of creature_immunities (`effectImmune`: a spell effect id, Type 0; `auraImmune`: an aura id, Type 1), as IsImmuneToSpellEffect reads them:
 * no side gate and no aura, the effect alone is refused. Only what the game plays: a taunt (effect 114 ATTACK_ME, aura 11 MOD_TAUNT: Taunt, Growl, Mocking Blow
 * carry the one or the other) and the auras of `STATE_KINDS`.
 */
export function refusesTaunt(caster: Unit, holder: Unit): boolean {
  const c = holder.creature;
  return caster !== holder && !!c && (!!c.effectImmune?.includes(EFFECT_ATTACK_ME) || !!c.auraImmune?.includes(AURA_MOD_TAUNT));
}
const EFFECT_ATTACK_ME = 114;
const AURA_MOD_TAUNT = 11;

/** Whether the creature's own aura immunities (`auraImmune`) cover the aura kind `aura`. */
const maskedState = (holder: Unit, aura: AuraKind): boolean => !!holder.creature?.auraImmune?.some((id) => STATE_KINDS[id]?.includes(aura));

/** Which immunity auras a reader knows of (the rotation's: only the ones noticed, rotation.ts `noticed`); absent: all of them, as the fight's rolls read. */
export type Seen = (a: Aura) => boolean;

/** The union of the school masks of the unit's immunities of a kind (`immuneSchool`, `immuneDamage`), 0 when it has none. */
function maskOf(u: Unit, school: boolean, damage: boolean, seen?: Seen): number {
  let m = 0;
  for (const a of u.auras) if (((school && a.kind === 'immuneSchool') || (damage && a.kind === 'immuneDamage')) && (!seen || seen(a))) m |= a.misc ?? 0;
  return m;
}

/** Whether the unit is immune to the damage of `school`: a school or a damage immunity over it. */
export function damageImmune(u: Unit, school: School, seen?: Seen): boolean {
  if (u.away || maskedSchool(u, school)) return true;
  if (!u.auras.length) return false;
  return (maskOf(u, true, true, seen) & bit(school)) !== 0;
}

/** The auras a state immunity (`misc`: the dump's aura id) refuses: the id's kinds of the game, a polymorph being the stun that carries a `morph`. */
const STATE_KINDS: Readonly<Record<number, readonly AuraKind[]>> = {
  5: ['stun'], 7: ['fear'], 11: ['taunt'], 12: ['stun'], 25: ['pacify'], 26: ['root'], 27: ['silence'], 31: ['speed'], 33: ['slow'], 60: ['silence'], 67: ['disarm'],
};

/** The dump's dispel types by their id (SpellDispelType 1-4), as `SpellDef.dispel` names them. */
const DISPEL_ID: Readonly<Record<string, number>> = { magic: 1, curse: 2, disease: 3, poison: 4 };

/** Who laid an aura, as a side: `by` is a unit id. */
export type SideOf = (id: string) => Unit['side'] | undefined;

/**
 * Whether an immune aura `a` covers the aura effect `e` of `spell`, whoever lays it (the lists of IsImmuneToSpell and IsImmuneToSpellEffect with no side gate):
 * a mechanic (the effect's, or the spell's own), an aura kind, a dispel type. A school is plain here (`schoolRefuses` adds Classic's helpful gate); an `immuneDamage` covers no aura.
 */
function covers(a: Aura, spell: SpellDef, e: Extract<SpellEffectDef, { kind: 'aura' }>): boolean {
  const m = a.misc ?? 0;
  switch (a.kind) {
    case 'immuneSchool': return (m & bit(e.school ?? spell.school)) !== 0;
    case 'immuneMechanic': return (!!e.mech && e.mech === m) || spell.mech === m;
    case 'immuneState': {
      const kinds = STATE_KINDS[m];
      if (!kinds || !kinds.includes(e.aura)) return false;
      // (The dump's stun 12 is not a polymorph's confusion, 5: a unit immune to the one is not to the other.)
      return !(m === 12 && spell.morph) && !(m === 5 && !spell.morph && e.aura === 'stun');
    }
    case 'immuneDispel': return !!spell.dispel && DISPEL_ID[spell.dispel] === m;
    default: return false;
  }
}

/**
 * IsImmuneToSpell's school list: a school immunity of the holder over `school` refuses the spell unless the immunity aura is helpful (laid by the holder's
 * own side: Ice Block, Divine Shield) and the spell is too (cast from the holder's side). A creature's Banish (8994) or Deep Slumber (12890) is a harmful
 * aura: it refuses a friend's heal as well as a foe's blow.
 */
function schoolRefuses(caster: Unit, holder: Unit, school: School, sideOf: SideOf, seen?: Seen): boolean {
  const helpfulSpell = caster.side === holder.side;
  for (const a of holder.auras) {
    if (a.kind !== 'immuneSchool' || ((a.misc ?? 0) & bit(school)) === 0 || (seen && !seen(a))) continue;
    const helpfulAura = a.by === holder.id || sideOf(a.by) === holder.side;
    if (!(helpfulAura && helpfulSpell)) return true;
  }
  return false;
}

/** Whether `holder` refuses the aura `e` of `spell` that `caster` lays on it: an immunity of its own covers it (a school as `schoolRefuses` has it; a mechanic, an aura kind or a dispel type of anyone). */
export function refusesAura(caster: Unit, holder: Unit, spell: SpellDef, e: Extract<SpellEffectDef, { kind: 'aura' }>, sideOf: SideOf, seen?: Seen): boolean {
  if (holder.away && hostile(caster, holder)) return true;
  if (spell.ignoresImmunity) return false;
  // (The creature's masks: the effect's mechanic refuses this effect alone; the spell's mechanic and school are refused whole before, in `refusesSpell`.)
  if (caster !== holder && (maskedMech(holder, e.mech) || maskedMech(holder, spell.mech) || maskedSchool(holder, spell.school) || maskedState(holder, e.aura))) return true;
  if (!holder.auras.length) return false;
  if (schoolRefuses(caster, holder, e.school ?? spell.school, sideOf, seen)) return true;
  return holder.auras.some((a) => a.kind !== 'immuneSchool' && (!seen || seen(a)) && covers(a, spell, e));
}

/** Whether `holder` refuses the effect `e` of `spell` of kind interrupt (IsImmuneToSpellEffect: the effect's mechanic, a mechanic immunity): only that effect, not the rest of the spell. */
export function refusesEffect(caster: Unit, holder: Unit, spell: SpellDef, e: Extract<SpellEffectDef, { kind: 'interrupt' }>, seen?: Seen): boolean {
  if (holder.away && hostile(caster, holder)) return true;
  if (spell.ignoresImmunity || !e.mech) return false;
  if (caster !== holder && maskedMech(holder, e.mech)) return true;
  if (!holder.auras.length) return false;
  return holder.auras.some((a) => a.kind === 'immuneMechanic' && a.misc === e.mech && (!seen || seen(a)));
}

/** Whether every effect of the spell is damage (IsSpellEffectsDamage: a direct blow, a weapon blow, a periodic damage). */
const allDamage = (spell: SpellDef): boolean => spell.effects.length > 0 && spell.effects.every((e) => e.kind === 'damage' || e.kind === 'weapon' || (e.kind === 'aura' && e.aura === 'dot'));

/**
 * Whether a `spell` of `caster` is nullified on `holder` altogether (SPELL_MISS_IMMUNE of Unit::SpellHitResult, before any roll): a dispel type it is
 * immune to, a school (`schoolRefuses`), the spell's own mechanic (its damage too), or, from a foe, a damage immunity when every effect of the spell is damage.
 */
export function refusesSpell(caster: Unit, holder: Unit, spell: SpellDef, sideOf: SideOf, seen?: Seen): boolean {
  // A boss kept away (BossDef.awayMs) is immune to everything, spells that ignore immunity included.
  if (holder.away && hostile(caster, holder)) return true;
  if (spell.ignoresImmunity) return false;
  // Creature::IsImmuneToSpell: unless cast on itself, the creature's mechanic and school masks refuse the whole spell.
  if (caster !== holder && (maskedMech(holder, spell.mech) || maskedSchool(holder, spell.school))) return true;
  if (!holder.auras.length) return false;
  const dispel = spell.dispel ? DISPEL_ID[spell.dispel] : 0;
  for (const a of holder.auras) {
    if (seen && !seen(a)) continue;
    if (a.kind === 'immuneDispel' && dispel && a.misc === dispel) return true;
    if (a.kind === 'immuneMechanic' && spell.mech && a.misc === spell.mech) return true;
  }
  if (schoolRefuses(caster, holder, spell.school, sideOf, seen)) return true;
  return hostile(caster, holder) && allDamage(spell) && damageImmune(holder, spell.school, seen);
}

/**
 * The auras an immunity that has just been laid on `holder` takes off (SPELL_ATTR_EX_IMMUNITY_PURGES_EFFECT, `SpellDef.purgesImmune`: Ice Block,
 * Divine Shield, Death Wish, the druid's forms): the harmful ones of a foe it makes the holder immune to, but its own spell's and one that goes
 * through immunity. `of` is the immune aura just applied, `casterSide` says whose side an aura's caster is on.
 */
export function purgedBy(holder: Unit, of: Aura, sideOf: (id: string) => Unit['side'] | undefined): Aura[] {
  if (!of.spell.purgesImmune) return [];
  return holder.auras.filter((x) => {
    if (x.spell === of.spell || x.spell.ignoresImmunity || sideOf(x.by) === holder.side) return false;
    const e = x.spell.effects[x.effect];
    if (!e || e.kind !== 'aura') return false;
    return covers(of, x.spell, e);
  });
}

/**
 * The charged immunity aura (Fear Ward) that alone makes `holder` refuse `spell` (or its aura effect `e`), or undefined: when the spell is still refused with
 * the charged immunities ignored, an uncharged one covers it too and nothing is spent. Pure: the predictions never spend a charge.
 */
export function chargedWard(caster: Unit, holder: Unit, spell: SpellDef, sideOf: SideOf, e?: Extract<SpellEffectDef, { kind: 'aura' }>): Aura | undefined {
  if (!holder.auras.some((a) => a.charges !== undefined && a.kind === 'immuneMechanic')) return undefined;
  const ignoreCharged: Seen = (a) => a.charges === undefined || !a.kind.startsWith('immune');
  if (refusesSpell(caster, holder, spell, sideOf, ignoreCharged)) return undefined;
  if (e && refusesAura(caster, holder, spell, e, sideOf, ignoreCharged)) return undefined;
  return holder.auras.find((a) => a.kind === 'immuneMechanic' && a.charges !== undefined && (a.misc === spell.mech || (!!e?.mech && a.misc === e.mech)));
}
