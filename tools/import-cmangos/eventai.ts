import type { CreatureCast, SpellDef } from '../../src/content/types.ts';
import type { Cols } from './cols.ts';

/*
 * EventAI (creature_ai_scripts) read for what a creature casts and when (every world creature whose AI is EventAI, 2026-11-07; the
 * bar of creature_template_spells is gone). The events that are a timer, a range of the creature's life or mana, the victim's life, the
 * victim casting, a hurt or buff-less friend, a missing aura on itself, the aggro or the spawn become casts; the rest is left out and
 * counted by event type and reason for the report. Pure: the creature set and the spell lookup are passed in. CMaNGOS's own definitions are in AI/EventAI/CreatureEventAI.h (event and target enums, the
 * flags) and the cast action (ACTION_T_CAST = 11: SpellId, Target, CastFlags).
 */

/** EFLAG_REPEATABLE: the event fires again after its repeat timer; without it, once. */
const EFLAG_REPEATABLE = 0x01;
/** EFLAG_RANDOM_ACTION: the event runs one of its actions, not each. */
const EFLAG_RANDOM_ACTION = 0x20;
/** CAST_AURA_NOT_PRESENT: only when the target lacks the spell's aura. */
const CAST_AURA_NOT_PRESENT = 0x20;
/** CAST_FORCE_TARGET_SELF: the target casts it on itself. */
const CAST_FORCE_TARGET_SELF = 0x10;
/** CAST_TRIGGERED and CAST_FORCE_CAST: the spell is cast with no cost and no cast time (the cast's `free`). */
const CAST_FREE = 0x02 | 0x04;
/** CAST_MAIN_SPELL: the cast is the creature's main spell, the one it stands back to cast in ranged mode. */
const CAST_MAIN_SPELL = 0x100;
/** EFLAG_RANGED_MODE_ONLY and EFLAG_MELEE_MODE_ONLY: the event runs only in that mode of the creature's stance. */
const EFLAG_RANGED_MODE_ONLY = 0x100;
const EFLAG_MELEE_MODE_ONLY = 0x200;
/** An event 9 (target in range) whose MaxDist is at most this many yards is a cast at the victim in melee reach (`near`). */
export const NEAR_YD = 10;
/** CAST_SWITCH_CASTER_TARGET (the target casts it on the caster) and CAST_TARGET_CASTING (it picks only casting targets): not played, the row is left out. */
const CAST_TARGET_CASTING = 0x800;
const CAST_UNMODELED = 0x80 | CAST_TARGET_CASTING;
/** The actions that set the stance and the flight. */
const ACTION_FLEE_FOR_ASSIST = 25;
const ACTION_SET_RANGED_MODE = 57;

/**
 * The cast action's target (TARGET_T_*) as the fight's targets. 6 is the unit that caused the event: for the aggro event it is
 * the one who pulled (the victim); in the other events it is not defined, and 7 10 11 12 13 14 are owners, senders and tapped
 * players the fight does not have: those are left out. 15 is « none »: the spell finds its own targets (an area on the creature).
 */
const AI_TARGET: Readonly<Record<number, CreatureCast['target'] | 'invoker'>> = {
  0: 'self', 1: 'victim', 2: 'other', 3: 'other', 4: 'random', 5: 'other', 6: 'invoker', 8: 'random', 9: 'other', 15: 'self', 16: 'random',
  17: 'melee', // the nearest target for an area: the one in melee
  18: 'ranged', // the farthest, excluding melee range
};

/** What was left out of a creature's scripts, and why (the event type of the row; -1 for a cast flag). */
export interface AiLeft {
  reason: string;
  type?: number;
}

export interface AiCasts {
  casts: CreatureCast[];
  /** The spells of the casts with the main-spell cast flag, in row order. */
  main: number[];
  /** The main spells (cast flag 0x100) that were left out because the spell is missing or models nothing: the importer fails on them. */
  mainLost: number[];
  left: AiLeft[];
  /** Some row has an inverse phase mask: the casts are played in any phase. */
  phaseMask: boolean;
  /** The event type of each kept cast (for the report). */
  kept: number[];
}

/**
 * The casts of each creature's EventAI rows. `spell` resolves a spell id: undefined when the dump lacks it, null when it
 * models nothing the fight plays, else its parse.
 */
export function eventAiCasts(
  ai: Cols,
  entries: ReadonlySet<number>,
  spell: (id: number) => SpellDef | null | undefined,
  /**
   * The phase a creature starts its fight in (`eventAiStartPhases`; null when it is not known, a random phase): a row whose inverse phase mask has
   * that phase's bit is left out, it waits for a phase change the fight does not play. Absent (the bosses): the masks are ignored, the casts play in any phase.
   */
  startPhase?: (entry: number) => number | null | undefined,
): Map<number, AiCasts> {
  const out = new Map<number, AiCasts>();
  const rows = ai.rows.filter((r) => entries.has(ai.num(r, 'creature_id'))).sort((a, b) => ai.num(a, 'id') - ai.num(b, 'id'));
  for (const r of rows) {
    const entry = ai.num(r, 'creature_id');
    const res = out.get(entry) ?? out.set(entry, { casts: [], main: [], mainLost: [], left: [], phaseMask: false, kept: [] }).get(entry)!;
    if (ai.num(r, 'event_inverse_phase_mask') !== 0) res.phaseMask = true;
    const actions = [1, 2, 3].filter((k) => ai.num(r, `action${k}_type`) === 11);
    if (!actions.length) continue;
    const type = ai.num(r, 'event_type');
    const p = (k: number) => ai.num(r, `event_param${k}`);
    const flags = ai.num(r, 'event_flags');
    const chance = ai.num(r, 'event_chance') || 100;
    const left = (reason: string, at: number = type) => res.left.push({ reason, type: at });
    const repeatable = (flags & EFLAG_REPEATABLE) !== 0;
    // The timing, by event.
    let initial: [number, number] = [0, 0];
    let repeat: [number, number] = [0, 0];
    let hp: [number, number] | undefined;
    let selfAuraOnly = false;
    let mana: [number, number] | undefined;
    let targetHp: [number, number] | undefined;
    let whenCasting = false;
    let allyHurt: CreatureCast['allyHurt'];
    let friend = false;
    // The aura an event 16 or 27 looks for must be the cast's own (the fight checks the cast spell's aura); a check on another aura is left out below.
    let auraCheck: number | undefined;
    let auraMissing = false;
    switch (type) {
      case 0: // timer in combat: InitialMin, InitialMax, RepeatMin, RepeatMax
        initial = [p(1), p(2)];
        repeat = [p(3), p(4)];
        break;
      case 9: // target in range: MinDist, MaxDist, RepeatMin, RepeatMax; the game has no yards: a minimum distance is a cast at range (the shooter's Shoot 5-30), a short MaxDist one in reach
        repeat = [p(3), p(4)];
        break;
      case 2: // own life in a range: HPMax%, HPMin%, RepeatMin, RepeatMax
        hp = [p(2), p(1)];
        repeat = [p(3), p(4)];
        break;
      case 3: // own mana in a range: ManaMax%, ManaMin%, RepeatMin, RepeatMax
        mana = [p(2), p(1)];
        repeat = [p(3), p(4)];
        break;
      case 12: // the victim's life in a range: HPMax%, HPMin%, RepeatMin, RepeatMax
        targetHp = [p(2), p(1)];
        repeat = [p(3), p(4)];
        break;
      case 13: // the victim casting: RepeatMin, RepeatMax
        whenCasting = true;
        repeat = [p(1), p(2)];
        break;
      case 14: // a friend missing life: HPDeficit, Radius, RepeatMin, RepeatMax, IsPercent
        allyHurt = { missing: p(1), ...(p(5) !== 0 ? { percent: true as const } : {}) };
        repeat = [p(3), p(4)];
        friend = true;
        break;
      case 16: // a friend without a buff: SpellId, Radius, RepeatMin, RepeatMax, Flags (bits 0-1: 0 only in combat, 1 both, 2 only out of it)
        if ((p(5) & 3) === 2) {
          left("a friend's buff checked out of combat only");
          continue;
        }
        repeat = [p(3), p(4)];
        friend = true;
        auraCheck = p(1);
        auraMissing = true;
        break;
      case 27: // an aura missing on itself: SpellId, Amount, RepeatMin, RepeatMax
        repeat = [p(3), p(4)];
        auraCheck = p(1);
        auraMissing = true;
        break;
      case 33: // facing the victim: Position (0 behind it, 1 in front), -, RepeatMin, RepeatMax; the party always faces its foe: « in front » holds, « behind » never does
        if (p(1) !== 1) {
          left('behind the victim (the party faces its foe)');
          continue;
        }
        repeat = [p(3), p(4)];
        break;
      case 15:
        left('a friend to dispel (creatures carry no dispellable crowd control in the fight)');
        continue;
      case 4: // on aggro
        break;
      case 11: // on spawn
      case 1: // out-of-combat timer: kept when it is a buff on itself (once, at the pull)
        selfAuraOnly = true;
        break;
      default:
        left(`event ${type}`);
        continue;
    }
    const start = startPhase?.(entry);
    if (start != null && ((ai.num(r, 'event_inverse_phase_mask') >> start) & 1) !== 0) {
      left('masked in the first phase (waits for a phase change)');
      continue;
    }
    const once = type === 4 || selfAuraOnly || !repeatable;
    if (once) repeat = [0, 0];
    // A chance on a repeating event is rolled each time it fires (the core's ProcessEvent), a failed roll resetting its timer: `fire`;
    // on a one-shot event the one roll is the `availability`.
    const perFire = chance < 100 && !once;
    // The stance the event runs in: its flag, else a minimum distance (a cast at a victim at range, never in melee), and `near` for a short MaxDist.
    const mode: CreatureCast['mode'] = (flags & EFLAG_RANGED_MODE_ONLY) !== 0 ? 'ranged' : (flags & EFLAG_MELEE_MODE_ONLY) !== 0 ? 'melee' : type === 9 && p(1) > 0 ? 'ranged' : undefined;
    const near = type === 9 && p(2) > 0 && p(2) <= NEAR_YD && mode !== 'ranged';
    const group = (flags & EFLAG_RANDOM_ACTION) !== 0 && actions.length > 1 ? `event${ai.num(r, 'id')}` : undefined;
    for (const k of actions) {
      const id = ai.num(r, `action${k}_param1`);
      const castFlags = ai.num(r, `action${k}_param3`);
      if ((castFlags & CAST_UNMODELED) !== 0) {
        left(`cast flag ${(castFlags & CAST_TARGET_CASTING) !== 0 ? '0x800 (only a casting target)' : '0x80 (the target casts it on the caster)'}`, -1);
        continue;
      }
      const param2 = ai.num(r, `action${k}_param2`);
      // Target 12 is « the unit the event found » (the friend of events 14 to 16), 6 « the unit that caused the event » (the aggro's puller, or that friend).
      const t = (castFlags & CAST_FORCE_TARGET_SELF) !== 0 ? 'self' : friend && (param2 === 12 || param2 === 6) ? 'ally' : AI_TARGET[param2];
      if (t === undefined) {
        left(`cast target ${param2}`);
        continue;
      }
      if (t === 'invoker' && type !== 4) {
        left('cast target 6 outside the aggro event');
        continue;
      }
      const def = spell(id);
      if (def === undefined) {
        left('a spell the dump lacks');
        if ((castFlags & CAST_MAIN_SPELL) !== 0) res.mainLost.push(id);
        continue;
      }
      if (def === null) {
        left('a spell that models nothing the fight plays');
        if ((castFlags & CAST_MAIN_SPELL) !== 0) res.mainLost.push(id);
        continue;
      }
      const target = t === 'invoker' ? 'victim' : t;
      if (auraCheck !== undefined && auraCheck !== id) {
        left(`event ${type} checks the aura of another spell`);
        continue;
      }
      if (auraMissing && target !== (type === 16 ? 'ally' : 'self')) {
        left(`event ${type} casting on something else than the one it checks`);
        continue;
      }
      if (selfAuraOnly && !(target === 'self' && def.effects.every((e) => e.kind === 'aura' && e.target !== 'enemy' && e.target !== 'enemies'))) {
        left(`event ${type} that is not a buff on itself`);
        continue;
      }
      res.casts.push({
        spell: id,
        initial,
        repeat,
        weight: 0,
        ...(chance < 100 && !perFire ? { availability: chance } : {}),
        ...(perFire ? { fire: chance } : {}),
        target,
        ...(hp ? { hp } : {}),
        ...(mana ? { mana } : {}),
        ...(targetHp ? { targetHp } : {}),
        ...(whenCasting ? { whenCasting: true as const } : {}),
        ...(allyHurt ? { allyHurt } : {}),
        ...(once ? { once: true as const } : {}),
        ...((castFlags & CAST_AURA_NOT_PRESENT) !== 0 || auraMissing ? { ifMissing: true as const } : {}),
        ...(group ? { pick: group } : {}),
        ...(mode ? { mode } : {}),
        ...(near ? { near: true as const } : {}),
        ...((castFlags & CAST_FREE) !== 0 ? { free: true as const } : {}),
      });
      res.kept.push(type);
      if ((castFlags & CAST_MAIN_SPELL) !== 0 && !res.main.includes(id)) res.main.push(id);
    }
  }
  return out;
}

/**
 * The phase each creature starts a fight in (CreatureEventAI's m_Phase, 0 at spawn): the SET_PHASE (22) of its aggro (4) or spawn (11) rows;
 * null when those rows pick a random phase (30, 31) or move it by a step (23), which the fight does not play.
 */
export function eventAiStartPhases(ai: Cols, entries: ReadonlySet<number>): Map<number, number | null> {
  const out = new Map<number, number | null>();
  const rows = ai.rows.filter((r) => entries.has(ai.num(r, 'creature_id')) && [4, 11].includes(ai.num(r, 'event_type'))).sort((a, b) => ai.num(a, 'id') - ai.num(b, 'id'));
  for (const r of rows) {
    const entry = ai.num(r, 'creature_id');
    for (const k of [1, 2, 3]) {
      const a = ai.num(r, `action${k}_type`);
      if (a === 22 && out.get(entry) !== null) out.set(entry, ai.num(r, `action${k}_param1`));
      else if (a === 23 || a === 30 || a === 31) out.set(entry, null);
    }
  }
  return out;
}

/** What a creature's EventAI says about how it fights, apart from its casts. */
export interface AiModes {
  /** Action 57 (ACTION_T_SET_RANGED_MODE): the type (1 caster, 2 proximity, 3 never melee, 4 distancer), the distance it keeps and, from a (0, 0) on the life event, the life percent under which it is back in melee for good. */
  ranged?: { type: number; chase: number; meleeBelow?: number };
  /** Action 25 (FLEE_FOR_ASSIST) on the life event: the life percent it flees at. */
  flee?: number;
  /** What was not read, and why. */
  left: string[];
}

/**
 * The stance and flight of each creature's EventAI rows. Action 57 with a type on the aggro, the spawn or a timer sets the
 * ranged mode (the first such row, by id); a (0, 0) on event 2 (own life) is the life below which it goes back to melee; action
 * 25 on event 2 is the life it flees at. The same actions on any other event are reported.
 */
export function eventAiModes(ai: Cols, entries: ReadonlySet<number>): Map<number, AiModes> {
  const out = new Map<number, AiModes>();
  const rows = ai.rows.filter((r) => entries.has(ai.num(r, 'creature_id'))).sort((a, b) => ai.num(a, 'id') - ai.num(b, 'id'));
  for (const r of rows) {
    const entry = ai.num(r, 'creature_id');
    const type = ai.num(r, 'event_type');
    for (const k of [1, 2, 3]) {
      const action = ai.num(r, `action${k}_type`);
      if (action !== ACTION_SET_RANGED_MODE && action !== ACTION_FLEE_FOR_ASSIST) continue;
      const res = out.get(entry) ?? out.set(entry, { left: [] }).get(entry)!;
      const hpMax = ai.num(r, 'event_param1');
      if (action === ACTION_FLEE_FOR_ASSIST) {
        if (type !== 2) res.left.push(`flee on event ${type}`);
        else if (res.flee === undefined) res.flee = hpMax;
        continue;
      }
      const mode = ai.num(r, `action${k}_param1`);
      const chase = ai.num(r, `action${k}_param2`);
      if (mode === 0 && chase === 0) {
        if (type === 2) res.ranged = { ...(res.ranged ?? { type: 0, chase: 0 }), meleeBelow: hpMax };
        else res.left.push(`back to melee on event ${type}`);
        continue;
      }
      if (type === 2) {
        res.left.push('ranged mode on the life event');
        continue;
      }
      // The first mode row wins; a later one (a timer that toggles the stance) is reported.
      if (res.ranged && res.ranged.type > 0) res.left.push('a second ranged mode');
      else res.ranged = { type: mode, chase, ...(res.ranged?.meleeBelow !== undefined ? { meleeBelow: res.ranged.meleeBelow } : {}) };
    }
  }
  // A (0, 0) row with no mode row before it leaves a bare shell (type 0): it is no ranged creature.
  for (const m of out.values()) if (m.ranged && m.ranged.type === 0) {
    m.left.push('back to melee with no ranged mode');
    delete m.ranged;
  }
  return out;
}

/** The entries with an EventAI cast carrying the main-spell flag (0x100): cheap, so the importer knows which creatures to read before it parses their spells. */
export function eventAiMainEntries(ai: Cols, entries: ReadonlySet<number>): Set<number> {
  const out = new Set<number>();
  for (const r of ai.rows) {
    const entry = ai.num(r, 'creature_id');
    if (!entries.has(entry)) continue;
    if ([1, 2, 3].some((k) => ai.num(r, `action${k}_type`) === 11 && (ai.num(r, `action${k}_param3`) & CAST_MAIN_SPELL) !== 0)) out.add(entry);
  }
  return out;
}

/** ACTION_T_SET_UNIT_FIELD: Field, Value, Target (CreatureEventAI.h). UNIT_FIELD_POWER1 is field 23 (Entities/UpdateFields.h: 0x11 + OBJECT_END, itself 6), the mana of a mana user. */
const ACTION_SET_UNIT_FIELD = 17;
const UNIT_FIELD_POWER1 = 23;
const TARGET_T_SELF = 0;
/** The events that run out of combat: the out-of-combat timer (1) and the spawn (11). */
const OUT_OF_COMBAT_EVENTS: readonly number[] = [1, 11];

/**
 * The mana a creature starts a fight with, when its EventAI sets it out of combat (ACTION_T_SET_UNIT_FIELD on UNIT_FIELD_POWER1 of itself, on the
 * out-of-combat timer or the spawn): the Obsidian Eradicator and the Obsidian Nullifier start empty (« Set Mana to 0 OOC »), then fill by draining.
 * The first such row of a creature wins.
 */
export function eventAiStartMana(ai: Cols, entries: ReadonlySet<number>): Map<number, number> {
  const out = new Map<number, number>();
  const rows = ai.rows.filter((r) => entries.has(ai.num(r, 'creature_id'))).sort((a, b) => ai.num(a, 'id') - ai.num(b, 'id'));
  for (const r of rows) {
    if (!OUT_OF_COMBAT_EVENTS.includes(ai.num(r, 'event_type')) || (ai.num(r, 'event_inverse_phase_mask') !== 0)) continue;
    for (const k of [1, 2, 3]) {
      if (ai.num(r, `action${k}_type`) !== ACTION_SET_UNIT_FIELD) continue;
      if (ai.num(r, `action${k}_param1`) !== UNIT_FIELD_POWER1 || ai.num(r, `action${k}_param3`) !== TARGET_T_SELF) continue;
      const entry = ai.num(r, 'creature_id');
      if (!out.has(entry)) out.set(entry, Math.max(0, ai.num(r, `action${k}_param2`)));
    }
  }
  return out;
}
