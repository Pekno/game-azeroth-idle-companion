import type { SpellDef } from '../../../content/types.ts';
import { atRange } from '../range.ts';
import { addThreat, retarget, taunt } from '../threat.ts';
import type { Fight, Unit } from '../types.ts';
import type { BossScript } from './index.ts';

/*
 * The Twin Emperors (boss_twinemperors.cpp, CMaNGOS ScriptDevAI; decided on #158, the owner, 2026-11-16):
 * - a life they share by percent (DamageTaken, TW:96-111): when one loses `taken`, the other loses `taken / its max × the twin's max`, and dies
 *   when that would take it to 0 (Twin Suicide, 26627);
 * - Twin Teleport, cast by Vek'lor 35 s after the pull and every 35 s (VEKLOR_TELEPORT, TW:292 and 392-397): the two swap places, each has its
 *   threat reset (DoResetThreat, TeleportTwin TW:349-356) and stands still for 2 s (StartDelayedAttack, TW:145-152, EMPEROR_TELEPORT_DELAY), then
 *   takes up whom it finds there: the raid's tanks, who held one emperor, hold the other.
 * - Vek'lor is immune to physical damage (schoolImmune), so no physical tank can hold him, and Classic's raids held him with a warlock at range
 *   (Searing Pain; decided 2026-11-25, « Vek'lor held by a warlock »): the raid's warlock (the most shadow resistance, then the most life) is assigned to him, `holds` him and
 *   starts every threat race on him with the taunt rule's top + 1 (the teleport wipes all threat, DoResetThreat, UnitAI.cpp:775), and the physical tanks
 *   keep Vek'nilash. A fallen holder gives way to the next warlock; with none, the tanks hold the twins as before (and swap them at each teleport).
 * - Arcane Burst (568, radius 10 yd) is cast only when his top-aggro target stands within it (VEKLOR_ARCANE_BURST, TW:385-391, SELECT_FLAG_USE_EFFECT_RADIUS):
 *   a holder at range (a warlock, `atRange`) gets none of it, a tank in melee does.
 * Left out, as decided: Heal Brother (never cast, so nothing heals an emperor: HealedBy, TW:113-125, the share of a heal copied to the twin, has
 * no reader), the room's bugs (Explode Bug, Mutate Bug) and the yells. Vek'lor's melee is off (TW:300-301, `meleeOff`); his 40 yd are not played (the sim has no
 * yards: a victim at range stands outside his Arcane Burst's 10 yd, a victim in melee inside it).
 */

const VEKLOR = 'npc:15276';
const VEKNILASH = 'npc:15275';

/** The script's timers: Twin Teleport, and Vek'lor's look at his threat (and at the warlock who holds him: a fallen one gives way). */
const TELEPORT = 1;
const WATCH = 2;
/** Twin Teleport's cadence (VEKLOR_TELEPORT's first delay and its reset, TW:292 and 395). */
const TELEPORT_MS = 35_000;
/** The pause each twin keeps after the teleport (EMPEROR_TELEPORT_DELAY's reset, TW:151). */
const DELAY_MS = 2_000;
/** How often the holder is looked at (game ms). */
const WATCH_MS = 1_000;
/** Arcane Burst, the spell Vek'lor casts only on a victim within its 10 yd. */
const ARCANE_BURST = 568;
/** The class of the raid's warlocks (a member's `cls`). */
const WARLOCK = 'Démoniste';

const emperor = (fight: Fight, id: string): Unit | undefined => fight.encounter?.bosses.find((b) => b.creature?.id === id);

/** The unit that holds Vek'lor now: the assigned warlock while he stands, else null (the tanks hold the twins). */
function holderOf(fight: Fight): Unit | null {
  const id = fight.encounter?.state.holder;
  const u = typeof id === 'string' ? fight.units.get(id) : undefined;
  return u?.alive ? u : null;
}

/**
 * Assigns the raid's warlock to Vek'lor: the damage warlock standing with the most shadow resistance (his Shadow Bolts), then the most life (the best geared). The physical tanks that held Vek'lor hold
 * Vek'nilash; the warlock's threat goes on top (the taunt rule's top + 1) and Vek'lor turns on him. No warlock standing: nobody is assigned.
 */
function assign(fight: Fight, veklor: Unit, veknilash: Unit): void {
  const enc = fight.encounter;
  if (!enc) return;
  const lock = fight.party
    .filter((u) => u.alive && !u.idle && u.kind !== 'pet' && u.cls === WARLOCK && u.role === 'dps')
    .sort((a, b) => (b.stats.resist.shadow ?? 0) - (a.stats.resist.shadow ?? 0) || b.stats.hpMax - a.stats.hpMax)[0];
  enc.state.holder = lock?.id ?? null;
  if (!lock) return;
  for (const u of fight.party) if (u.holds === veklor.id) u.holds = veknilash.id;
  lock.holds = veklor.id;
  // (Whoever got threat in the first moments, the tanks' Sunder and Consecration, is no holder: the race starts again with the warlock on top.)
  fight.wipeThreat(veklor);
  taunt(veklor, lock, fight.now);
}

/**
 * The twins swap places: both lose their threat and stand still for DELAY_MS. With a warlock on Vek'lor each one stays where it is (the warlock turns
 * Vek'lor again, the tanks Vek'nilash: Classic's raids re-picked him); otherwise the raid's tanks swap their emperor (the one that held Vek'lor now holds
 * Vek'nilash and the reverse) and each emperor turns on the tank that holds it now.
 */
function teleport(fight: Fight, a: Unit, b: Unit): void {
  const holder = holderOf(fight);
  if (!holder) {
    for (const u of fight.party) {
      if (u.holds === a.id) u.holds = b.id;
      else if (u.holds === b.id) u.holds = a.id;
    }
  }
  for (const boss of [a, b]) {
    fight.wipeThreat(boss);
    if (holder && boss === a) {
      taunt(boss, holder, fight.now);
    } else {
      const tank = fight.party.find((u) => u.alive && u.holds === boss.id);
      if (tank) {
        addThreat(boss, tank, 1);
        retarget(boss, fight);
      }
    }
    fight.hold(boss, fight.now + DELAY_MS);
  }
}

export const TWINS: Record<string, BossScript> = {
  twins: {
    onPull(fight) {
      const veklor = emperor(fight, VEKLOR);
      const veknilash = emperor(fight, VEKNILASH);
      if (!veklor) return;
      // Vek'lor makes no melee blow: he casts from 40 yd (Reset, TW:300-301, m_meleeEnabled = false).
      fight.meleeOff(veklor);
      fight.encounterAt(fight.now + TELEPORT_MS, TELEPORT, veklor);
      if (veknilash) {
        assign(fight, veklor, veknilash);
        fight.encounterAt(fight.now + WATCH_MS, WATCH, veklor);
      }
    },

    onTimer(fight, key, unit) {
      if (key === WATCH) {
        if (!unit.alive) return;
        // Vek'lor makes no blow, so nothing in the fight looks at his threat again: he does it here, as a creature does after each swing (a victim who fell, a new top).
        // The holder fell: the next warlock takes Vek'lor (top + 1), else a tank does (and the teleport swaps the twins again).
        if (fight.encounter?.state.holder && !holderOf(fight)) {
          const veknilash = emperor(fight, VEKNILASH);
          if (veknilash?.alive) assign(fight, unit, veknilash);
          if (!holderOf(fight)) {
            const tank = fight.party.find((u) => u.alive && u.role === 'tank' && u.kind !== 'pet' && u.holds !== undefined);
            if (tank) {
              tank.holds = unit.id;
              taunt(unit, tank, fight.now);
            }
          }
        }
        retarget(unit, fight);
        fight.encounterAt(fight.now + WATCH_MS, WATCH, unit);
        return;
      }
      if (key !== TELEPORT || !unit.alive) return;
      const veknilash = emperor(fight, VEKNILASH);
      // (Vek'lor casts it, and TW:337 wants the other one there: both stand, or no teleport. They die together in any case.)
      if (veknilash?.alive) teleport(fight, unit, veknilash);
      fight.encounterAt(fight.now + TELEPORT_MS, TELEPORT, unit);
    },

    /** Arcane Burst only on a top-aggro victim within its radius: a warlock at range holding Vek'lor is out of it (TW:385-391). */
    canCast(fight: Fight, unit: Unit, spell: SpellDef): boolean {
      if (unit.creature?.id !== VEKLOR || spell.id !== ARCANE_BURST) return true;
      const victim = unit.target ? fight.units.get(unit.target) : undefined;
      return !!victim?.alive && !atRange(fight, victim);
    },

    /**
     * The shared life. `fight.setLife` makes no blow, so the copy never comes back here: the Twin Empathy that CMaNGOS filters out (TW:98) cannot
     * loop. The twin dies when the copy would take it to 0 or under (TW:105-106), and when this one is falling (its life is already at 0).
     */
    onDamaged(fight, to, by, taken) {
      const twin = fight.encounter?.bosses.find((b) => b !== to);
      if (!twin?.alive) return;
      const copy = (taken / to.stats.hpMax) * twin.stats.hpMax;
      fight.setLife(twin, to.hp <= 0 || twin.hp <= copy ? 0 : twin.hp - copy, by);
    },
  },
};
