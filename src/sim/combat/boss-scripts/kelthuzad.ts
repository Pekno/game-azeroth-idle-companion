import type { Fight, Unit } from '../types.ts';
import type { BossScript } from './index.ts';

/*
 * Kel'Thuzad's first phase (boss_kelthuzad.cpp, CMaNGOS ScriptDevAI; decided 2026-11-25, « Kel'Thuzad's first phase and Gothik the Harvester's waves are played »).
 * For the first 5 min 25 s (MAX_CHANNEL_TICKS, the boss list's `awayMs`) he stands in the middle of his chamber, immune and acting on nobody, channelling Summon
 * (29422); each second of the channel is a tick of the script (SpellHit), and the raid fights what comes out of the seven alcoves.
 * - The intro groups (ticks 4, 9 and 12): in each of the seven alcoves (the world triggers 15384, `KEL_THUZAD_WORLD_TRIGGERS_ADDS`) 9 Soldiers of the Frozen Wastes,
 *   3 Unstoppable Abominations and 1 Soul Weaver, passive (REACT_PASSIVE: they fight only what comes to them or what they are pulled by) and gone at tick 310
 *   (MAX_SUMMON_TICKS: those not in combat then despawn).
 * - The periodic summons: one aura a type of add, each tick of it (28415, 28416, 28417: one add at one alcove picked at random) brings in one, and the script
 *   swaps the aura for a faster one at fixed ticks (the timelines below: 120 Soldiers, 14 Abominations and 14 Soul Weavers in all, from tick 7, 15 and 1 and none
 *   after tick 292); these walk to the middle and attack (SetInCombatWithZone).
 * - Phase 2 is `awayMs` ending (StartPhase2): his list's casts have their initial delays counted from the pull already (the boss list's `initial` holds the 325 s).
 *
 * How the fight plays what has no positions:
 * - A periodic add joins the fight the moment it is summoned (it walks in from an alcove and attacks the raid in the middle).
 * - The intro groups are passive, so the raid goes to them when it has nothing else to fight: the first alcove's group at tick 12 (when the last of the intro
 *   summons is made), and the next one each time no add of the phase is left alive. Groups the raid never gets to by tick 310 despawn (they were never in combat).
 * - Left out: Kel'Thuzad's phase 3 (Guardians of Icecrown below 40 %: summons that Shackle Undead holds, with the Lich King's answer) and Chains of Kel'Thuzad
 *   (mind control), which the boss list leaves.
 */

/** The three adds of phase 1, with the spell each Summon Type brings in (28421-28423: the creature is the spell's), the periodic auras' timeline and the intro group's size. */
interface Kind {
  /** Summon Type A, B or C. */
  spell: number;
  /** From tick `at`, the aura that triggers one summon every `periodMs` (0: none from then on): the script's own tables (soldierFrozenWasteSpellsTimers, ...). */
  timeline: ReadonlyArray<readonly [at: number, periodMs: number]>;
  /** What each alcove holds at the start (SummonIntroCreatures: ticks 4, 9 and 12). */
  intro: number;
}

const KINDS: readonly Kind[] = [
  // Soldier of the Frozen Wastes: the aura 29410 every 5 s, then 29391 every 4 s, 28425 every 3 s, 29392 every 2 s, 29409 every 1 s.
  { spell: 28421, intro: 9, timeline: [[7, 5000], [73, 4000], [134, 3000], [189, 2000], [244, 1000], [292, 0]] },
  // Unstoppable Abomination: 28426 every 30 s, 29393 every 25 s, 29394 every 20 s, 29398 every 15 s, 29411 every 10 s.
  { spell: 28422, intro: 3, timeline: [[15, 30000], [76, 25000], [127, 20000], [228, 15000], [259, 10000], [291, 0]] },
  // Soul Weaver: 29399 every 40 s, 29401 every 20 s, 28427 every 30 s, 29412 every 15 s.
  { spell: 28423, intro: 1, timeline: [[1, 40000], [42, 20000], [63, 30000], [154, 15000], [290, 0]] },
];

/** The alcoves round the chamber (the world triggers 15384 of Kel'Thuzad's room: seven in the dump). */
const ALCOVES = 7;
/** The tick when the last intro summon is made, and when the intro groups that were never in combat despawn (MAX_SUMMON_TICKS = 5 min 10 s). */
const INTRO_DONE_TICK = 12;
const DESPAWN_TICK = 310;
const TICK_MS = 1000;

/** Timer keys: the channel's tick, and a periodic trigger (`TRIGGER` + the kind + 10 × the aura's number: a swapped aura's pending triggers are stale). */
const TICK = 1;
const TRIGGER = 100;

interface State {
  /** The channel's tick, from 1. */
  tick: number;
  /** Per kind, the aura now on him: its number (stale triggers carry an old one) and its period (0: none). */
  gen: number[];
  period: number[];
  /** Fight ms when that aura is replaced (the next entry of its timeline: its own ticks stop short of it, UpdateSummoning swaps it first). */
  until: number[];
  /** Alcoves whose intro group the raid has not pulled yet. */
  alcoves: number;
}

const stateOf = (fight: Fight): State => fight.encounter!.state as unknown as State;

/** The creatures the three Summon spells bring in. */
function creaturesOf(fight: Fight): string[] {
  return KINDS.map((k) => {
    const s = fight.content.spells[k.spell];
    const e = s?.effects.find((x) => x.kind === 'summon');
    if (!e || e.kind !== 'summon') throw new Error(`Kel'Thuzad's script needs the spell ${k.spell} to summon a creature (tools/import-cmangos/bosses/naxxramas.json "scripted")`);
    return e.creature;
  });
}

const levelOf = (fight: Fight, creature: string): number => fight.content.creatures[creature].level[0];

const alive = (fight: Fight, ids: readonly string[], except?: Unit): number => fight.foes.filter((u) => u.alive && u !== except && ids.includes(u.creature?.id ?? '')).length;

/** The raid goes to one more alcove: its intro group joins the fight. */
function pullAlcove(fight: Fight, boss: Unit): void {
  const s = stateOf(fight);
  if (s.alcoves <= 0) return;
  s.alcoves--;
  const ids = creaturesOf(fight);
  KINDS.forEach((k, i) => fight.summon(boss, ids[i], k.intro, levelOf(fight, ids[i])));
}

/** UpdateSummoning: each kind's aura is the last of its timeline whose tick has come; a new one replaces the old, its first summon a period later. */
function updateSummoning(fight: Fight, boss: Unit, tick: number): void {
  const s = stateOf(fight);
  KINDS.forEach((k, i) => {
    let period = 0;
    for (const [at, p] of k.timeline) if (at <= tick) period = p;
    if (tick < k.timeline[0][0] || period === s.period[i]) return;
    s.gen[i]++;
    s.period[i] = period;
    s.until[i] = (k.timeline.find(([at]) => at > tick)?.[0] ?? Infinity) * TICK_MS;
    if (period > 0) fight.encounterAt(fight.now + period, TRIGGER + i + 10 * s.gen[i], boss);
  });
}

export const KELTHUZAD: Record<string, BossScript> = {
  kelthuzad: {
    onPull(fight) {
      const boss = fight.encounter?.bosses[0];
      if (!boss) return;
      const s = stateOf(fight);
      s.tick = 0;
      s.gen = KINDS.map(() => 0);
      s.period = KINDS.map(() => 0);
      s.until = KINDS.map(() => Infinity);
      s.alcoves = ALCOVES;
      fight.encounterAt(fight.now + TICK_MS, TICK, boss);
    },

    onDeath(fight, u) {
      // The raid has no add of the phase left to fight: it goes to the next alcove (the passive groups), until they despawn.
      const boss = fight.encounter?.bosses[0];
      const s = stateOf(fight);
      if (!boss || !boss.alive || !boss.away || s.tick < INTRO_DONE_TICK || s.tick >= DESPAWN_TICK) return;
      const ids = creaturesOf(fight);
      if (!ids.includes(u.creature?.id ?? '')) return;
      if (alive(fight, ids, u) === 0) pullAlcove(fight, boss);
    },

    onTimer(fight, key, unit) {
      if (!unit.alive) return;
      const s = stateOf(fight);
      if (key === TICK) {
        s.tick++;
        updateSummoning(fight, unit, s.tick);
        if (s.tick === INTRO_DONE_TICK) pullAlcove(fight, unit);
        // At tick 310 the alcoves' groups the raid never reached despawn.
        if (s.tick === DESPAWN_TICK) s.alcoves = 0;
        if (s.tick < DESPAWN_TICK) fight.encounterAt(fight.now + TICK_MS, TICK, unit);
        return;
      }
      if (key < TRIGGER) return;
      // A periodic trigger: one add of the kind at an alcove, unless the aura was swapped since (then another aura's trigger is the live one).
      const kind = (key - TRIGGER) % 10;
      const gen = Math.floor((key - TRIGGER) / 10);
      if (gen !== s.gen[kind] || s.period[kind] === 0 || fight.now >= s.until[kind]) return;
      const id = creaturesOf(fight)[kind];
      fight.summon(unit, id, 1, levelOf(fight, id));
      fight.encounterAt(fight.now + s.period[kind], key, unit);
    },
  },
};
