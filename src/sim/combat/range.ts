import { CONFIG } from '../config.ts';
import { reactMs, spellLocked } from './lock.ts';
import { foeOf } from './rotation.ts';
import { cost } from './spells.ts';
import { CASTER_DPS } from './stats.ts';
import type { Fight, Unit } from './types.ts';

/*
 * The one place the sim reads a distance from: the hunter's dead zone. Classic's ranged weapon and his shots and stings cannot
 * be used on a monster that is on him (SpellRange's minimum, 8 yd), so a hunter a monster is after fights with his melee weapon
 * and his melee skills (Raptor Strike) once it has reached him. Nothing else is distance: the sim reads only whom a foe is after
 * (its `target`, and since when) and how long a monster takes to close up on a victim who stands at range (`walkInMs`: the range he
 * stands at over the monster's own run).
 *
 * A creature with `ranged` (a caster or a shooter) fights from a distance in the core (UnitAI.cpp, TYPE_PROXIMITY) and walks in when
 * its victim is on it, it has no mana for its main spell or the spell is prevented. The sim maps that onto the same no-yard model:
 * `reaching` (the victim is a melee unit fighting it), `inReach` (it has had its walk) and `updateMode`, which flips
 * `Unit.mode`. A creature in ranged mode does not white-swing, and does not close a hunter (`closed`). An enemy player has no `mode`:
 * the party's own `atRange` rule, sides swapped (`standsOff`), says whether he stands back (a mage after the hunter never closes on him).
 */

/** A hunter with a ranged weapon: the one unit the dead zone gates (a caster or a melee class is never gated, the monster walks to them). */
export const shooter = (u: Unit): boolean => u.cls === 'Chasseur' && !!u.stats.ranged;

/** A caster with a wand in the ranged slot: Classic's Shoot, an auto-repeat ranged blow it fires between its casts (fight.ts). */
export const wanding = (u: Unit): boolean => !!u.stats.ranged?.wand && !u.autoMelee;

/**
 * Whether a party unit fights from range, out of a foe's melee reach (threat.ts: it pulls at 130 %, not 110 %): a healer, a caster
 * of the damage role (stats.ts CASTER_DPS: the wand classes) out of a form, a Moonkin, a hunter shooting (no foe has reached him). The others are in melee.
 */
export function atRange(fight: Fight, u: Unit): boolean {
  if (u.kind === 'pet') return false;
  if (shooter(u)) return !closed(fight, u);
  return u.role === 'heal' || (u.role === 'dps' && !!u.cls && CASTER_DPS.has(u.cls) && u.form === 'none') || u.form === 'moonkin';
}

/**
 * Whether a foe stands back from the party: a creature in ranged mode, or an enemy player (a foe-side mate) fighting from range
 * (`atRange`, the party's own rule with the sides swapped: a caster, a healer, a Moonkin, a hunter shooting). A pet is never at range.
 */
export const standsOff = (fight: Fight, f: Unit): boolean => f.mode === 'ranged' || (f.side === 'foe' && f.kind === 'mate' && atRange(fight, f));

/** Whether a unit is held by a root: it cannot walk (its blows and walks are `meleeReach`'s), its casts go on. */
export const rooted = (fight: Fight, u: Unit): boolean => u.auras.some((a) => a.kind === 'root' && a.until > fight.now);

/** Since when a foe has been walking to its victim: it counts from the target, or from the switch to melee, whichever is later. */
export const walkingSince = (f: Unit): number => Math.max(f.targetSince, f.modeSince ?? 0);

const W = CONFIG.combat.walkIn;

/** How far from its foes a unit that fights from range stands, in yards: where its opener was cast from, else its weapon's range. */
const standYd = (u: Unit): number => u.standYd ?? (shooter(u) ? W.bow : W.spell);

/** How long a foe takes to come within `to` yards of a victim who stands at range (`from` yards away), at its own run (a player's for an enemy player). */
export const walkInMs = (f: Unit, victim: Unit, to: number = W.melee, from: number = standYd(victim)): number =>
  (1000 * Math.max(0, from - to)) / (W.runYdS * (f.creature?.run ?? 1));

/** How long a foe takes to reach its victim: its walk to one at range; one that fights in melee runs at it too (`closeMs`). */
export const approachMs = (fight: Fight, f: Unit, victim: Unit): number => (atRange(fight, victim) ? walkInMs(f, victim) : CONFIG.combat.closeMs);

/** `approachMs` by unit id, for the render: how long a foe takes to reach the victim it is after now (undefined: it is after nobody). */
export const walksOf = (fight: Fight) => (id: string): number | undefined => {
  const f = fight.units.get(id);
  const v = f && victimOf(fight, f);
  return v && approachMs(fight, f, v);
};

// shortcut: his blade answers from the dead zone's edge, 3 yd (0.4 s) before the monster's own first blow; split `closed` in two if that time ever matters.
/** Whether a living foe after this unit has had the time to walk into its dead zone: it stands in melee with it (a foe standing off, `standsOff`, never closes). */
export function closed(fight: Fight, u: Unit): boolean {
  for (const f of fight.foes) if (f.alive && !rooted(fight, f) && f.target === u.id && !standsOff(fight, f) && fight.now - walkingSince(f) >= walkInMs(f, u, W.deadZone)) return true;
  return false;
}

/** When the nearest foe after this unit will have closed up (Infinity when none is after him; a foe standing off does not close). */
export function closesAt(fight: Fight, u: Unit): number {
  let at = Infinity;
  for (const f of fight.foes) if (f.alive && !rooted(fight, f) && f.target === u.id && !standsOff(fight, f)) at = Math.min(at, walkingSince(f) + walkInMs(f, u, W.deadZone));
  return at;
}

const victimOf = (fight: Fight, f: Unit): Unit | undefined => (f.target ? fight.units.get(f.target) : undefined);

/**
 * Whether a foe is after a melee unit of the party that fights it, one that is free to stand and trade blows (no root): the case in
 * which a caster standing back is to walk in. Pure.
 */
export function reaching(fight: Fight, f: Unit): boolean {
  if (rooted(fight, f)) return false;
  const v = victimOf(fight, f);
  if (!v || !v.alive || v.side === f.side || atRange(fight, v)) return false;
  if (foeOf(v, fight) !== f) return false;
  return !rooted(fight, v);
}

/**
 * Whether a melee blow of `attacker` can land on `target`: always, unless the attacker is rooted (it does not walk), then only on a unit
 * already at it. A rooted foe reaches a party unit that is not at range and is fighting it; a rooted party unit reaches any foe that stands in
 * melee (not in ranged mode), once it has closed on a victim at range (walkInMs): the unit stood at it already, flanking the tank's foe, as a
 * rooted player does in Classic (the Razorfen Downs / Maraudon probe of #246: held to its own aggro, a rooted DPS was a stunned one). A rooted caster's spells are not melee blows: they are not asked here.
 * A party unit running away (`runUntil`) is reached only by a foe still after it that is neither slowed nor rooted (it keeps up), and not once its threat drop landed.
 */
export function meleeReach(fight: Fight, attacker: Unit, target: Unit): boolean {
  if (attacker.side === 'foe' && target.side === 'party' && (target.runUntil ?? 0) > fight.now) {
    return !target.slipped && attacker.target === target.id && !attacker.auras.some((a) => (a.kind === 'slow' || a.kind === 'root') && a.until > fight.now);
  }
  if (!rooted(fight, attacker)) return true;
  if (attacker.side === 'foe') return target.side !== 'foe' && !atRange(fight, target) && foeOf(target, fight) === attacker;
  if (target.side !== 'foe' || standsOff(fight, target)) return false;
  const v = victimOf(fight, target);
  // A foe on a melee unit stands in the middle of the group; one walking to a caster at range has to close first (walkInMs).
  return !v || !atRange(fight, v) || fight.now - walkingSince(target) >= walkInMs(target, v);
}

/** Whether a rooted unit's melee blow has nobody at it: the unit it strikes (a foe's victim, the party's focus) is out of its reach. */
export function meleeHeld(fight: Fight, u: Unit): boolean {
  if (!rooted(fight, u)) return false;
  const t = u.side === 'party' ? foeOf(u, fight) : victimOf(fight, u);
  return !!t && !meleeReach(fight, u, t);
}

/**
 * The unit a foe's melee blow lands on. A foe that walks strikes its victim. A rooted one strikes its victim while it stands at it; with the
 * victim out of reach it turns on the living party unit at it (`meleeReach`) with the most threat on it, as CMaNGOS's
 * `Unit::SelectHostileTarget` does (an unreachable victim yields to the highest-threat attacker in melee reach), or on nobody. A tie goes to
 * the first in party order (no draw). `f.target` is left alone: this is a swing target only, so threat, Taunt and `retarget` are unchanged.
 */
export function reachTarget(fight: Fight, f: Unit): Unit | null {
  const victim = victimOf(fight, f) ?? null;
  if (!rooted(fight, f)) return victim;
  if (victim && meleeReach(fight, f, victim)) return victim;
  let best: Unit | null = null;
  let bestThreat = -Infinity;
  for (const u of fight.party) {
    if (!u.alive || !meleeReach(fight, f, u)) continue;
    const t = f.threat.get(u.id) ?? 0;
    if (t > bestThreat) { best = u; bestThreat = t; }
  }
  return best;
}

/**
 * Whether a foe has reached its victim, for a `near` cast and for the switch to melee. In ranged mode: it is `reaching` and
 * has had its walk (`ranged.reachAt`, set by `updateMode` when the reaching began). In melee mode: the victim is a melee unit
 * (it is on it), or it has had its walk (walkInMs) since it took the victim or switched to melee.
 */
export function inReach(fight: Fight, f: Unit): boolean {
  if (f.mode === 'ranged') return reaching(fight, f) && f.ranged?.reachAt != null && fight.now >= f.ranged.reachAt;
  const v = victimOf(fight, f);
  if (!v || !v.alive) return false;
  if (rooted(fight, f)) return meleeReach(fight, f, v);
  if (!atRange(fight, v)) return true;
  return fight.now - walkingSince(f) >= walkInMs(f, v);
}

/**
 * Whether a foe's victim is out of its melee reach: nobody to hold it, or the victim stands at range (a healer, a caster: `atRange`), so its
 * melee has nothing to strike and a cast of its own for that case is played (Ragnaros's Magma Blast, Ouro's Boulder: their scripts cast it when
 * `CanReachWithMeleeAttack` fails, boss_ragnaros.cpp, boss_ouro.cpp). A melee unit holding the foe is in reach.
 */
export function outOfReach(fight: Fight, f: Unit): boolean {
  const v = victimOf(fight, f);
  return !v || !v.alive || v.side === f.side || atRange(fight, v);
}

/** How long a foe takes to reach a victim that is a melee unit once it starts for it: the victim sees it and runs (reactMs, by its mastery), then closeMs. */
const reachDelay = (_fight: Fight, _f: Unit, victim: Unit): number => reactMs(victim) + CONFIG.combat.closeMs;

/** Whether a ranged creature's main spell cannot be cast: it is silenced, or an interrupt has locked the spell's school (lock.ts). */
export function prevented(fight: Fight, f: Unit): boolean {
  const id = f.creature?.ranged?.main[0];
  const spell = id === undefined ? undefined : fight.content.spells[id];
  if (!spell) return (f.silencedUntil ?? 0) > fight.now;
  return spellLocked(f, spell, fight.now);
}

/** The cost the creature pays for its first main spell (0: it costs no mana, or the spell is unknown). */
function mainCost(fight: Fight, f: Unit): number {
  const id = f.creature?.ranged?.main[0];
  const spell = id === undefined ? undefined : fight.content.spells[id];
  return spell && spell.power === 'mana' ? cost(f, spell) : 0;
}

/**
 * The core's mode rules (UnitAI.cpp), on the sim's terms. Keeps `ranged.reachAt` current (now + the walk when `reaching` begins,
 * null when it stops: the caller schedules a 'mode' event for a new `reachAt`), then switches: no `ranged`, or `off` → melee;
 * `noMelee` → ranged; ranged → melee on `inReach`, out of mana (`oom`) or the main spell `prevented`; melee → ranged when it is not
 * `reaching`, has more than `distanceK` times the main spell's cost (or it costs nothing) and the spell is not prevented, clearing
 * `oom`. A switch notes `modeSince`; to melee against a victim at range it pushes the next white blow to a walk away.
 */
export function updateMode(fight: Fight, f: Unit): void {
  const r = f.ranged;
  const def = f.creature?.ranged;
  if (!r || !def || !f.alive) return;
  const now = fight.now;
  const v = victimOf(fight, f);
  if (reaching(fight, f)) {
    if (r.reachAt === null && v) r.reachAt = now + reachDelay(fight, f, v);
  } else r.reachAt = null;
  const was = f.mode ?? 'melee';
  let next: 'ranged' | 'melee';
  if (r.off) next = 'melee';
  else if (def.noMelee) next = 'ranged';
  else if (was === 'ranged') next = inReach(fight, f) || r.oom || prevented(fight, f) ? 'melee' : 'ranged';
  else {
    const c = mainCost(fight, f);
    next = !reaching(fight, f) && (c === 0 || f.mana > CONFIG.combat.creature.distanceK * c) && !prevented(fight, f) ? 'ranged' : 'melee';
    if (next === 'ranged') r.oom = false;
  }
  if (next === was) return;
  f.mode = next;
  f.modeSince = now;
  if (next === 'melee' && v && atRange(fight, v)) {
    const at = now + walkInMs(f, v);
    if (f.swingAt < at) f.swingAt = at;
    if (f.offSwingAt < at) f.offSwingAt = at;
  }
}

/** How a foe is fighting now, for the render: running away, standing back, or in melee. */
export function foeMode(fight: Fight, u: Unit): 'flee' | 'ranged' | 'melee' {
  if ((u.fleeUntil ?? 0) > fight.now) return 'flee';
  return u.mode === 'ranged' ? 'ranged' : 'melee';
}
