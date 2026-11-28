import type { School, SpellDef, SpellEffectDef } from '../../content/types.ts';
import { CONFIG } from '../config.ts';
import type { Rng } from '../rng.ts';
import { modded, modsOf, NO_MODS, type SpellMods } from './mods.ts';
import { resistOutcomes } from './table.ts';
import type { Aura, Unit, WeaponStats } from './types.ts';

/* Spell points, coefficients, weapon damage, armor, partial resists and absorbs. */

const K = CONFIG.combat;

/** Effects that carry points. */
type Pointed = Extract<SpellEffectDef, { min: number; max: number; perLevel: number }>;

/** The level a spell's per-level part counts to: the caster's, capped by the spell's `maxLevel` (an absolute level). */
export const scalingLevel = (spell: SpellDef, level: number): number => (spell.maxLevel > 0 ? Math.min(level, spell.maxLevel) : level);

/**
 * The points of an effect for a caster of that level: a uniform integer between the dump's low and high, plus `perLevel` for
 * each level over the spell's, plus `perCombo` per combo point. The roll is one draw.
 */
export function spellPoints(effect: Pointed & { perCombo?: number }, spell: SpellDef, level: number, rng: Rng, combo = 0, mods: Readonly<SpellMods> = NO_MODS): number {
  const extra = effect.perLevel * Math.max(0, scalingLevel(spell, level) - spell.spellLevel) + (effect.perCombo ?? 0) * combo;
  const lo = effect.min + extra;
  const hi = effect.max + extra;
  const pts = hi > lo ? lo + rng.int(Math.floor(hi - lo) + 1) : lo;
  return mods === NO_MODS ? pts : modded(pts, mods.ptsPct, mods.ptsFlat);
}

/** The lowest and highest points an effect can roll at that level (for tests and the estimate). */
export function pointsRange(effect: Pointed & { perCombo?: number }, spell: SpellDef, level: number, combo = 0, mods: Readonly<SpellMods> = NO_MODS): [number, number] {
  const extra = effect.perLevel * Math.max(0, scalingLevel(spell, level) - spell.spellLevel) + (effect.perCombo ?? 0) * combo;
  if (mods === NO_MODS) return [effect.min + extra, effect.max + extra];
  return [modded(effect.min + extra, mods.ptsPct, mods.ptsFlat), modded(effect.max + extra, mods.ptsPct, mods.ptsFlat)];
}

/**
 * How many ticks a periodic effect of a spell has. `durationMs`: the aura's duration after the caster's modifiers (spells.ts `durationMs`), when
 * it has any: a longer aura has more ticks at the same value (the coefficient stays the unmodified spell's).
 */
export const ticksOf = (spell: SpellDef, periodMs: number, durationMs?: number): number => Math.max(1, Math.floor((spell.channelMs ?? durationMs ?? spell.durationMs) / Math.max(1, periodMs)));

/**
 * The spell power share of an effect: the client's `coef` (cast time and low-level penalty already in it), else the
 * spell's `bonus` (spell_bonus_data), else the default (a direct spell's cast time over 3.5 s, a dot's duration over 15 s
 * shared by its ticks, an AoE a third, the sub-20 penalty). Spell and heal power only: attack power rides `apShare`.
 */
export function coefficient(spell: SpellDef, effect: SpellEffectDef, periodic: boolean): number {
  const e = effect as { coef?: number };
  if (e.coef !== undefined) return e.coef;
  const hasDirect = spell.effects.some((x) => x.kind === 'damage' || x.kind === 'heal');
  const hasDot = spell.effects.some((x) => x.kind === 'aura' && (x.aura === 'dot' || x.aura === 'hot'));
  if (periodic) {
    const ticks = effect.kind === 'aura' && effect.periodMs ? ticksOf(spell, effect.periodMs) : 1;
    if (spell.bonus?.dot !== undefined) return spell.bonus.dot / ticks;
    const total = Math.min(spell.channelMs ?? spell.durationMs, K.coef.dotMs) / K.coef.dotMs;
    return (total * (hasDirect ? K.coef.split : 1) * lowLevel(spell)) / ticks;
  }
  if (spell.bonus?.direct !== undefined) return spell.bonus.direct;
  const cast = Math.min(K.coef.directMs[1], Math.max(K.coef.directMs[0], spell.castMs || spell.channelMs || 0));
  let c = cast / K.coef.per;
  if (hasDot) c *= K.coef.split;
  if (effect.kind === 'damage' && effect.aoe) c *= K.coef.aoe;
  return c * lowLevel(spell);
}

/** The sub-20 penalty: a spell learned under level 20 scales less with spell power. */
export const lowLevel = (spell: SpellDef): number => (spell.spellLevel < K.coef.lowLevelAt ? Math.max(0, 1 - (K.coef.lowLevelAt - spell.spellLevel) * K.coef.lowLevel) : 1);

/** The attack-power share: the client's `apCoef`, else the spell's `bonus.ap` (or `apDot`). */
export function apShare(spell: SpellDef, effect: SpellEffectDef, periodic: boolean): number {
  const e = effect as { apCoef?: number };
  if (e.apCoef !== undefined) return e.apCoef;
  return (periodic ? spell.bonus?.apDot : spell.bonus?.ap) ?? 0;
}

/** Spell power for a school (physical: none). */
export const spellPower = (u: Unit, school: School): number => (school === 'physical' ? 0 : u.stats.sp + (u.stats.spBySchool[school] ?? 0));

/**
 * What a caster's power adds to an absorb aura's points, read by the fight (fight.ts addAura) and the tooltip (preview.ts): Mana Shield takes half the
 * spell power of its school (SpellAuras.cpp:5069 HandleManaShield, which has no healing share); any other absorb takes the healing power's share of its coefficient.
 */
export function absorbBonus(caster: Unit, spell: SpellDef, e: Extract<SpellEffectDef, { kind: 'aura' }>): number {
  if (e.manaPerPoint !== undefined) return spellPower(caster, spell.school) * 0.5 * lowLevel(spell);
  return caster.stats.healing * (e.coef ?? spell.bonus?.direct ?? 0);
}

/**
 * `(points + coef × sp + apCoef × ap) × damageDone` (the target's damage taken, the crit and the mitigation come after), with the caster's
 * modifiers on the spell: `coef` adds to the share of spell power (of attack power for a melee or ranged spell), `dmgPct` and, over time,
 * `dotPct` scale the whole.
 */
export function spellDamage(caster: Unit, _target: Unit, spell: SpellDef, effect: SpellEffectDef, points: number, school: School, periodic: boolean): number {
  const phys = spell.dmgClass === 'melee' || spell.dmgClass === 'ranged';
  const m = modsOf(caster, spell);
  const extra = m.coef / 100;
  const sp = phys ? 0 : spellPower(caster, school) * (coefficient(spell, effect, periodic) + extra);
  const ap = (spell.dmgClass === 'ranged' ? caster.stats.rap : caster.stats.ap) * (apShare(spell, effect, periodic) + (phys ? extra : 0));
  const d = (points + sp + ap) * pctMult(caster.stats.damageDone, school);
  return m === NO_MODS ? d : d * (1 + m.dmgPct / 100) * (periodic ? 1 + m.dotPct / 100 : 1);
}

/** Heal power share of a heal or hot, with the caster's modifiers on the spell (`coef`, `dmgPct`, and over time `dotPct`). */
export function healAmount(caster: Unit, spell: SpellDef, effect: SpellEffectDef, points: number, periodic: boolean): number {
  const m = modsOf(caster, spell);
  const h = (points + caster.stats.healing * (coefficient(spell, effect, periodic) + m.coef / 100)) * (1 + caster.stats.healDone / 100);
  return m === NO_MODS ? h : h * (1 + m.dmgPct / 100) * (periodic ? 1 + m.dotPct / 100 : 1);
}

/**
 * The points the target's flat damage-taken auras add to a spell's damage (Amplify Magic +, Dampen Magic −: `UnitStats.spellTakenFlat`), before its percents: the points of the
 * school times the caster's coefficient for the effect (Unit.cpp:7005 SpellBonusWithCoeffs: the spell's table value, 1 for a creature's spell that has none), once a tick for a periodic.
 */
export function takenFlat(target: Unit, caster: Unit, spell: SpellDef, effect: SpellEffectDef, school: School, periodic: boolean): number {
  const flat = target.stats.spellTakenFlat?.[school];
  if (!flat) return 0;
  const e = effect as { coef?: number };
  const table = e.coef !== undefined || (periodic ? spell.bonus?.dot : spell.bonus?.direct) !== undefined;
  return flat * (caster.kind === 'mob' && !table ? 1 : coefficient(spell, effect, periodic));
}

/** A percent table's multiplier for a school: `all` and the school stack additively. */
export const pctMult = (t: Partial<Record<School | 'all', number>>, school: School): number => 1 + ((t.all ?? 0) + (t[school] ?? 0)) / 100;

/** The normalized speed (s) of a weapon: one-hand 2.4, two-hand 3.3, dagger 1.7, ranged 2.8. */
export function normalizedSpeed(w: WeaponStats, ranged: boolean): number {
  if (ranged) return K.normalized.ranged;
  if (w.speedMs <= 1800) return K.normalized.dagger;
  return w.speedMs >= 3000 ? K.normalized.twoHand : K.normalized.oneHand;
}

type WeaponOpts = { normalized?: boolean; ranged?: boolean; offHand?: boolean; apBonus?: number };

/** The attack power a creature's dump damage already holds (its base: `weaponDamageAt`); a person's weapon holds none. */
export const dumpPower = (unit: Unit, ranged: boolean): number => (unit.kind === 'mob' ? (ranged ? unit.base.rap : unit.base.ap) : 0);

/** `weaponDamage` for a weapon roll already made (the estimate and the tooltip pass the lowest, the mean or the highest). */
export function weaponDamageAt(unit: Unit, w: WeaponStats, roll: number, opts: WeaponOpts = {}): number {
  const speed = opts.normalized ? normalizedSpeed(w, !!opts.ranged) : w.speedMs / 1000;
  // A creature's dump damage (MinMeleeDmg / MaxMeleeDmg) already holds its attack power over its swing time, (BaseDamage + AP / 14) × speed
  // (creature_template_classlevelstats; CMaNGOS StatSystem.cpp 761 counts it once): only a change of its attack power from its base (a
  // Demoralizing Shout, a buff) adds `Δ / 14 × speed`. A person's weapon has no attack power in it.
  const power = (opts.ranged ? unit.stats.rap : unit.stats.ap) - dumpPower(unit, !!opts.ranged) + (opts.apBonus ?? 0);
  let d = (roll + (power / 14) * speed) * unit.swingK;
  if (opts.offHand) d *= K.offHandDamage * (1 + unit.stats.offHandPct / 100);
  return d * pctMult(unit.stats.damageDone, w.school ?? 'physical');
}

/** A weapon blow before armor: `rand(min, max) + ap / 14 × speed` (normalized: at the fixed speed), × the creature's multiplier. */
export function weaponDamage(unit: Unit, w: WeaponStats, rng: Rng, opts: WeaponOpts = {}): number {
  return weaponDamageAt(unit, w, w.max > w.min ? w.min + rng.next() * (w.max - w.min) : w.min, opts);
}

/**
 * A weapon-strike spell's blow (a `weapon` effect: Heroic Strike, Mortal Strike…) before the target's armor and the crit: the weapon's damage
 * (`roll`: the `Rng` to roll it from, the fight's, or the weapon roll to use), then the effect's flat part and its combo points' part (after the
 * caster's points modifiers), its percent, and the caster's `dmgPct`. The fight, the estimate and the tooltip all read it here.
 */
export function weaponBlow(caster: Unit, spell: SpellDef, e: Extract<SpellEffectDef, { kind: 'weapon' }>, w: WeaponStats, roll: Rng | number, o: { ranged?: boolean; apBonus?: number; combo?: number } = {}): number {
  const opts = { normalized: e.normalized, ranged: o.ranged, apBonus: o.apBonus };
  const d0 = typeof roll === 'number' ? weaponDamageAt(caster, w, roll, opts) : weaponDamage(caster, w, roll, opts);
  const m = modsOf(caster, spell);
  const combo = o.combo ?? 0;
  if (m === NO_MODS) return ((d0 + (e.flat ?? 0) + (e.perCombo ?? 0) * combo) * (e.pct ?? 100)) / 100;
  const flat = modded((e.flat ?? 0) + (e.perCombo ?? 0) * combo, m.ptsPct, m.ptsFlat);
  return (((d0 + flat) * (e.pct ?? 100)) / 100) * (1 + m.dmgPct / 100);
}

/** Armor's cut of a physical blow: armor / (armor + 400 + 85 × the attacker's level), capped. */
export function armorReduction(armor: number, attackerLevel: number): number {
  const A = K.armor;
  return Math.min(A.cap, Math.max(0, armor / (armor + A.base + A.perLevel * attackerLevel)));
}

/**
 * What a blow keeps after the defender's armor (physical) or its partial resist (magic, one roll when the blow has a
 * chance of losing a bucket). `partial` is the share lost, 0 for none.
 */
export function mitigate(amount: number, school: School, attacker: Unit, defender: Unit, rng: Rng, binary = false): { amount: number; partial: number } {
  if (school === 'physical') return { amount: amount * (1 - armorReduction(defender.stats.armor, attacker.level)), partial: 0 };
  if (binary) return { amount, partial: 0 };
  const o = resistOutcomes(attacker, defender, school);
  // (One roll over the table's outcomes, none when nothing can be resisted.)
  if (o[0] >= 1) return { amount, partial: 0 };
  const r = rng.next();
  let acc = 0;
  let k = 0;
  for (; k < 4; k++) {
    acc += o[k];
    if (r < acc) break;
  }
  const partial = k * 0.25;
  return { amount: amount * (1 - partial), partial };
}

/** An aura that soaks damage of a school (its `misc` is a bit mask of schools, 127 for all). */
const soaks = (a: Aura, school: School, order: readonly string[]): boolean => a.kind === 'absorb' && a.amount > 0 && ((a.misc ?? 127) & (1 << order.indexOf(school))) !== 0;

const SCHOOL_ORDER = ['physical', 'holy', 'fire', 'nature', 'frost', 'shadow', 'arcane'] as const;

/** The mana a point of a Mana Shield costs (the effect's `manaPerPoint`: EffectMultipleValue), or undefined for an absorb that is not one. */
const manaPerPointOf = (a: Aura): number | undefined => (a.spell.effects[a.effect] as { manaPerPoint?: number } | undefined)?.manaPerPoint;

/**
 * Soaks `amount` into the defender's absorb auras; returns what goes through and what was absorbed. Spent shields are removed. The school absorbs go first, in
 * their order; then a Mana Shield (aura 97, `manaPerPoint`) takes what is left, paying `manaPerPoint` (less its holder's `multipleValue` modifiers: Improved Mana Shield)
 * mana a point and no more than its holder's mana buys (Unit.cpp:2466-2500, CalculateAbsorbAndResist).
 */
export function absorb(defender: Unit, amount: number, school: School): { through: number; absorbed: number; spent: Aura[] } {
  let left = amount;
  let absorbed = 0;
  const spent: Aura[] = [];
  for (const a of defender.auras) {
    if (left <= 0) break;
    if (!soaks(a, school, SCHOOL_ORDER) || manaPerPointOf(a) !== undefined) continue;
    const take = Math.min(a.amount, left);
    a.amount -= take;
    left -= take;
    absorbed += take;
    if (a.amount <= 0) spent.push(a);
  }
  for (const a of defender.auras) {
    if (left <= 0) break;
    const per = manaPerPointOf(a);
    if (per === undefined || !soaks(a, school, SCHOOL_ORDER)) continue;
    const mult = per * (1 + modsOf(defender, a.spell).multiplePct / 100);
    let take = Math.min(a.amount, left);
    if (mult > 0) {
      take = Math.min(take, Math.trunc(defender.mana / mult));
      defender.mana -= Math.trunc(take * mult);
    }
    if (take <= 0) continue;
    a.amount -= take;
    left -= take;
    absorbed += take;
    if (a.amount <= 0) spent.push(a);
  }
  return { through: left, absorbed, spent };
}
