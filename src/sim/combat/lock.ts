import type { School, SpellDef } from '../../content/types.ts';
import { CONFIG } from '../config.ts';
import type { Unit } from './types.ts';

/*
 * Lockouts, silence and the time a person takes to react, for everyone (a hero, a mate, an enemy player, a creature). No distance, no
 * random number: a lock is a time on the unit, written by the fight (fight.ts) and read where a spell is chosen.
 * - An interrupt that lands on a cast locks that cast's school on the target (`Unit.lockedUntil`) for the interrupt spell's duration.
 * - A silence aura keeps every spell that is not of the physical school from being cast (`Unit.silencedUntil`); melee abilities and
 *   white blows go on.
 * - A pacify aura (Pacify, Inferno, Blessing of Protection on its holder) keeps the spells whose PreventionType is pacify (the melee and weapon
 *   abilities, whatever their school) from being cast, and every white blow from landing (fight.ts onSwing); spells go on (CMaNGOS Spell.cpp:6086 and Unit.cpp:2610).
 * - A person (a unit with a mastery) starts again `reactMs` after a lock or a silence is over; a creature, a pet and a totem do not wait.
 */

/** How long a unit takes to react, ms: `react.ms` at mastery 50 (and for a unit with none), less with more mastery, more with less. */
export function reactMs(u: Pick<Unit, 'mastery'>): number {
  const R = CONFIG.combat.react;
  const m = u.mastery ?? 50;
  return Math.min(R.max, Math.max(R.min, R.ms * (1 - (m - 50) * R.perPoint)));
}

/** The wait a lock or a silence keeps after it is over: a person's reaction, nothing for a creature. */
export const lockTail = (u: Pick<Unit, 'mastery'>): number => (u.mastery === undefined ? 0 : reactMs(u));

/** SpellMgr's SPELL_PREVENTION_TYPE_PACIFY: the spells a pacified unit cannot cast (the dump's `prevention` 2: the melee and weapon abilities). */
export const PREVENTED_BY_PACIFY = 2;

/** When the unit's pacify auras end (0: it is not pacified; Infinity: one of them never fades). */
export function pacifiedUntil(u: Pick<Unit, 'auras'>): number {
  let end = 0;
  for (const a of u.auras) if (a.kind === 'pacify' && a.until > end) end = a.until;
  return end;
}

/**
 * When the unit may cast this spell again as far as locks go (0: no lock holds it). A pacify holds the spells of the pacify prevention
 * type (Spell.cpp:6086), whatever their school; a silence and a school's lock hold any school but the physical one.
 */
export function lockEnd(u: Pick<Unit, 'lockedUntil' | 'silencedUntil' | 'auras'>, spell: Pick<SpellDef, 'school' | 'prevention'>): number {
  const pacified = spell.prevention === PREVENTED_BY_PACIFY ? pacifiedUntil(u) : 0;
  if (spell.school === 'physical') return pacified;
  return Math.max(u.silencedUntil ?? 0, u.lockedUntil?.[spell.school] ?? 0, pacified);
}

/** Whether a silence or the lock of the spell's school keeps the unit from casting it now. */
export const spellLocked = (u: Pick<Unit, 'lockedUntil' | 'silencedUntil' | 'auras'>, spell: Pick<SpellDef, 'school' | 'prevention'>, now: number): boolean => lockEnd(u, spell) > now;

/** Locks a school on a unit until `until` (never shortens a lock it has). */
export function lockSchool(u: Unit, school: School, until: number): void {
  const l = (u.lockedUntil ??= {});
  if ((l[school] ?? 0) < until) l[school] = until;
}
