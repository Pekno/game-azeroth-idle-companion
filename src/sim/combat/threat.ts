import type { School, SpellDef } from '../../content/types.ts';
import { CONFIG } from '../config.ts';
import { crowdOf } from './auras.ts';
import { modsOf, NO_MODS } from './mods.ts';
import { atRange } from './range.ts';
import { isHidden } from './spells.ts';
import type { Fight, Unit } from './types.ts';

/* Threat: what each foe holds against each party unit, and who it hits. */

const T = CONFIG.combat.threat;

/** An enemy player or their pet: a unit of the foe side who is not a monster. Threat and taunts do not steer them (see playerTarget). */
export const isPlayerFoe = (u: Unit): boolean => u.side === 'foe' && (u.kind === 'mate' || u.kind === 'pet');

/** A player foe notes the damage a party unit dealt to it: a plain tally (no threat multiplier), a totem's for its owner, a pet's for the pet. */
export function noteDamage(foe: Unit, by: Unit, amount: number): void {
  if (amount <= 0) return;
  (foe.dmgFrom ??= new Map()).set(by.id, (foe.dmgFrom.get(by.id) ?? 0) + amount);
}

/**
 * Whom an enemy player attacks, with no rng: the first living party healer (role `heal`) standing; else the living party unit
 * that has dealt this player the most damage (a tie goes to the first in party order); with no damage yet, the hero. A stealthed
 * unit is not a target, as for a monster. Threat and taunts are ignored. Null when nobody is left to hit.
 */
export function playerTarget(foe: Unit, fight: Fight): Unit | null {
  let first: Unit | null = null;
  let hero: Unit | null = null;
  let best: Unit | null = null;
  let bv = 0;
  // (A member held as a sheep is left alone while another stands, as the party does for a foe: `focusFoe`.)
  const free = fight.party.some((u) => u.alive && !isHidden(u.form) && u.kind !== 'totem' && !crowdOf(u));
  // (A unit the rules put first, in a versus fight, before the healer rule.)
  if (fight.versus) for (const u of fight.party) if (u.prey && u.kind !== 'pet' && u.alive && !isHidden(u.form) && u.kind !== 'totem' && !(free && crowdOf(u))) return u;
  for (const u of fight.party) {
    if (!u.alive || isHidden(u.form) || u.kind === 'totem' || (free && crowdOf(u))) continue;
    if (u.role === 'heal' && u.kind !== 'pet') return u;
    first ??= u.kind === 'pet' ? null : u;
    if (u.id === 'hero') hero = u;
    const v = foe.dmgFrom?.get(u.id) ?? 0;
    if (v > bv) { bv = v; best = u; }
  }
  return best ?? hero ?? first ?? defaultTarget(fight);
}

/** Adds (or, negative, takes away) threat on a foe; never below 0. */
export function addThreat(foe: Unit, by: Unit, amount: number): void {
  if (foe.side !== 'foe' || by.side !== 'party') return;
  foe.threat.set(by.id, Math.max(0, (foe.threat.get(by.id) ?? 0) + amount));
}

/**
 * A unit sheds all its threat on a foe (Feign Death): the foe forgets them, and if it was hitting them it turns on the top threat of the
 * others, else on whom it would pick with nobody having threat (a tank, a tank's pet, the first player: `holderOf`), leaving the unit
 * only when nobody else is up.
 */
export function dropThreat(foe: Unit, by: Unit, fight: Fight): void {
  if (foe.side !== 'foe') return;
  foe.threat.delete(by.id);
  if (foe.target !== by.id || isPlayerFoe(foe)) return;
  const others = fight.party.filter((u) => u !== by);
  let best: Unit | null = null;
  let bv = 0;
  for (const u of others) {
    const v = u.alive ? foe.threat.get(u.id) ?? 0 : 0;
    if (v > bv) { bv = v; best = u; }
  }
  const next = best ?? holderOf(others);
  if (next) aim(foe, next.id, fight.now);
}

/** The living party unit a foe holds the most threat against; null with none. */
export function topThreat(foe: Unit, fight: Fight): Unit | null {
  let best: Unit | null = null;
  let bv = -1;
  for (const u of fight.party) {
    if (!u.alive) continue;
    const v = foe.threat.get(u.id) ?? 0;
    if (v > bv) { bv = v; best = u; }
  }
  return best && bv > 0 ? best : null;
}

/**
 * Who a foe hits before anyone has threat: a tank member, else a tank pet (the hunter's beast is sent in first, the Voidwalker
 * too), else the first living party unit that is not a pet (and, with nobody else, a pet).
 */
export const defaultTarget = (fight: Fight): Unit | null => holderOf(fight.party);

/** defaultTarget over a party list (the estimate asks it with no fight under way). */
export function holderOf(party: readonly Unit[]): Unit | null {
  let tankPet: Unit | null = null;
  let first: Unit | null = null;
  let pet: Unit | null = null;
  for (const u of party) {
    if (!u.alive || isHidden(u.form)) continue;
    if (u.kind === 'pet') {
      if (u.role === 'tank') tankPet ??= u;
      pet ??= u;
      continue;
    }
    if (u.role === 'tank') return u;
    first ??= u;
  }
  return tankPet ?? first ?? pet;
}

/** Points a foe at a victim, noting when (range.ts reads how long it has been after it); nothing moves when the victim is the same. */
function aim(foe: Unit, id: string | null, now: number): void {
  if (foe.target === id) return;
  foe.target = id;
  foe.targetSince = now;
}

/** The living unit a taunt aura on the foe forces it to attack (Taunt's and Growl's MOD_TAUNT, 3 s), or null. */
function taunter(foe: Unit, fight: Fight): Unit | null {
  for (let i = foe.auras.length - 1; i >= 0; i--) {
    const a = foe.auras[i];
    if (a.kind !== 'taunt' || a.until <= fight.now) continue;
    const by = fight.units.get(a.by);
    if (by?.alive) return by;
  }
  return null;
}

/**
 * The foe's target after a swing or a cast: a taunted foe attacks its taunter for the aura's time; otherwise it keeps its
 * victim until another unit's threat passes the victim's by `switchAt` (110 %) in melee reach, `switchAtRange` (130 %) from
 * range, a dead or missing victim being replaced by the top threat or the default. Each challenger is weighed at its own reach.
 */
export function retarget(foe: Unit, fight: Fight): void {
  const now = fight.now;
  if (isPlayerFoe(foe)) {
    // An enemy's pet goes for whom its owner is after; on its own once they are down.
    const owner = foe.kind === 'pet' && foe.owner ? fight.units.get(foe.owner) : undefined;
    aim(foe, (owner?.alive && owner.target ? owner.target : playerTarget(foe, fight)?.id) ?? null, now);
    return;
  }
  const forced = taunter(foe, fight);
  if (forced) {
    aim(foe, forced.id, now);
    return;
  }
  const cur = foe.target ? fight.units.get(foe.target) : undefined;
  if (!cur || !cur.alive) {
    aim(foe, (topThreat(foe, fight) ?? defaultTarget(fight))?.id ?? null, now);
    return;
  }
  const curT = foe.threat.get(cur.id) ?? 0;
  let best: Unit | null = null;
  let bv = 0;
  for (const u of fight.party) {
    if (!u.alive || u === cur) continue;
    const v = foe.threat.get(u.id) ?? 0;
    if (v <= bv || v <= curT * T.switchAt) continue;
    if (v > curT * T.switchAtRange || !atRange(fight, u)) { bv = v; best = u; }
  }
  if (best) aim(foe, best.id, now);
}

/** A taunt: the taunter's threat becomes the top plus one and the foe turns on it. */
export function taunt(foe: Unit, by: Unit, now: number): void {
  if (isPlayerFoe(foe)) return;
  let max = 0;
  for (const v of foe.threat.values()) if (v > max) max = v;
  foe.threat.set(by.id, Math.max(foe.threat.get(by.id) ?? 0, max + 1));
  aim(foe, by.id, now);
}

/**
 * The threat multiplier of a unit's damage: its own (`stats.threatMult`: the passive spells of its form carry a warrior's Defensive Stance and a
 * druid's bear form, ×1.3, as auras), and the tank role's for the other classes (the paladin).
 * `school`: the school of the blow, for the percents of single schools (`UnitStats.threatBySchool`).
 */
export const threatMultOf = (u: Unit, school?: School): number =>
  u.stats.threatMult * (school ? u.stats.threatBySchool?.[school] ?? 1 : 1) * (u.cls === 'Guerrier' || u.cls === 'Druide' ? 1 : u.role === 'tank' && u.kind !== 'pet' ? T.tankMult : 1);

/**
 * The threat of a blow that did `gross` damage (before the victim's absorbs went off it): the damage times the striker's threat multiplier, plus
 * the spell's own flat threat (`SpellDef.threat`), the whole scaled by the striker's threat modifiers on that spell (Defiance, Improved Righteous
 * Fury…: `modsOf`). `spell` is absent for a white blow.
 */
export function threatOf(by: Unit, spell: SpellDef | undefined, gross: number, school: School = spell?.school ?? 'physical'): number {
  const t = gross * threatMultOf(by, school) + (spell?.threat ?? 0);
  if (!spell || !by.mods) return t;
  const m = modsOf(by, spell);
  return m === NO_MODS ? t : t * (1 + m.threatPct / 100);
}

/* Minding the threat: what a damage dealer does so as not to pull the foe off the tank (CONFIG.combat.threat.mind). */

const MIND = T.mind;
const lerp = (pair: readonly [number, number], mastery: number): number => pair[0] + (pair[1] - pair[0]) * (Math.min(100, Math.max(0, mastery)) / 100);

/**
 * Whether a spell is a tank's threat filler: a debuff of the enemy that carries flat threat and no blow (Sunder Armor, Demoralizing Shout and
 * Roar, Faerie Fire), cast again over its own full stacks by a tank who has nothing else to press (fight.ts decide, after the bar).
 */
export const threatFiller = (u: Unit, s: SpellDef): boolean =>
  u.role === 'tank' && u.kind !== 'pet' && u.side === 'party' && (s.threat ?? 0) > 0
  && s.effects.some((e) => e.kind === 'aura' && e.target === 'enemy') && !s.effects.some((e) => e.kind === 'damage' || e.kind === 'threat' || e.kind === 'taunt');

/** Whether a spell hurts its foe: a direct blow or a dot of the enemy (not a heal, a buff, a taunt or a kick). */
export const dealsDamage = (s: SpellDef): boolean => s.effects.some((e) => e.kind === 'damage' || (e.kind === 'aura' && e.aura === 'dot' && e.target === 'enemy'));

/** Whether a tank pet counts as the tank to mind against this foe: only an elite or a rare (`mind.tankPetsVs`), not a normal monster. */
const petTanks = (foe: Unit | undefined): boolean => !!foe?.creature && MIND.tankPetsVs.includes(foe.creature.rank);

/**
 * The Maitrise a party unit minds its threat with, undefined when it does not: a tank or a healer (and a totem), a unit with no tank beside it
 * (a living party unit of the tank role, a tank pet too against an elite or a rare: `MIND.tankPetsVs`), or a creature (no Maitrise). A damage pet takes its owner's.
 */
export function mindingMastery(u: Unit, party: readonly Unit[], foe: Unit | undefined): number | undefined {
  if (u.side !== 'party' || u.role === 'tank' || u.role === 'heal' || u.kind === 'totem') return undefined;
  if (!party.some((t) => t !== u && t.alive && t.role === 'tank' && (t.kind !== 'pet' || petTanks(foe)))) return undefined;
  if (u.mastery !== undefined) return u.mastery;
  return u.kind === 'pet' && u.owner ? party.find((o) => o.id === u.owner)?.mastery : undefined;
}

/** The share of the tank's threat a minding unit keeps under (the estimate's threat race clamps the hero's threat to it), undefined for a unit that does not mind. */
export function mindCapOf(u: Unit, party: readonly Unit[], foe: Unit | undefined, ranged = false): number | undefined {
  const m = mindingMastery(u, party, foe);
  return m === undefined ? undefined : lerp(ranged ? MIND.cap.ranged : MIND.cap.melee, m);
}

/** The seconds a damage dealer waits at the pull for the tank (the estimate's prelude): 0 for a unit that does not mind. */
export function openWaitSec(u: Unit, party: readonly Unit[], foe: Unit | undefined): number {
  const m = mindingMastery(u, party, foe);
  return m === undefined ? 0 : lerp(MIND.openMs, m) / 1000;
}

/**
 * When a damage dealer may strike `foe`, as a clock time (`fight.now`: nothing holds it). It applies to a party unit that is neither a tank nor a
 * healer, with a living tank beside it, in a fight where nobody is hit by threat-blind players (`Fight.minding`), against a monster:
 * - until the opening wait is over (`openMs` after the foe joined, longer with Maitrise) it holds;
 * - after it, while the foe is on a tank and the unit's threat on the foe is at the cap (`cap`, a share of that tank's, tighter with Maitrise) it
 *   looks again every `pollMs`;
 * - a foe on someone else, or on nobody, and a tank with no threat on it, leave it free.
 * No random number: a pure function of Maitrise and the threat on the foe.
 */
export function mindHold(u: Unit, foe: Unit, fight: Fight): number {
  const now = fight.now;
  if (!fight.minding || u.side !== 'party' || foe.side !== 'foe' || isPlayerFoe(foe)) return now;
  const m = mindingMastery(u, fight.party, foe);
  if (m === undefined) return now;
  const opens = (foe.enteredAt ?? 0) + lerp(MIND.openMs, m);
  if (now < opens) return opens;
  // The cap guards the tank's own foe: one loose on someone else, or on nobody, has no victim to protect.
  const victim = foe.target ? fight.units.get(foe.target) : undefined;
  // (A raid encounter's script can give the hold to someone who is no tank, a warlock on Vek'lor: he `holds` it.)
  if (!victim?.alive || victim === u || (victim.role !== 'tank' && !victim.holds) || (victim.kind === 'pet' && !petTanks(foe))) return now;
  const tank = foe.threat.get(victim.id) ?? 0;
  if (tank > 0 && (foe.threat.get(u.id) ?? 0) >= tank * lerp(atRange(fight, u) ? MIND.cap.ranged : MIND.cap.melee, m)) return now + MIND.pollMs;
  return now;
}
