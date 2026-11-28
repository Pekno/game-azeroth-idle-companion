import type { SpellDef } from '../../../content/types.ts';
import { fnv1a } from '../../rng.ts';
import type { Fight, Unit } from '../types.ts';
import type { BossScript } from './index.ts';

/*
 * Nefarian (boss_nefarian.cpp, boss_victor_nefarius.cpp and blackwing_lair.cpp, CMaNGOS ScriptDevAI; decided 2026-11-25, « Nefarian plays his phases »):
 * the encounter is three phases, played from the pull (the fight holds Nefarian, away, and Lord Victor Nefarius, the config's `summonedAdds` of Nefarian).
 *
 * Phase 1, Lord Victor Nefarius on his balcony (boss_victor_nefarius.cpp):
 * - He is immune to everything (Nefarian's Barrier 22663, laid on himself at the pull) and makes no white blow; his own casts are the script's, from the
 *   delays of his actions: Shadow Bolt (22677, 3 s then 2-4 s, a random player), Fear (22678, 8 s then 10-20 s, a random player that is not on his threat's
 *   top: his target), Shadow Bolt Volley (22665, 13 s then 19-28 s, the raid), Silence (22666, 23 s then 14-23 s, a random player). Shadow Command (a charm)
 *   and Shadowblink (the balcony's teleport) are not played.
 * - The drakonid spawners of two tunnels: a Spawn Drakonid every 5 s from each (SpellEffects.cpp 842: the spawner's colour, spells 22654-22658) and a Chromatic
 *   Drakonid (22680) 1 s in, then every 60 s, from each (the spawners' EventAI, creature_ai_scripts 14307-14312). The two colours are different and the
 *   same all week (the instance picks them once, TUNNEL_SELECTION: here a hash of the week's key, the same rule as Chromaggus's breaths).
 * - Phase 1 ends when 42 drakonids have fallen (MAX_DRAKONID_SUMMONS, blackwing_lair.cpp 413): the spawners are gone at once, 5 s later Nefarian is summoned
 *   and Nefarius shadowblinks out (he leaves 2.5 s after), Nefarian flies the 9 waypoints in (306 yd at 16 yd/s with Speed Burst, 19.2 s), and attacks 4 s
 *   after he lands (HandleAttackStart): the raid waits in the meantime. The drakonids still standing keep fighting.
 * Phase 2, Nefarian landed: the boss list's casts start over from his attack, and the class calls (below).
 * Phase 3, under 20 % of his life (NEFARIAN_PHASE_3, once): Raise Drakonids (23362) wakes each drakonid's bones as a Bone Construct (23361, creature 14605,
 *   level 60): one for each drakonid that fell in the fight.
 * - Left out: the drakonids come at the pull's level of the world (60, as the dump has them), not through the doors of two tunnels; nobody is between a
 *   spawner and the raid; Nefarius's death stands for his leaving (the fight records him as slain).
 *
 * The class calls (HandleAttackStart 35 s after he attacks, then urand(35000, 40000), ExecuteAction 263-289): a random player of the hostile list is picked
 * and Nefarian casts the call of that player's class on himself; its effect reaches every one of that class (the spells are 100 yd auras on the enemies).
 * - Played (the spells are imported from the boss list's `scripted`):
 *   - Warrior, Berserk (23397): `damageTakenPct` +30 % on every warrior for 30 s. The other half of the spell, the forced Berserker Stance, is not played
 *     (the fight has no way to hold a unit in a stance: a tank would take Defensive Stance back at once).
 *   - Paladin, Siphon Blessing (23418): every 5 s for 30 s the paladins are forced to cast Blessing of Protection on Nefarian (the periodic trigger 23415,
 *     physical immunity for 5 s): while a paladin stands, his physical damage is turned away. The spell triggers on the caster of the aura in the engine
 *     (`periodicTrigger`), which would be the paladin himself, so the script lays the blessing on Nefarian.
 * - Left out: the other calls, which the fight cannot play: Corrupted Healing (priests: an action bar override, 23401), Wild Magic (mages, a periodic
 *   dummy the dump has no trigger for, 23410), Paralyze (rogues: a root, which holds a melee unit nowhere in a fight with no positions, 23414), Corrupted
 *   Totems (shamans: it summons totems whose creatures the world lacks, 23425), Summon Infernals (warlocks, 23427), Corrupt Weapon (hunters: a durability
 *   effect, 23436) and Involuntary Transformation (druids: a forced cat form, 23398). Their roll is still made, so the cadence of the calls is Classic's.
 *
 * A fight with no Nefarius in it (a test's, the balance report's old setups) plays phase 2 and 3 alone, from the pull.
 */

const BERSERK = 23397;
const SIPHON_BLESSING = 23418;
/** Improved Blessing of Protection: what each paladin's Siphon Blessing tick casts on Nefarian (the periodic trigger of 23418). */
const BLESSING = 23415;

const WARRIOR = 'Guerrier';
const PALADIN = 'Paladin';

/** The first class call after the attack starts, and the delay between two (HandleAttackStart 35000, ExecuteAction urand(35000, 40000)). */
const FIRST_MS = 35_000;
const EVERY_MS: readonly [number, number] = [35_000, 40_000];
/** Siphon Blessing's length and its period (spell 23418: 30 s, a trigger every 5 s). */
const SIPHON_MS = 30_000;
const SIPHON_EVERY_MS = 5_000;

/** Nefarian's Barrier: Nefarius's immunity in phase 1 (SPELL_NEFARIUS_BARRIER, 22663: every school). */
const BARRIER = 22663;
/** Raise Undead Drakonid (23361): the Bone Construct a drakonid's bones are raised as, which phase 3 summons. */
const RAISE = 23361;
/** The five colours' Spawn Drakonid spells (22654-22658: black, red, green, bronze, blue) and Spawn Chromatic Drakonid (22680): each names the creature it brings. */
const COLOUR_SPELLS: readonly number[] = [22654, 22655, 22656, 22657, 22658];
const CHROMATIC_SPELL = 22680;

/** Lord Victor Nefarius, who fights from the balcony in phase 1 (the config's `summonedAdds` of Nefarian). */
const NEFARIUS = 'npc:10162';
/**
 * His casts, with the delays of his actions (boss_victor_nefarius.cpp: AddCombatAction first, ResetCombatAction again after a cast that went); `other`: not his
 * target (SelectAttackingTarget index 1); `area`: no target, the raid around him.
 */
interface NefariusCast {
  spell: number;
  first: number;
  again: readonly [number, number];
  other?: boolean;
  area?: boolean;
}
const NEFARIUS_CASTS: readonly NefariusCast[] = [
  { spell: 22677, first: 3_000, again: [2_000, 4_000] },
  { spell: 22678, first: 8_000, again: [10_000, 20_000], other: true },
  { spell: 22665, first: 13_000, again: [19_000, 28_000], area: true },
  { spell: 22666, first: 23_000, again: [14_000, 23_000] },
];
/** How soon he asks again when he could not cast (he is casting, or held). */
const RETRY_MS = 250;

/** Each tunnel's spawner: a drakonid every 5 s (the aura 22653's period) and a chromatic one 1 s in, then each 60 s. */
const SPAWN_EVERY_MS = 5_000;
const CHROMATIC_FIRST_MS = 1_000;
const CHROMATIC_EVERY_MS = 60_000;
/** The drakonids that must fall to end phase 1 (MAX_DRAKONID_SUMMONS). */
const DRAKONIDS_TO_FALL = 42;
/**
 * From the last of them falling: Nefarian is summoned 5 s later and Nefarius leaves 2.5 s after that, the flight takes 19.2 s (the 306 yd of the nine
 * waypoints at 16 yd/s: 8 yd/s run speed doubled by Speed Burst) and he attacks 4 s after he lands.
 */
const SUMMON_AFTER_MS = 5_000;
const LEAVES_AFTER_MS = 2_500;
const FLIGHT_MS = 19_155;
const LAND_TO_ATTACK_MS = 4_000;
/** Phase 3 begins under this share of his life (GetHealthPercent() < 20). */
const PHASE_3_BELOW = 0.2;

/** Timer keys: a class call, a Siphon Blessing tick (the call's `until` is in the script's state), Nefarius's casts (`CAST_AT` + their index), the spawners, the end of phase 1. */
const CALL = 1;
const SIPHON = 2;
const CAST_AT = 10;
const SPAWN = 20;
const CHROMATIC = 21;
const SUMMONED = 22;
const LEAVES = 23;
const ATTACK = 24;

/** The script's state in `fight.encounter.state`. */
interface State {
  /** 1: Nefarius and the drakonids, 2: Nefarian has landed (phase 3 is the `raised` flag). */
  phase: 1 | 2;
  /** Phase 1 is over: the spawners are gone and Nefarian is on his way. */
  ending?: boolean;
  nefarius?: Unit;
  /** The creatures of the two tunnels' colours, left and right. */
  tunnels?: [string, string];
  /** The drakonids fallen in the fight: what ends phase 1, and the bones phase 3 raises. */
  dead: number;
  raised?: boolean;
  siphonUntil?: number;
}

const stateOf = (fight: Fight): State => fight.encounter!.state as unknown as State;

function spellOf(fight: Fight, id: number): SpellDef {
  const s = fight.content.spells[id];
  if (!s) throw new Error(`Nefarian's script needs the spell ${id}, which the world lacks (tools/import-cmangos/bosses/blackwing-lair.json "scripted")`);
  return s;
}

/** The creature a spell of the script summons (its first summon effect). */
function summonedBy(fight: Fight, spell: number): string {
  const e = spellOf(fight, spell).effects.find((x) => x.kind === 'summon');
  if (!e || e.kind !== 'summon') throw new Error(`Nefarian's script needs the spell ${spell} to summon a creature`);
  return e.creature;
}

/** The creatures that count as the drakonids of phase 1: the five colours' and the chromatic one. */
const drakonidIds = (fight: Fight): string[] => [...COLOUR_SPELLS, CHROMATIC_SPELL].map((s) => summonedBy(fight, s));

const levelOf = (fight: Fight, creature: string): number => fight.content.creatures[creature].level[0];

const players = (fight: Fight): Unit[] => fight.party.filter((u) => u.alive && u.kind !== 'pet' && u.kind !== 'totem');

/** The two tunnels' colours, different and fixed by the raid's week (TUNNEL_SELECTION: picked once for the instance's life). */
function tunnelsOf(fight: Fight): [string, string] {
  const key = fight.pickKey ?? 'nefarian';
  const left = fnv1a(`nefarian|left|${key}`) % COLOUR_SPELLS.length;
  let right = fnv1a(`nefarian|right|${key}`) % (COLOUR_SPELLS.length - 1);
  if (right >= left) right++;
  return [summonedBy(fight, COLOUR_SPELLS[left]), summonedBy(fight, COLOUR_SPELLS[right])];
}

const between = (fight: Fight, [lo, hi]: readonly [number, number]): number => lo + fight.procRng.int(hi - lo + 1);

/** The class calls start 35 s after he attacks. */
const startCalls = (fight: Fight, boss: Unit): void => fight.encounterAt(fight.now + FIRST_MS, CALL, boss);

export const NEFARIAN: Record<string, BossScript> = {
  nefarian: {
    /** Nefarius is in the fight for the raid to see, and a target it cannot hurt: the party takes every other foe first. */
    focusRank: (_fight, u) => (u.creature?.id === NEFARIUS ? 100 : 0),

    onPull(fight) {
      const boss = fight.encounter?.bosses[0];
      if (!boss) return;
      const nefarius = fight.foes.find((u) => u.creature?.id === NEFARIUS);
      const s = stateOf(fight);
      s.dead = 0;
      if (!nefarius) {
        // No balcony in this fight: Nefarian is on the ground from the pull.
        s.phase = 2;
        startCalls(fight, boss);
        return;
      }
      s.phase = 1;
      s.nefarius = nefarius;
      s.tunnels = tunnelsOf(fight);
      // He is out of the fight until he lands (immune, acting on nobody), and a tank who was given Nefarius holds nothing of his: he swings at nobody.
      fight.keepAway(boss);
      for (const u of fight.party) if (u.holds === nefarius.id) u.holds = null;
      fight.layAuras(nefarius, spellOf(fight, BARRIER), nefarius);
      fight.meleeOff(nefarius);
      NEFARIUS_CASTS.forEach((c, k) => fight.encounterAt(fight.now + c.first, CAST_AT + k, nefarius));
      fight.encounterAt(fight.now + SPAWN_EVERY_MS, SPAWN, nefarius);
      fight.encounterAt(fight.now + CHROMATIC_FIRST_MS, CHROMATIC, nefarius);
    },

    onDeath(fight, u) {
      if (!drakonidIds(fight).includes(u.creature?.id ?? '')) return;
      const s = stateOf(fight);
      s.dead++;
      const boss = fight.encounter?.bosses[0];
      if (boss && s.phase === 1 && !s.ending && s.dead >= DRAKONIDS_TO_FALL) {
        // The last drakonid of phase 1: the spawners are gone, and Nefarian comes in (the landing is the timers').
        s.ending = true;
        fight.encounterAt(fight.now + SUMMON_AFTER_MS, SUMMONED, boss);
      }
    },

    onDamaged(fight, to) {
      // Phase 3: below 20 % of his life, once, Raise Drakonids wakes the bones of each drakonid that fell as a Bone Construct.
      const s = stateOf(fight);
      if (s.raised || s.phase !== 2 || to.hp <= 0 || to.hp >= to.stats.hpMax * PHASE_3_BELOW) return;
      s.raised = true;
      const construct = summonedBy(fight, RAISE);
      if (s.dead > 0) fight.summon(to, construct, s.dead, levelOf(fight, construct));
    },

    onTimer(fight, key, unit) {
      if (!unit.alive) return;
      const s = stateOf(fight);
      if (key >= CAST_AT && key < CAST_AT + NEFARIUS_CASTS.length) {
        // One of Nefarius's casts: a random player (Fear's is not his target), unless he is busy; the next after one that went.
        const c = NEFARIUS_CASTS[key - CAST_AT];
        const pool = players(fight).filter((p) => !c.other || p.id !== unit.target);
        if (!c.area && !pool.length) return fight.encounterAt(fight.now + RETRY_MS, key, unit);
        if (unit.casting || unit.stunnedUntil > fight.now) return fight.encounterAt(fight.now + RETRY_MS, key, unit);
        fight.castNow(unit, spellOf(fight, c.spell), c.area ? unit : pool[fight.procRng.int(pool.length)]);
        return fight.encounterAt(fight.now + between(fight, c.again), key, unit);
      }
      if (key === SPAWN || key === CHROMATIC) {
        // A tunnel's spawner: a drakonid of its colour from each every 5 s, a chromatic one from each 1 s in and then each minute.
        if (s.ending || !s.tunnels) return;
        const chromatic = summonedBy(fight, CHROMATIC_SPELL);
        for (const id of key === SPAWN ? s.tunnels : [chromatic, chromatic]) fight.summon(unit, id, 1, levelOf(fight, id));
        return fight.encounterAt(fight.now + (key === SPAWN ? SPAWN_EVERY_MS : CHROMATIC_EVERY_MS), key, unit);
      }
      if (key === SUMMONED) {
        // Nefarian is summoned: Nefarius leaves a moment later, and the dragon lands after his flight and attacks 4 s after that.
        if (s.nefarius) fight.encounterAt(fight.now + LEAVES_AFTER_MS, LEAVES, s.nefarius);
        return fight.encounterAt(fight.now + FLIGHT_MS + LAND_TO_ATTACK_MS, ATTACK, unit);
      }
      if (key === LEAVES) return fight.setLife(unit, 0, null);
      if (key === ATTACK) {
        s.phase = 2;
        fight.bringIn(unit);
        return startCalls(fight, unit);
      }
      if (key === SIPHON) {
        // Each paladin that stands casts the blessing on Nefarian, every 5 s while the call lasts (the aura on him refreshes).
        const until = s.siphonUntil;
        if (typeof until !== 'number' || fight.now >= until) return;
        if (players(fight).some((u) => u.cls === PALADIN)) fight.layAuras(unit, spellOf(fight, BLESSING), unit);
        return fight.encounterAt(fight.now + SIPHON_EVERY_MS, SIPHON, unit);
      }
      if (key !== CALL) return;
      const alive = players(fight);
      // The pick is a roll of the script's own stream, whom or not the class has a call we play.
      const picked = alive.length ? alive[fight.procRng.int(alive.length)] : undefined;
      const spell = picked?.cls === WARRIOR ? BERSERK : picked?.cls === PALADIN ? SIPHON_BLESSING : 0;
      if (spell === BERSERK) {
        for (const u of alive) if (u.cls === WARRIOR) fight.layAuras(unit, spellOf(fight, BERSERK), u);
      } else if (spell === SIPHON_BLESSING) {
        s.siphonUntil = fight.now + SIPHON_MS;
        fight.encounterAt(fight.now + SIPHON_EVERY_MS, SIPHON, unit);
      }
      fight.encounterAt(fight.now + between(fight, EVERY_MS), CALL, unit);
    },
  },
};
