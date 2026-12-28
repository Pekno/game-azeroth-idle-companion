import type { ClassId, Hand } from '../../sim/types.ts';
import type { AuraKind } from './spells.ts';

/*
 * Classic's talent trees (the importer: the client's Talent / TalentTab tables, the dump's spell_template, spell_affect and
 * spell_proc_event). A talent is a node of a tree with up to 5 ranks; each rank is a passive spell of the dump, which is NOT in
 * `World.spells`: the importer reads what the rank spell does and writes it here as data (`fx`), one value per rank.
 */

/** One of a class's three trees (TalentTab): « Arms », « Fury », « Protection ». */
export interface TalentTab {
  /** The client's TalentTab id. */
  id: number;
  cls: ClassId;
  name: string;
  /** The tree's place among the class's three (0 left … 2 right): the window's tab order. */
  order: 0 | 1 | 2;
  /** A spell icon name, as `SpellDef.icon`. */
  icon: string;
  /** The client's BackgroundFile, lower-cased (`warriorarms`): the tree's background picture. */
  bg: string;
}

/**
 * What a spell modifier (Classic's SPELLMOD, the aura 107 FLAT_MODIFIER / 108 PCT_MODIFIER) changes on the spells its family mask
 * matches. The CMaNGOS SpellModOp number is given with each; `pct: true` on the effect makes the value a percentage.
 * - damage (0 DAMAGE): the spell's damage or healing, percent (+10 %).
 * - duration (1 DURATION): the aura's duration, flat ms.
 * - threat (2 THREAT): the spell's threat, percent.
 * - auraValue (3 ATTACK_POWER and 23 HASTE): the value of the spell's own stat aura (an attack power or haste buff's points), flat points or percent.
 * - allEffects (8 ALL_EFFECTS): every effect's value (damage, heal, aura points alike), percent.
 * - critChance (7 CRITICAL_CHANCE): the spell's crit chance, flat percentage points.
 * - castTime (10 CASTING_TIME): the cast time, flat ms (negative: faster); a percent value scales it.
 * - cooldown (11 COOLDOWN): the cooldown, flat ms (negative: shorter).
 * - cost (14 COST): the power cost, percent (-10 %) or flat points.
 * - critDamage (15 CRIT_DAMAGE_BONUS): the crit's extra damage, percent of the bonus (Ice Shards: +100 % of the +100 %).
 * - hit (16 RESIST_MISS_CHANCE): the chance the spell lands (it misses or is resisted that much less), flat percentage points (positive: hits more, as the dump has it).
 * - procChance (18 CHANCE_OF_SUCCESS): the chance of the spell's own proc (a % to apply an effect), flat percentage points.
 * - dot (22 DOT): the damage over time part only, percent.
 * - coef (24 SPELL_BONUS_DAMAGE): the spell power / attack power coefficient of the spell, percent.
 * - multipleValue (27 MULTIPLE_VALUE): the spell's EffectMultipleValue (the mana a point of damage costs a Mana Shield), percent.
 * - pushbackResist (9 NOT_LOSE_CASTING_TIME): the percent chance that a hit pushes the spell's cast or channel back by nothing (flat and percent add alike).
 */
export const SPELL_MOD_OPS = [
  'damage', 'duration', 'threat', 'auraValue', 'allEffects', 'critChance', 'castTime', 'cooldown', 'cost', 'critDamage', 'hit', 'procChance', 'dot', 'coef', 'multipleValue', 'pushbackResist',
] as const;
export type SpellModOp = (typeof SPELL_MOD_OPS)[number];

/** The moments a talent's proc listens to (the events of the fight). */
export const PROC_EVENTS = [
  'meleeHit', 'meleeCrit', 'rangedHit', 'rangedCrit', 'spellHit', 'spellCrit', 'healCrit', 'hitTaken', 'critTaken', 'dodge', 'parry', 'block', 'kill', 'periodic', 'cast',
  // The holder fully resisted a spell (Magic Absorption): `by` the holder, `to` the caster.
  'resist',
  // The holder's interrupt landed (Counterspell, Kick cut a cast): `by` the holder, `to` the interrupted caster.
  'interrupt',
] as const;
export type ProcEvent = (typeof PROC_EVENTS)[number];

/** The critical form of an event: a proc listening to it fires on the crits of the plain one (the fight's `fire`, the estimate's `procGain`). */
export const CRIT_FORM: Partial<Record<ProcEvent, ProcEvent>> = { meleeHit: 'meleeCrit', rangedHit: 'rangedCrit', spellHit: 'spellCrit', hitTaken: 'critTaken' };

/**
 * Why a talent, or one of its effects, has no mechanic in the game (« Sans effet dans ce jeu »): the UI holds the French
 * sentence of each code. `noSpell` is a talent that changes a spell the game does not have.
 */
export const NO_MECHANICS = ['pushback', 'radius', 'moveSpeed', 'range', 'dispelResist', 'mechanicResist', 'stealth', 'noSpell', 'other'] as const;
export type NoMechanic = (typeof NO_MECHANICS)[number];

/** Who and what an effect applies to, over its kind: the hunter's pet instead of the owner, a druid form, the weapons the owner must wield. */
export interface TalentFxScope {
  /** `pet`: the effect reaches the owner's pet (a shaman's totems share the owner's modifiers). */
  to?: 'pet';
  /** Only while in a shapeshift form: a bitmask of the forms, the encoding of `SpellDef.stances` (the engine tests it against the form's bit). */
  forms?: number;
  /** Only while wielding one of these kinds: `Item.kind` strings (`sword`, `axe`, `shield`…). */
  weapon?: string[];
}

/**
 * One effect of a talent. Every array holds one value per rank (`ranks.length` entries), index 0 the first rank.
 * - `stat`: a passive stat, an aura kind the sim already plays (`AURA_KINDS`) with its value per rank (`misc` the aura's miscvalue: a school mask, a stat).
 * - `mod`: a spell modifier (`op`) on every spell whose `family` is `fam` and whose `familyFlags` meet `mask`; `mask` is a decimal string of the 64-bit flags, like `SpellDef.familyFlags`.
 * - `proc`: on `on`, `chance` percent (or `ppm` procs per minute of weapon speed) to cast the spell of that rank; `fam`/`mask` restrict the triggering spells; `cdMs` an internal cooldown.
 * - `wear`: a weapon skill the talent grants (Two-Handed Axes and Maces): the owner may wield the `kinds` (`Item.kind`) in the grip `hand` (`Item.hand`). No value per rank: `compileTalents` ignores it, the gear rules read it.
 * - `script`: a hand-written effect keyed by `id` (the class's talent script), with `v` and `v2` per rank; `fam`/`mask` (as a `mod`'s) restrict it to the spells of that family whose flags meet the mask (Shatter: the server's `spell_affect` row).
 */
export type TalentFx = TalentFxScope &
  (
    | { k: 'stat'; aura: AuraKind; misc?: number; v: number[] }
    | { k: 'mod'; op: SpellModOp; pct?: true; fam: number; mask: string; v: number[] }
    | { k: 'proc'; on: ProcEvent; chance?: number[]; ppm?: number[]; spell: number[]; fam?: number; mask?: string; cdMs?: number }
    | { k: 'script'; id: string; v: number[]; v2?: number[]; spell?: number[]; fam?: number; mask?: string }
    | { k: 'wear'; kinds: string[]; hand: Hand }
  );

/** A talent (Talent): a node of a tree, 7 tiers of 4 columns. */
export interface TalentDef {
  /** The client's Talent id. */
  id: number;
  /** The tree it sits in (`TalentTab.id`). */
  tab: number;
  /** The row, 0..6: the talent needs `5 × tier` points spent in its tree. */
  tier: number;
  /** The column, 0..3. */
  col: number;
  name: string;
  /** Classic's English name when `name` is translated (content/names.ts `enOf`). */
  en?: string;
  /** A spell icon name, as `SpellDef.icon`. */
  icon: string;
  /** The spell id of each rank, 1 to 5 of them (the dump's rank spells; passives, not in `World.spells`). */
  ranks: number[];
  /**
   * The talent that must be at its maximum first (same tree; a lower tier, or the same tier in another column: Classic has three
   * horizontal prerequisites, Improved Nature's Grasp, Improved Vampiric Embrace and Improved Curse of Exhaustion); `rank` is the
   * 1-based rank it must hold, that is its `ranks.length`.
   */
  req?: { talent: number; rank: number };
  /** An active talent (Mortal Strike): the name of the class spell line (`ClassSpellLine.line`) its first rank grants. */
  line?: string;
  /** What the talent does, effect by effect. */
  fx: TalentFx[];
  /** The reasons the game has no mechanic for part or all of it; a talent has `fx`, `none` or both (an active talent, with a `line`, may have neither: the spell is its effect). */
  none?: NoMechanic[];
}
