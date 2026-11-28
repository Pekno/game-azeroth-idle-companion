import type { SpellDef } from '../../../content/types.ts';
import { CONFIG } from '../../config.ts';
import type { Fight, Unit } from '../types.ts';
import type { BossScript } from './index.ts';

/*
 * Thaddius (boss_thaddius.cpp, CMaNGOS ScriptDevAI; decided 2026-11-25, « Naxxramas's mechanics are scripted from CMaNGOS »):
 * the encounter is two phases, played from the pull (the fight holds Thaddius, kept away, and Stalagg and Feugen, the config's `summonedAdds` of Thaddius).
 *
 * Phase 1, Stalagg and Feugen (boss_thaddiusAddsAI):
 * - Their casts are their lists' (the 4772 update, 1592901 and 1593001): Stalagg's Power Surge (28134, 10-15 s then every 10-15 s), War Stomp (28125, 8-10 s then
 *   8-10 s) and Magnetic Pull (28338, every 20 s, from 20 s), Feugen's Static Field (28135, 10-15 s, every 10-15 s) and War Stomp.
 * - Death prevention (SetDeathPrevention): a blow leaves an add at 1 life and it fakes death (JustPreventedDeath): it is out of the fight (immune, acting on nobody).
 *   10 s later it stands up at full life (Revive: the threat table emptied, the casts' timers start over) unless the other has fallen too: then both are dead and,
 *   14 s later, the Teslas overload (THADDIUS_ADD_SHOCK_OVERLOAD, Trigger Teslas 28359 and Shock Overload 28159) and Thaddius joins the fight.
 *   The raid splits its blows between the two (the party hits the add with the most life first: `focusRank`), as a raid assigns a group to each.
 * - Magnetic Pull (spell_magnetic_pull_thaddius: each add's pull is cast by the other on its own victim): each tank is taken across to the other add. The fight has
 *   no positions: both adds act on nobody for `CONFIG.raid.naxx.thaddius.pullHoldMs`, the time the tanks take to hold them again (decided).
 * - The Tesla coils (FeugenStalaggTeslaEffect): an add chained to its coil is immune to the players while it stays within 60 yards of it, and the coil shocks
 *   a random player (Shock 28099) when a tank pulls it out of range. The tanks keep the adds in range: no Shock, the coils only wake Thaddius.
 *
 * Phase 2, Thaddius (the boss list's casts start over when he joins: Chain Lightning, Berserk at 6 min), and Polarity Shift (28089, first at 15 s, every 30 s):
 * - Each player gets a Positive (28059) or Negative (28084) Charge, the first of the list at random, the second the other one, the rest at random
 *   (PolarityShift: spell scripts' scriptValue), and the platform of that charge is theirs. The raid stands in two groups, one on each platform, at the pull.
 * - A charge ticks every 5 s (OnPeriodicTrigger): a player gets +10 % damage done for each other player of the same charge within 13 yards (the buffs 29659 and
 *   29660, stacking), and each player of the same charge deals 2000 nature damage (28062, 28085: ThaddiusChargeDamage) to every player near it who lacks that charge.
 * - The fight has no positions: a player whose charge changed must cross to the other platform, and a share of them, by Maitrise
 *   (`CONFIG.raid.naxx.thaddius.wrongSide`, a roll of the fight's own stream, linear to nothing at mastery 100), stays `wrongMs` on the wrong one: beside the other
 *   charge it takes a blow from each of them every tick, and deals one to each. The ones that crossed are neighbours of their own charge only.
 * - Left out: Ball Lightning (28299, when nobody stands in melee range: the fight always has someone), the coils' Shock, the yells.
 *
 * A fight with no Stalagg and Feugen in it (a test's, the balance report's old setups) plays phase 2 alone, from the pull.
 */

const STALAGG = 'npc:15929';
const FEUGEN = 'npc:15930';
const POWER_SURGE = 28134;
const STATIC_FIELD = 28135;
const WAR_STOMP = 28125;
const POSITIVE_DAMAGE = 28062;
const NEGATIVE_DAMAGE = 28085;
const POSITIVE_BUFF = 29659;
const NEGATIVE_BUFF = 29660;

/** An add stands up this long after it fakes death if the other is not down (THADDIUS_ADD_REVIVE, 10 s). */
const REVIVE_MS = 10_000;
/** Thaddius joins this long after the second add falls (THADDIUS_ADD_SHOCK_OVERLOAD, 14 s). */
const SHOCK_MS = 14_000;
/** The adds' lists: first and repeat delays [min, max] in ms. */
const STOMP_MS: readonly [number, number] = [8_000, 10_000];
const SPECIAL_MS: readonly [number, number] = [10_000, 15_000];
const PULL_MS = 20_000;
/** Polarity Shift: first at 15 s of Thaddius's fight, then every 30 s. */
const SHIFT_FIRST_MS = 15_000;
const SHIFT_EVERY_MS = 30_000;
/** A charge ticks every 5 s (the aura's amplitude). */
const TICK_MS = 5_000;
/** The neighbours' radius is 13 yards and a damage buff gives 10 % each. */
const BUFF_PCT = 10;
/** How long the buff lays: more than a shift, the next tick or shift lays it again. */
const BUFF_MS = 35_000;
/** The retry when an add is busy casting. */
const RETRY_MS = 250;

/** Timer keys: an add's War Stomp and its special, the pull, a revive; the Teslas' overload; the shift and the tick. A key above 100 is a generation of an add's timers (key + 100 * generation). */
const STOMP = 1;
const SPECIAL = 2;
const PULL = 3;
const REVIVE = 4;
const SHOCK = 5;
const SHIFT = 6;
const TICK = 7;

type Charge = 1 | -1;

interface State {
  /** 1: the adds, 2: Thaddius. */
  phase: 1 | 2;
  stalagg?: Unit;
  feugen?: Unit;
  /** The adds that fake death, by unit id. */
  down: Record<string, boolean>;
  /** The generation of each add's timers, by unit id: a revive starts them over, the old ones fade. */
  gen: Record<string, number>;
  /** Both adds are dead for good: no blow is held back any more. */
  released: boolean;
  /** Each player's charge and the platform they stand on, by unit id; a wrong side holds until `wrongUntil`. */
  charge: Record<string, Charge>;
  side: Record<string, Charge>;
  wrongUntil: Record<string, number>;
  /** The charges' tick chain runs (it starts with the first shift). */
  ticking: boolean;
}

const stateOf = (fight: Fight): State => fight.encounter!.state as unknown as State;

function spellOf(fight: Fight, id: number): SpellDef {
  const s = fight.content.spells[id];
  if (!s) throw new Error(`Thaddius's script needs the spell ${id}, which the world lacks (tools/import-cmangos/bosses/naxxramas.json "scripted")`);
  return s;
}

const between = (fight: Fight, [lo, hi]: readonly [number, number]): number => lo + fight.procRng.int(hi - lo + 1);

const players = (fight: Fight): Unit[] => fight.party.filter((u) => u.alive && u.kind !== 'pet' && u.kind !== 'totem');

const isAdd = (fight: Fight, u: Unit): boolean => u === stateOf(fight).stalagg || u === stateOf(fight).feugen;

const otherOf = (s: State, u: Unit): Unit | undefined => (u === s.stalagg ? s.feugen : s.stalagg);

/** An add's timers begin (again): its War Stomp, its special (Stalagg's Power Surge, Feugen's Static Field) and, for Stalagg, the pull; keyed by the add's generation. */
function arm(fight: Fight, s: State, add: Unit): void {
  const g = 100 * (s.gen[add.id] ?? 0);
  fight.encounterAt(fight.now + between(fight, STOMP_MS), STOMP + g, add);
  fight.encounterAt(fight.now + between(fight, SPECIAL_MS), SPECIAL + g, add);
  if (add === s.stalagg) fight.encounterAt(fight.now + PULL_MS, PULL + g, add);
}

/** The shifts and the ticks of Thaddius's phase begin, from the moment he joins. */
function startShifts(fight: Fight, boss: Unit): void {
  fight.encounterAt(fight.now + SHIFT_FIRST_MS, SHIFT, boss);
}

/** The raid's two platforms at the pull: half of them on each, in the party's order. */
function placeRaid(fight: Fight, s: State): void {
  players(fight).forEach((u, i) => {
    s.side[u.id] = i % 2 ? -1 : 1;
  });
}

/** A person's chance, scaled by mastery: `base` at 0, nothing at 100 (50 for a unit with none). */
const share = (base: number, u: Unit): number => base * (1 - (u.mastery ?? 50) / 100);

/** Polarity Shift: every player gets a charge, and a flipped one crosses to the platform of the new charge, unless they fail it by Maitrise. */
function polarityShift(fight: Fight, s: State): void {
  const C = CONFIG.raid.naxx.thaddius;
  const list = players(fight);
  let first: Charge = 1;
  list.forEach((u, i) => {
    // PolarityShift: the first target's charge is random, the second's the other one, the third and later random.
    const charge: Charge = i === 0 ? (fight.procRng.chance(0.5) ? 1 : -1) : i === 1 ? ((-first) as Charge) : fight.procRng.chance(0.5) ? 1 : -1;
    if (i === 0) first = charge;
    s.charge[u.id] = charge;
    const side = s.side[u.id] ?? charge;
    if (side === charge) {
      delete s.wrongUntil[u.id];
      return;
    }
    // The player has to cross: a share of them, by Maitrise, stay on the wrong platform for a while.
    if (fight.procRng.next() < share(C.wrongSide, u)) s.wrongUntil[u.id] = fight.now + C.wrongMs;
    else {
      s.side[u.id] = charge;
      delete s.wrongUntil[u.id];
    }
  });
}

/** One tick of the charges: the ones that were late cross, each charge hurts the neighbours of the other, and the neighbours of the same give their damage buff. */
function tick(fight: Fight, boss: Unit, s: State, blows: boolean): void {
  const list = players(fight);
  for (const u of list) {
    const c = s.charge[u.id];
    if (c && s.side[u.id] !== c && (s.wrongUntil[u.id] ?? 0) <= fight.now) {
      s.side[u.id] = c;
      delete s.wrongUntil[u.id];
    }
  }
  const dmg = (c: Charge): number => spellOf(fight, c === 1 ? POSITIVE_DAMAGE : NEGATIVE_DAMAGE).effects.find((e) => e.kind === 'damage')!.min;
  const hurt = list.filter((u) => s.charge[u.id] !== undefined);
  // Each charged player deals its blow to every living neighbour (the same platform) of the other charge; a blow may kill, so the victims are checked as they fall.
  for (const from of blows ? hurt : []) {
    const c = s.charge[from.id];
    for (const to of hurt) {
      if (to === from || !to.alive || s.side[to.id] !== s.side[from.id] || s.charge[to.id] === c) continue;
      fight.scriptBlow(boss, to, dmg(c), 'nature', c === 1 ? POSITIVE_DAMAGE : NEGATIVE_DAMAGE);
    }
  }
  for (const u of hurt) {
    if (!u.alive) continue;
    const c = s.charge[u.id];
    const n = hurt.filter((o) => o !== u && o.alive && s.side[o.id] === s.side[u.id] && s.charge[o.id] === c).length;
    fight.removeAura(u, POSITIVE_BUFF);
    fight.removeAura(u, NEGATIVE_BUFF);
    if (n > 0) fight.layAura(boss, spellOf(fight, c === 1 ? POSITIVE_BUFF : NEGATIVE_BUFF), u, BUFF_PCT * n, BUFF_MS);
  }
}

/** An add fakes death: kept out of the fight; the second one to do so ends phase 1. */
function fake(fight: Fight, s: State, add: Unit, by: Unit): void {
  s.down[add.id] = true;
  fight.keepAway(add);
  const other = otherOf(s, add);
  if (other && s.down[other.id]) {
    // Both are down within the window: they stay dead, and the Teslas overload.
    s.released = true;
    for (const a of [s.stalagg, s.feugen]) if (a?.alive) fight.setLife(a, 0, by);
    const boss = fight.encounter!.bosses[0];
    fight.encounterAt(fight.now + SHOCK_MS, SHOCK, boss);
    return;
  }
  fight.encounterAt(fight.now + REVIVE_MS, REVIVE + 100 * (s.gen[add.id] ?? 0), add);
}

export const THADDIUS: Record<string, BossScript> = {
  thaddius: {
    /** The raid splits its blows between the two adds: the one with the most life first. */
    focusRank: (fight, u) => (fight.encounter && isAdd(fight, u) ? -1000 * (u.hp / Math.max(1, u.stats.hpMax)) : 0),

    watches: (fight, u) => !!fight.encounter && isAdd(fight, u) && !stateOf(fight).released,

    onPull(fight) {
      const boss = fight.encounter?.bosses[0];
      if (!boss) return;
      const s = stateOf(fight);
      s.down = {};
      s.gen = {};
      s.released = false;
      s.charge = {};
      s.side = {};
      s.wrongUntil = {};
      s.ticking = false;
      s.stalagg = fight.foes.find((u) => u.creature?.id === STALAGG);
      s.feugen = fight.foes.find((u) => u.creature?.id === FEUGEN);
      placeRaid(fight, s);
      if (!s.stalagg || !s.feugen) {
        // No adds in this fight: Thaddius is on his feet from the pull.
        s.phase = 2;
        startShifts(fight, boss);
        return;
      }
      s.phase = 1;
      // He is asleep until the Teslas overload: immune, acting on nobody, nobody aims at him.
      fight.keepAway(boss);
      for (const u of fight.party) if (u.holds === boss.id) u.holds = null;
      arm(fight, s, s.stalagg);
      arm(fight, s, s.feugen);
    },

    onDamaged(fight, to) {
      const s = stateOf(fight);
      if (s.phase !== 1 || s.released || !isAdd(fight, to)) return;
      // Death prevention: whatever the blow, an add is left at 1 life, and one that reaches it fakes death.
      if (to.hp < 1) fight.setLife(to, 1, null);
      if (!to.alive || s.down[to.id] || to.hp > 1) return;
      const by = fight.party.find((u) => u.alive) ?? to;
      fake(fight, s, to, by);
    },

    onTimer(fight, key, unit) {
      const s = stateOf(fight);
      if (!unit.alive) return;
      const boss = fight.encounter!.bosses[0];
      if (key === SHOCK) {
        // The Teslas overload: Thaddius wakes (his casts start over) and the charges begin.
        s.phase = 2;
        fight.bringIn(boss);
        startShifts(fight, boss);
        return;
      }
      if (key === SHIFT) {
        // The charges are laid (their buffs with them); the first blows are a tick later, then every 5 s, as the aura's periodic trigger.
        polarityShift(fight, s);
        tick(fight, boss, s, false);
        if (!s.ticking) {
          s.ticking = true;
          fight.encounterAt(fight.now + TICK_MS, TICK, boss);
        }
        fight.encounterAt(fight.now + SHIFT_EVERY_MS, SHIFT, boss);
        return;
      }
      if (key === TICK) {
        tick(fight, boss, s, true);
        fight.encounterAt(fight.now + TICK_MS, TICK, boss);
        return;
      }
      // An add's timer: a generation that has since been replaced is dead.
      const gen = Math.floor(key / 100);
      const base = key % 100;
      if ((s.gen[unit.id] ?? 0) !== gen) return;
      if (base === REVIVE) {
        if (!s.down[unit.id] || s.released) return;
        // It stands up at full life, its threat gone and its timers starting over (Revive: DoResetThreat, Reset).
        s.down[unit.id] = false;
        s.gen[unit.id] = gen + 1;
        fight.setLife(unit, unit.stats.hpMax, null);
        fight.bringIn(unit);
        fight.wipeThreat(unit);
        arm(fight, s, unit);
        return;
      }
      if (s.down[unit.id] || s.released) return;
      const again = base === STOMP ? STOMP_MS : base === SPECIAL ? SPECIAL_MS : null;
      if (base === PULL) {
        // Magnetic Pull: each tank is taken across, so both adds lose their victim for a moment.
        for (const a of [s.stalagg, s.feugen]) if (a?.alive && !s.down[a.id]) fight.hold(a, fight.now + CONFIG.raid.naxx.thaddius.pullHoldMs);
        fight.encounterAt(fight.now + PULL_MS, key, unit);
        return;
      }
      if (!again) return;
      if (unit.casting || unit.stunnedUntil > fight.now) return fight.encounterAt(fight.now + RETRY_MS, key, unit);
      const spell = base === STOMP ? WAR_STOMP : unit === s.stalagg ? POWER_SURGE : STATIC_FIELD;
      fight.castNow(unit, spellOf(fight, spell), unit);
      fight.encounterAt(fight.now + between(fight, again), key, unit);
    },
  },
};
