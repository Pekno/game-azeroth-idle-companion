import type { ClassLevel, CreatureCast, CreatureDef, LevelStats, MobRank, PetLevel, School, SpellDef, World } from '../../src/content/types.ts';
import type { Table as ClientTable } from '../lib/item-icons.ts';
import type { Cols } from './cols.ts';
import type { ImportConfig } from './config.ts';
import { classSpells, creatureSpells, expandSpells, petSpells, SpellParser, type ClassReport, type PetReport, type DropTally, type SpellClient } from './spells.ts';
import { applySummonCounts, loadBossLists, type BossFile } from './boss-lists.ts';
import { eventAiCasts, eventAiMainEntries, eventAiModes, eventAiStartMana, eventAiStartPhases, type AiModes } from './eventai.ts';
import type { Value } from './sql.ts';
import { buildHunterPets, markTameable, type HunterPetsReport } from './hunter-pets.ts';
import { buildRacials, formatRacialReport, type RacialConfig, type RacialHandEntry } from './racials.ts';
import { classifyTalents, formatTalentReport, planTalents, type HandTable, type TalentReport, type TalentSources } from './talents.ts';

/*
 * The combat numbers besides the spells: every creature the world references (creature_template: its swing, armor,
 * resistances, life and mana, the spells it casts), the classes' base life and mana per level, the races' stats, the pets'
 * stats. All raw: the sim applies the formulas. A table the dump lacks, or a class, race or pet it has no row for, is an error.
 */

const SCHOOLS: readonly School[] = ['physical', 'holy', 'fire', 'nature', 'frost', 'shadow', 'arcane'];
/** CMaNGOS's TOTAL_AURAS (SpellAuraDefines.h): the aura ids of the enum are below it. */
const TOTAL_AURAS = 192;

/** creature_template's UnitClass → the creature's class. */
const UNIT_CLASS: Record<number, CreatureDef['cls']> = { 1: 'warrior', 2: 'paladin', 4: 'rogue', 8: 'mage' };
/** creature_template's Rank: 0 normal, 1 elite, 2 rare elite, 3 world boss (an elite here), 4 rare. */
const RANK: Record<number, MobRank> = { 0: 'normal', 1: 'elite', 2: 'rareElite', 3: 'elite', 4: 'rare' };
const RESIST: Array<[Exclude<School, 'physical'>, string]> = [['holy', 'ResistanceHoly'], ['fire', 'ResistanceFire'], ['nature', 'ResistanceNature'], ['frost', 'ResistanceFrost'], ['shadow', 'ResistanceShadow'], ['arcane', 'ResistanceArcane']];

/** Creatures and casts by where they came from. */
export interface CastCount {
  /** The written boss lists. */
  file: number;
  /** The dump's lists of the bosses. */
  list: number;
  /** The dump's lists of the other creatures. */
  listOther: number;
  /** EventAI: the bosses with neither a file nor a list, and (2026-11-07) every other creature whose AI is EventAI. */
  ai: number;
}

/** What the report says about the creatures' casts (the bosses' sources and what each source left out). */
export interface CastReport {
  creatures: CastCount;
  casts: CastCount;
  /** What was left out, by reason, and how many times. */
  left: Array<[string, number]>;
  /** The bosses whose EventAI rows have a phase mask (their casts are played in any phase). */
  phaseMasks: Array<{ entry: number; name: string }>;
  /** The bosses declared silent, with their reason. */
  silent: Array<{ entry: number; name: string; reason: string }>;
  /** The bosses no source gives a cast (an error unless the build is lenient). */
  noSource: Array<{ entry: number; name: string }>;
  /** The written lists' failures of a lenient build (the failing cast is dropped). */
  failures: string[];
  /** The creatures that are not bosses, by where their casts came from (EventAI rows, the dump's list, both, neither). */
  others: { ai: number; list: number; both: number; none: number; aiCasts: number };
  /** The EventAI rows' casts kept, by event type (every creature that reads EventAI), and the rows left out, by event type and reason. */
  events: { kept: Array<[number, number]>; left: Array<[string, number]> };
  /** The bars (creature_template_spells) dropped: the creatures that had a kept one, and how many of them cast something else (EventAI or list) or nothing. */
  bars: { creatures: number; spells: number; castSomething: number; castNothing: number };
  /** Creatures (not bosses) with EventAI casts and an inverse phase mask, and creatures that change phase (actions 22, 23: the fight plays the first phase only). */
  phases: { masked: number; changing: number };
  /** Creatures with a bar and a C++ ScriptName and no casts: their real spells live in the script, they cast nothing. The bosses are counted, the others listed. */
  scripted: { bosses: number; others: Array<{ entry: number; name: string; level: number; rank: string; script: string; bar: number }> };
}

/** What the report says about the creatures that stand back (EventAI action 57, the main spells) and flee (action 25). */
export interface RangedReport {
  /** Creatures with a `ranged` field, by where their main spells come from. */
  creatures: { ai: number; list: number; both: number };
  /** Creatures with `ranged`, by « type N, D yd ». */
  modes: Array<[string, number]>;
  noMelee: number;
  /** Creatures with a `meleeBelow`, by threshold. */
  meleeBelow: Array<[number, number]>;
  /** Casts by what they carry, over every creature with casts. */
  casts: { ranged: number; melee: number; near: number; free: number; chance: number };
  /** Creatures with the same spell cast in both stances (a twin). */
  twins: number;
  /** Creatures with a `flee`, by threshold, and how many of them are bosses. */
  flee: Array<[number, number]>;
  fleeBosses: number;
  /** What the modes and flights left out, by reason. */
  left: Array<[string, number]>;
  /** Creatures with action 57 and no kept main spell: the core logs it, the creature fights in melee. */
  noMain: Array<{ entry: number; name: string }>;
  /** Creatures with a kept main spell and no action 57: their casts play, with no ranged mode. */
  mainNoMode: Array<{ entry: number; name: string }>;
  /** Ranged creatures whose bar (creature_template_spells) is replaced by their casts. */
  barReplaced: number;
  /** Creatures with a costed mana cast and no mana (they never cast it), and how many of those are ranged. */
  zeroMana: Array<{ entry: number; name: string; ranged: boolean }>;
  /** Ranged creatures with a main EventAI cast that has no mode: in melee mode it is cast whenever it can be paid (the core's behaviour). */
  mainNoStance: number;
  /** Notes of the lists' Flags. */
  notes: string[];
}

/** What the report counts about the creatures. */
export interface CreatureReport {
  total: number;
  withSpells: number;
  /** Entries whose melee damage is 0..0 (kept, with `dmg: [0, 0]`). */
  noMelee: Array<{ entry: number; name: string }>;
  /** creature_immunities: creatures with an effect (Type 0) or an aura (Type 1) immunity kept, and the rows left out: a value no enum holds (an aura above CMaNGOS's TOTAL_AURAS, 192) and the types the sheet does not read. */
  immunities: { effects: number; auras: number; unknownAuras: Array<[number, number]>; otherTypes: Array<[number, number]> };
}

/**
 * The combat sheet of each entry (`npc:<entry>`). `display` and `name` are the world's own readings of a template (the
 * first non-zero ModelId, the locale's name), so a creature reads the same here as in its zone.
 */
export function creatureDefs(
  ct: Cols,
  templates: ReadonlyMap<number, Value[]>,
  entries: Iterable<number>,
  of: { name: (entry: number, row: Value[]) => string; display: (row: Value[]) => number; looks?: (row: Value[]) => Pick<CreatureDef, 'displays' | 'equip'> },
  spells: ReadonlyMap<number, { casts: CreatureCast[] | null; ranged?: CreatureDef['ranged']; flee?: number }>,
  /** The mana a creature starts a fight with when its EventAI sets it (`eventAiStartMana`). */
  startMana: ReadonlyMap<number, number> = new Map(),
  /** creature_immunities (Entry, SetId, Type, Value): the effect and aura immunities of a creature. */
  immunityRows: Cols | null = null,
): { creatures: Record<string, CreatureDef>; report: CreatureReport } {
  const creatures: Record<string, CreatureDef> = {};
  const report: CreatureReport = { total: 0, withSpells: 0, noMelee: [], immunities: { effects: 0, auras: 0, unknownAuras: [], otherTypes: [] } };
  // creature_immunities by entry: Type 0 an effect (SpellEffects id), Type 1 an aura (AuraType id). A value past TOTAL_AURAS (216, on 190 creatures) is no aura of the enum: reported, not kept.
  const wanted = new Set(entries);
  const immune = new Map<number, { effects: number[]; auras: number[] }>();
  const unknown = new Map<number, number>();
  const other = new Map<number, number>();
  for (const row of immunityRows?.rows ?? []) {
    const entry = immunityRows!.num(row, 'Entry');
    const type = immunityRows!.num(row, 'Type');
    const value = immunityRows!.num(row, 'Value');
    if (!wanted.has(entry)) continue;
    if (type !== 0 && type !== 1) { other.set(type, (other.get(type) ?? 0) + 1); continue; }
    if (type === 1 && value >= TOTAL_AURAS) { unknown.set(value, (unknown.get(value) ?? 0) + 1); continue; }
    const m = immune.get(entry) ?? { effects: [], auras: [] };
    (type === 0 ? m.effects : m.auras).push(value);
    immune.set(entry, m);
  }
  report.immunities.unknownAuras = [...unknown].sort((a, b) => a[0] - b[0]);
  report.immunities.otherTypes = [...other].sort((a, b) => a[0] - b[0]);
  for (const entry of [...wanted].sort((a, b) => a - b)) {
    const r = templates.get(entry);
    if (!r) throw new Error(`creature ${entry} is referenced by the world but has no creature_template row`);
    const minLevel = Math.max(1, ct.num(r, 'MinLevel'));
    const hp0 = ct.num(r, 'MinLevelHealth');
    const resist: Partial<Record<School, number>> = {};
    for (const [school, col] of RESIST) if (ct.num(r, col) > 0) resist[school] = ct.num(r, col);
    const sp = spells.get(entry);
    const def: CreatureDef = {
      id: `npc:${entry}`,
      name: of.name(entry, r),
      display: of.display(r),
      ...(of.looks?.(r) ?? {}),
      level: [minLevel, Math.max(minLevel, ct.num(r, 'MaxLevel'))],
      rank: RANK[ct.num(r, 'Rank')] ?? 'normal',
      cls: UNIT_CLASS[ct.num(r, 'UnitClass')] ?? 'warrior',
      hp: [hp0, Math.max(hp0, ct.num(r, 'MaxLevelHealth'))],
      mana: [ct.num(r, 'MinLevelMana'), Math.max(ct.num(r, 'MinLevelMana'), ct.num(r, 'MaxLevelMana'))],
      armor: Math.round(ct.num(r, 'Armor') * (ct.num(r, 'ArmorMultiplier') || 1)),
      dmg: [ct.num(r, 'MinMeleeDmg'), Math.max(ct.num(r, 'MinMeleeDmg'), ct.num(r, 'MaxMeleeDmg'))],
      ap: ct.num(r, 'MeleeAttackPower'),
      speedMs: ct.num(r, 'MeleeBaseAttackTime') || 2000,
      dmgK: ct.num(r, 'DamageMultiplier') || 1,
      run: ct.num(r, 'SpeedRun') || 1,
      school: SCHOOLS[ct.num(r, 'DamageSchool')] ?? 'physical',
      resist,
    };
    // Its XP: ExperienceMultiplier (1 for nearly all), 0 for a creature that gives none (StaticFlags1 bit 2, CreatureStaticFlags NO_XP: guards, trainers, summons;
    // ExtraFlags' own NO_XP_AT_KILL, 0x40, is set on no creature of the dump).
    const xpK = ct.has('StaticFlags1') && (ct.num(r, 'StaticFlags1') & 2) !== 0 ? 0 : ct.has('ExperienceMultiplier') ? ct.num(r, 'ExperienceMultiplier') : 1;
    if (xpK !== 1) def.xpK = xpK;
    if (ct.num(r, 'CreatureType') > 0) def.ctype = ct.num(r, 'CreatureType');
    if (ct.num(r, 'MechanicImmuneMask') > 0) def.mechImmune = ct.num(r, 'MechanicImmuneMask');
    if (ct.num(r, 'SchoolImmuneMask') > 0) def.schoolImmune = ct.num(r, 'SchoolImmuneMask');
    const im = immune.get(entry);
    if (im?.effects.length) { def.effectImmune = im.effects.sort((a, b) => a - b); report.immunities.effects++; }
    if (im?.auras.length) { def.auraImmune = im.auras.sort((a, b) => a - b); report.immunities.auras++; }
    // `casts`: a boss's (empty when it is silent), else the dump's list and the EventAI casts of the creature; no field when it has none.
    if (sp?.casts) def.casts = sp.casts;
    if (sp?.ranged) def.ranged = sp.ranged;
    if (sp?.flee !== undefined) def.flee = sp.flee;
    if (startMana.has(entry)) def.startMana = startMana.get(entry)!;
    creatures[def.id] = def;
    report.total++;
    if (def.casts?.length) report.withSpells++;
    if (def.dmg[0] === 0 && def.dmg[1] === 0) report.noMelee.push({ entry, name: def.name });
  }
  return { creatures, report };
}

/** player_classlevelstats: each class's base life and mana at level 1..60 (index = level − 1). */
export function classLevels(t: Cols, classes: Readonly<Record<string, string>>): Record<string, ClassLevel[]> {
  const out: Record<string, ClassLevel[]> = {};
  for (const [dumpId, cls] of Object.entries(classes)) {
    const rows = t.rows.filter((r) => t.num(r, 'class') === Number(dumpId)).sort((a, b) => t.num(a, 'level') - t.num(b, 'level'));
    const levels = rows.map((r) => ({ hp: t.num(r, 'basehp'), mana: t.num(r, 'basemana') }));
    if (rows.length !== 60 || rows.some((r, i) => t.num(r, 'level') !== i + 1)) throw new Error(`player_classlevelstats: class ${dumpId} (${cls}) has ${rows.length} rows, expected levels 1 to 60`);
    out[cls] = levels;
  }
  return out;
}

/**
 * player_levelstats: each race's stats per class at level 1..60 (index = level − 1), for the classes the base lets the
 * race play (`playable`: race id → class ids, undefined for every class). A pair the base allows but the dump lacks is an error.
 */
export function raceStats(
  t: Cols,
  races: Readonly<Record<string, number>>,
  classes: Readonly<Record<string, string>>,
  playable: (race: string) => readonly string[] | undefined,
): Record<string, Record<string, LevelStats[]>> {
  const out: Record<string, Record<string, LevelStats[]>> = {};
  for (const [race, raceId] of Object.entries(races)) {
    out[race] = {};
    for (const [dumpId, cls] of Object.entries(classes)) {
      if (playable(race) && !playable(race)!.includes(cls)) continue;
      const rows = t.rows.filter((r) => t.num(r, 'race') === raceId && t.num(r, 'class') === Number(dumpId)).sort((a, b) => t.num(a, 'level') - t.num(b, 'level'));
      if (rows.length !== 60 || rows.some((r, i) => t.num(r, 'level') !== i + 1)) throw new Error(`player_levelstats: ${race} ${cls} (race ${raceId}, class ${dumpId}) has ${rows.length} rows, expected levels 1 to 60`);
      out[race][cls] = rows.map((r) => ({ str: t.num(r, 'str'), agi: t.num(r, 'agi'), sta: t.num(r, 'sta'), int: t.num(r, 'inte'), spi: t.num(r, 'spi') }));
    }
  }
  return out;
}

/** pet_levelstats: a pet creature's stats at level 1..60 (index = level − 1). */
export function petStats(t: Cols, entries: Iterable<number>): Record<string, PetLevel[]> {
  const out: Record<string, PetLevel[]> = {};
  for (const entry of entries) {
    const rows = t.rows.filter((r) => t.num(r, 'creature_entry') === entry).sort((a, b) => t.num(a, 'level') - t.num(b, 'level'));
    if (rows.length !== 60 || rows.some((r, i) => t.num(r, 'level') !== i + 1)) throw new Error(`pet_levelstats: creature ${entry} has ${rows.length} rows, expected levels 1 to 60`);
    out[`npc:${entry}`] = rows.map((r) => ({
      hp: t.num(r, 'hp'), mana: t.num(r, 'mana'), armor: t.num(r, 'armor'),
      str: t.num(r, 'str'), agi: t.num(r, 'agi'), sta: t.num(r, 'sta'), int: t.num(r, 'inte'), spi: t.num(r, 'spi'),
    }));
  }
  return out;
}

/* ---------- putting it together ---------- */

/** The creature entry of a `npc:<entry>` id (a monster's `npc:<entry>@<zone>` included). */
export const entryOf = (id: string): number => {
  const m = /^npc:(\d+)/.exec(id);
  if (!m) throw new Error(`"${id}" is not a creature id (npc:<entry>)`);
  return Number(m[1]);
};

/** What the combat sections say for the report. */
export interface CombatReport {
  classes: ClassReport[];
  /** The warlock's demons' ability lines, by creature. */
  pets: Array<PetReport & { name: string }>;
  /** Spells kept in the world, and the lenient parses' drops by effect/aura id. */
  spellsKept: number;
  dropped: Array<[string, DropTally]>;
  /** Spells a lenient parse left with no modeled effect (not in the world). */
  emptied: number;
  creatures: CreatureReport;
  casts: CastReport;
  ranged: RangedReport;
  /** Area effects the client's radius table has no radius for. */
  noRadius: string[];
  /** The spells kept as script-target spells (spell_script_target, implicit targets 7 and 8), `id name`. */
  scriptTargeted: string[];
  /** The hunter pets with no pet_levelstats row of their own, given the default hunter pet's (creature 1). */
  petFallbacks: string[];
  /** The hunter pets (hunter-pets.ts): absent when the world has none. */
  hunterPets?: HunterPetsReport;
  /** Class spells whose client coefficient differs from the expected one by more than 10 %. */
  deviations: Array<{ id: number; name: string; rank: number; client: number; expected: number; source: string }>;
  /** The talent trees (talents.ts): what each talent came to, and the totals. */
  talents?: TalentReport;
  /** The racials (racials.ts): each race's, with where each effect landed. */
  racials?: string[];
  /** The creatures whose EventAI sets their mana out of combat (`startMana`), with the value. */
  startMana: Array<{ entry: number; name: string; mana: number }>;
  /** The creatures' spells dropped whole for holding a charm the game does not play (True Fulfillment, Cause Insanity…), and the creatures that cast them. */
  charmed: Array<{ id: number; name: string; casters: string[] }>;
}

export interface CombatInput {
  cfg: ImportConfig;
  tables: (name: string) => Cols;
  templates: ReadonlyMap<number, Value[]>;
  ct: Cols;
  /** Creature entries the zones, packs and bosses reference. */
  entries: Iterable<number>;
  of: { name: (entry: number, row: Value[]) => string; display: (row: Value[]) => number; looks?: (row: Value[]) => Pick<CreatureDef, 'displays' | 'equip'> };
  /** The playable races of the base (id, classes it can play, hunter pet if any). */
  races: ReadonlyArray<{ id: string; classes?: readonly string[]; pet?: { name: string; display: number } }>;
  /** The client's spell tables; without them, only the creatures are built. */
  client?: SpellClient & { effects: ClientTable; hasIcon: (name: string) => boolean };
  /**
   * The bosses of the dungeons and raids and their written lists. Absent: no boss gets the order of sources (the lists,
   * the files and EventAI) and none is checked. `lenient`: report the failures and the bosses without a source instead of failing.
   */
  bosses?: { entries: Iterable<number>; files: readonly BossFile[]; lenient: boolean };
  /**
   * The talent trees' inputs (the client's three tables and the classes' hand tables): absent, the world has no trees.
   * `onUnclassified` hears the hand-table entries that would make the import pass (a `pending` each) before it fails.
   */
  talents?: {
    talents: ClientTable;
    tabs: ClientTable;
    numTalents: ClientTable;
    hand: Record<string, HandTable>;
    onUnclassified?: (entries: Record<string, HandTable>, report: string) => void;
  };
  /** The racials' config and hand table (racials.ts): absent, the world has none. Read with the talents' sources (the same gate). */
  racials?: { config: Record<string, RacialConfig | string>; hand: Record<string, RacialHandEntry | string> };
  /** The hunter pets' client tables (hunter-pets.ts), read with the config's `hunterPets`: absent, the world has none. */
  hunterPets?: { families: ClientTable; abilities: ClientTable; spellData: ClientTable };
}

export type CombatSections = Pick<World, 'spells' | 'creatures' | 'classSpells' | 'petSpells' | 'classLevels' | 'raceStats' | 'petStats' | 'talentTabs' | 'talents' | 'talentPoints' | 'racials' | 'hunterPets'>;

const emptyCasts = (): CastReport => ({
  creatures: { file: 0, list: 0, listOther: 0, ai: 0 }, casts: { file: 0, list: 0, listOther: 0, ai: 0 }, left: [], phaseMasks: [], silent: [], noSource: [], failures: [],
  others: { ai: 0, list: 0, both: 0, none: 0, aiCasts: 0 }, events: { kept: [], left: [] }, bars: { creatures: 0, spells: 0, castSomething: 0, castNothing: 0 },
  phases: { masked: 0, changing: 0 }, scripted: { bosses: 0, others: [] },
});
const emptyRanged = (): RangedReport => ({
  creatures: { ai: 0, list: 0, both: 0 }, modes: [], noMelee: 0, meleeBelow: [], casts: { ranged: 0, melee: 0, near: 0, free: 0, chance: 0 }, twins: 0, flee: [], fleeBosses: 0, left: [],
  noMain: [], mainNoMode: [], barReplaced: 0, zeroMana: [], mainNoStance: 0, notes: [],
});
const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));

/**
 * The spells, creatures, class spells and level tables of the world. Class lines first (strict), then the spells they set
 * off, then every creature's spells (lenient), the creature sheets, the levels, stats and pets.
 */
export function buildCombat(input: CombatInput): { sections: CombatSections; report: CombatReport; bossFields: Map<number, { startHp?: number; awayMs?: number }> } {
  const { cfg, tables: T } = input;
  const entries = new Set(input.entries);
  const sections: CombatSections = { spells: {}, creatures: {}, classSpells: {}, petSpells: {}, classLevels: {}, raceStats: {}, petStats: {}, talentTabs: [], talents: {}, talentPoints: [] };
  const report: CombatReport = { classes: [], pets: [], spellsKept: 0, dropped: [], emptied: 0, creatures: { total: 0, withSpells: 0, noMelee: [], immunities: { effects: 0, auras: 0, unknownAuras: [], otherTypes: [] } }, casts: emptyCasts(), ranged: emptyRanged(), noRadius: [], scriptTargeted: [], petFallbacks: [], deviations: [], startMana: [], charmed: [] };
  const bossFields = new Map<number, { startHp?: number; awayMs?: number }>();
  if (!input.client) {
    // Without the client's spell tables (a bare test dump): the creatures' sheets, no spells.
    const { creatures, report: cr } = creatureDefs(input.ct, input.templates, entries, input.of, new Map(), new Map(), T('creature_immunities'));
    sections.creatures = creatures;
    report.creatures = cr;
    return { sections, report, bossFields };
  }
  const cs = input.client;
  const parser = new SpellParser(
    { spells: T('spell_template'), chain: T('spell_chain'), bonus: T('spell_bonus_data'), threat: T('spell_threat'), creatureSpells: T('creature_template_spells'), affect: T('spell_affect'), cone: T('spell_cone'), scripts: T('spell_scripts'), scriptTargets: T('spell_script_target') },
    cs,
    cfg.executeLines ?? [],
  );
  // The classes' lines (strict), the icon of each required to exist in the client's icons.
  const dumpClass = Object.fromEntries(Object.entries(cfg.classes).map(([id, cls]) => [cls, Number(id)]));
  // The talent trees: the plan first (the active talents' spells mark their lines), the effects once the lines are parsed.
  const talentSrc: TalentSources | undefined = input.talents && { ...input.talents, affect: T('spell_affect'), procEvent: T('spell_proc_event'), petAuras: T('spell_pet_auras'), classes: cfg.classes, hasIcon: cs.hasIcon };
  const talentPlan = talentSrc && planTalents(parser, talentSrc);
  const resolved = classSpells({ parser, trainer: T('npc_trainer_template'), start: T('playercreateinfo_spell'), lines: cfg.classSpells ?? {}, templates: cfg.trainerTemplates ?? {}, dumpClass, talentOf: talentPlan?.activeOf });
  sections.classSpells = resolved.classes;
  report.classes = resolved.report;
  const classDefs: SpellDef[] = [];
  for (const c of Object.values(resolved.classes)) {
    for (const l of c.lines) {
      for (const rk of l.ranks) {
        const d = parser.parsed.get(rk.id)!;
        classDefs.push(d);
        if (d.icon && !cs.hasIcon(d.icon)) throw new Error(`spell ${d.id} ${d.name}: the icon "${d.icon}" is not in the client's icons (local/client/icons)`);
      }
    }
  }
  expandSpells(parser, classDefs);
  if (talentSrc && talentPlan) {
    const out = classifyTalents(parser, talentPlan, resolved.classes, talentSrc);
    report.talents = out.report;
    if (out.errors.length) {
      input.talents?.onUnclassified?.(out.suggest, formatTalentReport(out.report, talentPlan.tabs));
      const list = out.errors.map((e) => `  ${e}`).join('\n');
      throw new Error(`${out.errors.length} talent problems (--write-pending lists the unclassified ones in the hand tables as pending):\n${list}`);
    }
    sections.talentTabs = talentPlan.tabs;
    sections.talents = out.talents;
    sections.talentPoints = talentPlan.points;
    if (input.racials) {
      const petAuras = new Map<number, number[]>();
      for (const r of talentSrc.petAuras.rows) {
        const spell = talentSrc.petAuras.num(r, 'spell');
        petAuras.set(spell, [...(petAuras.get(spell) ?? []), talentSrc.petAuras.num(r, 'aura')]);
      }
      const rac = buildRacials(parser, input.racials.config, input.racials.hand, cs.hasIcon, { src: talentSrc, classes: resolved.classes, petAuras });
      report.racials = formatRacialReport(rac.report);
      if (rac.errors.length) throw new Error(`${rac.errors.length} racial problems:\n${rac.errors.map((e) => `  ${e}`).join('\n')}`);
      sections.racials = rac.racials;
    }
  }
  // Pets and totems the class spells bring: creatures of the world too.
  const petEntries = new Set<number>();
  for (const d of classDefs) {
    for (const e of d.effects) {
      if (e.kind !== 'summon') continue;
      entries.add(entryOf(e.creature));
      if (e.what !== 'totem') petEntries.add(entryOf(e.creature));
    }
  }
  const minions = [...petEntries];
  // The races' hunter beasts, found by name and model.
  const racePets = new Map<string, number>();
  for (const race of input.races) {
    if (!race.pet) continue;
    const hit = [...input.templates].filter(([, r]) => input.ct.str(r, 'Name') === race.pet!.name && [1, 2, 3, 4].some((i) => input.ct.num(r, `ModelId${i}`) === race.pet!.display)).map(([e]) => e);
    if (hit.length !== 1) throw new Error(`the ${race.id} pet "${race.pet.name}" (display ${race.pet.display}) matches ${hit.length} creature templates, expected 1`);
    racePets.set(race.id, hit[0]);
    entries.add(hit[0]);
  }
  // The demons' and beasts' ability lines: every summoned minion has a config entry, and every entry is a minion or a race's beast.
  const beastKeys = new Set([...racePets.values()].map((e) => `npc:${e}`));
  const minionKeys = new Set(minions.map((e) => `npc:${e}`));
  for (const key of Object.keys(cfg.petSpells ?? {})) if (!minionKeys.has(key) && !beastKeys.has(key)) throw new Error(`config petSpells: ${key} is neither a creature the class spells summon (${[...minionKeys].join(', ')}) nor a race's hunter beast (${[...beastKeys].join(', ')})`);
  for (const key of minionKeys) if (!(cfg.petSpells ?? {})[key]) throw new Error(`config petSpells: the summoned creature ${key} has no entry`);
  const ownSpells = new Map<number, number[]>();
  const cts = T('creature_template_spells');
  for (const r of cts.rows) {
    const ids = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((k) => cts.num(r, `spell${k}`)).filter((x) => x > 0);
    const entry = cts.num(r, 'entry');
    if (ids.length) ownSpells.set(entry, [...(ownSpells.get(entry) ?? []), ...ids]);
  }
  const demons = petSpells({ parser, lines: cfg.petSpells ?? {}, own: (entry) => ownSpells.get(entry) ?? [] });
  sections.petSpells = demons.pets;
  report.pets = demons.report.map((p) => ({ ...p, name: input.ct.str(input.templates.get(Number(p.creature.slice(4)))!, 'Name') }));
  // Classic's hunter pets: the families, their lines (parsed strict here, with the demons'), the one growth.
  const hunter = cfg.hunterPets && input.hunterPets
    ? buildHunterPets({ cfg: cfg.hunterPets, parser, spells: T('spell_template'), petStats: T('pet_levelstats'), client: input.hunterPets })
    : null;
  if (cfg.hunterPets && !input.hunterPets) throw new Error('config hunterPets: the client tables CreatureFamily.csv, CreatureSpellData.csv and SkillLineAbility.csv are missing');
  if (hunter) {
    sections.hunterPets = hunter.pets;
    report.hunterPets = hunter.report;
  }
  const hunterLines = hunter ? [{ lines: hunter.pets.general }, ...Object.values(hunter.pets.families)] : [];
  const petDefs: SpellDef[] = [];
  for (const p of [...Object.values(demons.pets), ...hunterLines]) {
    for (const l of p.lines) {
      for (const rk of l.ranks) {
        const d = parser.parsed.get(rk.id)!;
        petDefs.push(d);
        if (d.icon && !cs.hasIcon(d.icon)) throw new Error(`spell ${d.id} ${d.name}: the icon "${d.icon}" is not in the client's icons (local/client/icons)`);
      }
    }
  }
  expandSpells(parser, petDefs);
  // Every creature's spells, lenient; the spells they set off after them.
  const listOf = (entry: number): number => {
    const r = input.templates.get(entry);
    return r ? input.ct.num(r, 'SpellList') : 0;
  };
  // The bosses' written lists first: a boss with one has no use of the dump's list (its spells would only bloat the world).
  const lenient = input.bosses?.lenient ?? false;
  const bossSet = new Set(input.bosses?.entries ?? []);
  const failures: string[] = [];
  const listed = loadBossLists(
    input.bosses?.files ?? [],
    {
      isBoss: (e) => bossSet.has(e),
      creatureName: (e) => {
        const row = input.templates.get(e);
        return row && input.ct.str(row, 'Name');
      },
      spellName: (id) => (parser.has(id) ? parser.name(id) : undefined),
      fights: (id) => parser.parse(id, { strict: false }) !== null,
    },
    (message) => {
      if (!lenient) throw new Error(message);
      failures.push(message);
    },
  );
  // What a boss's script says of its pull (its life at the start, the time it stays away), read from its written list.
  for (const [e, b] of listed) if (b.startHp !== undefined || b.awayMs !== undefined) bossFields.set(e, { ...(b.startHp !== undefined ? { startHp: b.startHp } : {}), ...(b.awayMs !== undefined ? { awayMs: b.awayMs } : {}) });
  // A boss whose file kept no cast (all failed, lenient) falls through to the next source.
  for (const [e, b] of listed) if (b.casts && !b.casts.length) listed.delete(e);
  const ctInput = { spells: T('creature_template_spells'), lists: T('creature_spell_list'), targeting: T('creature_spell_targeting'), listOf: (entry: number) => (listed.has(entry) ? 0 : listOf(entry)), listEntries: T('creature_spell_list_entry') };
  let casts = creatureSpells(parser, ctInput, entries);
  // EventAI, for the bosses with neither a file nor a list, and (2026-11-07) for every other creature whose AI is EventAI (its AIName
  // in creature_template: the core runs the rows of no other): parsed now so what they cast is expanded with the rest. Re-read each
  // round: a summon joins the entries. `ranged` are the creatures that stand back (action 57, an EventAI main spell, a list's main spell).
  const aiTable = T('creature_ai_scripts');
  const eventAiEntry = (e: number): boolean => {
    const row = input.templates.get(e);
    return !!row && input.ct.str(row, 'AIName') === 'EventAI';
  };
  const modeSet = (): { aiSet: Set<number>; ranged: Set<number> } => {
    const aiBosses = [...bossSet].filter((e) => !listed.has(e) && !casts.get(e)?.casts?.length);
    const ranged = new Set<number>();
    for (const [e, m] of eventAiModes(aiTable, entries)) if (m.ranged) ranged.add(e);
    for (const e of eventAiMainEntries(aiTable, entries)) ranged.add(e);
    for (const [e, c] of casts) if (c.main?.length) ranged.add(e);
    const everyone = [...entries].filter((e) => !bossSet.has(e) && eventAiEntry(e));
    return { aiSet: new Set([...aiBosses, ...everyone]), ranged };
  };
  let ai: ReturnType<typeof eventAiCasts> = new Map();
  let aiSet = new Set<number>();
  let phases = new Map<number, number | null>();
  const readAi = (): void => {
    if (!input.bosses) return;
    aiSet = modeSet().aiSet;
    phases = eventAiStartPhases(aiTable, aiSet);
    ai = eventAiCasts(aiTable, aiSet, (id) => (parser.has(id) ? parser.parse(id, { strict: false }) : undefined), (e) => (bossSet.has(e) ? undefined : phases.has(e) ? phases.get(e) : 0));
  };
  // What they summon is a creature of the world too (and casts its own spells): to a fixpoint, a template the dump lacks apart.
  for (let round = 0; round < 6; round++) {
    readAi();
    expandSpells(parser, parser.parsed.values());
    const more = new Set<number>();
    for (const d of parser.parsed.values()) {
      for (const e of d.effects) if (e.kind === 'summon' && !entries.has(entryOf(e.creature)) && input.templates.has(entryOf(e.creature))) more.add(entryOf(e.creature));
      // What a transform makes of its victim (Polymorph's sheep) is a creature of the world too: the renderer draws its look.
      if (d.morph && !entries.has(entryOf(d.morph)) && input.templates.has(entryOf(d.morph))) more.add(entryOf(d.morph));
    }
    if (!more.size) break;
    for (const n of more) entries.add(n);
    casts = creatureSpells(parser, ctInput, entries);
  }
  const modes = input.bosses ? eventAiModes(aiTable, entries) : new Map<number, AiModes>();
  // A summon of a creature the dump lacks is dropped, a totem whose spell models nothing loses its `totemSpell`; a spell
  // left with nothing goes (and out of the lists), until none does.
  for (let again = true; again; ) {
    again = false;
    for (const [id, d] of parser.parsed) {
      const n = d.effects.length;
      d.effects = d.effects.filter((e) => !(e.kind === 'summon' && !entries.has(entryOf(e.creature))));
      if (d.effects.length !== n) parser.tally('effect:summon of a creature the dump lacks', d.name);
      // A trigger of a spell the world does not keep (the dump lacks it, or it models nothing the fight plays) triggers nothing: it is left out.
      const withTriggers = d.effects.length;
      d.effects = d.effects.filter((e) => !(e.kind === 'trigger' && !parser.parsed.has(e.spell)));
      if (d.effects.length !== withTriggers) parser.tally('effect:trigger of a spell the world does not keep', d.name);
      for (const e of d.effects) if (e.kind === 'summon' && e.totemSpell && !parser.parsed.has(e.totemSpell)) delete e.totemSpell;
      if (!d.effects.length) {
        parser.parsed.delete(id);
        again = true;
      }
    }
  }
  // A transform into a creature the dump lacks is dropped (the stun stays).
  for (const d of parser.parsed.values()) {
    if (d.morph && !entries.has(entryOf(d.morph))) {
      delete d.morph;
      parser.tally('morph into a creature the dump lacks', d.name);
    }
  }
  // A scripted spell's count of summoned creatures, from the boss lists.
  applySummonCounts(parser.parsed, listed, (message) => {
    if (!lenient) throw new Error(message);
    failures.push(message);
  });
  const kept = (id: number) => parser.parsed.has(id);
  // One answer per creature. A boss: the written file, else the dump's list, else EventAI; `casts` is an array (empty when
  // silent). Any other creature: the dump's list when it has one.
  const rep = report.casts;
  const leftCount = new Map<string, number>();
  const left = (reason: string, n = 1) => leftCount.set(reason, (leftCount.get(reason) ?? 0) + n);
  const name = (e: number) => input.ct.str(input.templates.get(e)!, 'Name');
  const chosen = new Map<number, { casts: CreatureCast[] | null; ranged?: CreatureDef['ranged']; flee?: number }>();
  const keptByEvent = new Map<number, number>();
  const leftByEvent = new Map<string, number>();
  const tallyAi = (a: { kept: number[]; left: Array<{ reason: string; type?: number }> } | undefined, keptRows?: boolean[]): void => {
    (a?.kept ?? []).forEach((t, i) => { if (!keptRows || keptRows[i]) keptByEvent.set(t, (keptByEvent.get(t) ?? 0) + 1); });
    for (const l of a?.left ?? []) {
      const k = l.type === undefined || l.type < 0 ? l.reason : `event ${l.type}: ${l.reason}`;
      leftByEvent.set(k, (leftByEvent.get(k) ?? 0) + 1);
    }
  };
  const phaseChanging = new Set<number>();
  for (const r of aiTable.rows) {
    const e = aiTable.num(r, 'creature_id');
    if (entries.has(e) && !bossSet.has(e) && [1, 2, 3].some((k) => [22, 23].includes(aiTable.num(r, `action${k}_type`)))) phaseChanging.add(e);
  }
  const rr = report.ranged;
  const rangedLeft = new Map<string, number>();
  const bump = (m: Map<string, number>, k: string) => m.set(k, (m.get(k) ?? 0) + 1);
  const hist = (m: Map<string | number, number>): Array<[number, number]> => [...m].map(([k, n]): [number, number] => [Number(k), n]).sort((a, b) => a[0] - b[0]);
  const meleeBelow = new Map<string | number, number>();
  const modeCount = new Map<string, number>();
  const mainLost: string[] = [];
  /** The main spells of creatures that are not bosses (a summon, an effect the fight has no model for): reported, the creature then fights in melee. A boss missing its main spell is an error. */
  const mainLostOthers: string[] = [];
  const fleeMap = new Map<string, number>();
  /**
   * The `ranged` field of a creature: its kept main spells (EventAI's then the list's) and its action-57 mode, both needed. Counts
   * the report's lines on the way (a creature with one and not the other, the twins, the mode-less main spell, the bar replaced).
   */
  const stance = (entry: number, mine: CreatureCast[], aiMain: number[], listMain: number[], hasBar: boolean): { ranged?: CreatureDef['ranged'] } => {
    for (const x of mine) {
      if (x.mode === 'ranged') rr.casts.ranged++;
      if (x.mode === 'melee') rr.casts.melee++;
      if (x.near) rr.casts.near++;
      if (x.free) rr.casts.free++;
      if (x.chance) rr.casts.chance++;
    }
    if (mine.some((x) => x.mode === 'ranged' && mine.some((y) => y.mode === 'melee' && y.spell === x.spell))) rr.twins++;
    const main = [...new Set([...aiMain, ...listMain])];
    const m = modes.get(entry)?.ranged;
    if (m && !main.length) rr.noMain.push({ entry, name: name(entry) });
    if (main.length && !m) rr.mainNoMode.push({ entry, name: name(entry) });
    if (!main.length || !m) return {};
    const ranged: NonNullable<CreatureDef['ranged']> = { main, chase: m.chase, ...(m.type === 3 ? { noMelee: true as const } : {}), ...(m.meleeBelow !== undefined ? { meleeBelow: m.meleeBelow } : {}) };
    if (aiMain.length && listMain.length) rr.creatures.both++;
    else if (aiMain.length) rr.creatures.ai++;
    else rr.creatures.list++;
    if (m.type === 3) rr.noMelee++;
    modeCount.set(`type ${m.type}, ${m.chase} yd`, (modeCount.get(`type ${m.type}, ${m.chase} yd`) ?? 0) + 1);
    if (m.meleeBelow !== undefined) meleeBelow.set(m.meleeBelow, (meleeBelow.get(m.meleeBelow) ?? 0) + 1);
    if (hasBar) rr.barReplaced++;
    if (aiMain.some((id) => mine.some((x) => x.spell === id && !x.mode && !x.chance)) ) rr.mainNoStance++;
    return { ranged };
  };
  for (const [entry, c] of casts) {
    const spells = c.spells?.filter(kept) ?? [];
    const list = c.casts?.filter((l) => kept(l.spell)) ?? [];
    if (!bossSet.has(entry)) {
      if (list.length) {
        rep.creatures.listOther++;
        rep.casts.listOther += list.length;
        for (const l of c.left) left(l.reason);
      }
      // Any other creature plays its EventAI casts with its list's: the bar (creature_template_spells) is gone, the core never reads it.
      const a = ai.get(entry);
      const fromAi = (a?.casts ?? []).filter((x) => kept(x.spell));
      for (const l of a?.left ?? []) left(l.reason);
      tallyAi(a, a?.casts.map((x) => kept(x.spell)));
      if (a && fromAi.length) {
        rep.others.aiCasts += fromAi.length;
        if (a.phaseMask) rep.phases.masked++;
        if (phaseChanging.has(entry)) rep.phases.changing++;
      }
      if (list.length && fromAi.length) rep.others.both++;
      else if (fromAi.length) rep.others.ai++;
      else if (list.length) rep.others.list++;
      else rep.others.none++;
      if (spells.length) {
        rep.bars.creatures++;
        rep.bars.spells += spells.length;
        if (list.length || fromAi.length) rep.bars.castSomething++;
        else {
          rep.bars.castNothing++;
          const row = input.templates.get(entry)!;
          const script = input.ct.str(row, 'ScriptName');
          if (script) rep.scripted.others.push({ entry, name: name(entry), level: input.ct.num(row, 'MinLevel'), rank: RANK[input.ct.num(row, 'Rank')] ?? 'normal', script, bar: spells.length });
        }
      }
      for (const id of a?.mainLost ?? []) mainLostOthers.push(`${entry} ${name(entry)}: main spell ${id} ${parser.has(id) ? parser.name(id) : '(not in the dump)'}`);
      const mine = [...list, ...fromAi];
      const aiMain = (a?.main ?? []).filter((id) => kept(id) && fromAi.some((x) => x.spell === id));
      const listMain = (c.main ?? []).filter((id) => kept(id) && list.some((x) => x.spell === id));
      chosen.set(entry, { casts: mine.length ? mine : null, ...stance(entry, mine, aiMain, listMain, spells.length > 0) });
      continue;
    }
    let mine: CreatureCast[] = [];
    const file = listed.get(entry);
    if (file) {
      mine = (file.casts ?? []).filter((x) => kept(x.spell));
      for (const x of file.casts ?? []) if (!kept(x.spell)) {
        const msg = `${file.file}: boss ${entry} ${file.name}: cast ${x.spell} ${parser.name(x.spell)}: the spell parses to no effect the fight plays once the summons the dump lacks are dropped: move it to "left"`;
        if (!lenient) throw new Error(msg);
        failures.push(msg);
      }
      if (file.silent !== undefined) rep.silent.push({ entry, name: file.name, reason: file.silent });
      else {
        rep.creatures.file++;
        rep.casts.file += mine.length;
      }
    } else if (list.length) {
      mine = list;
      rep.creatures.list++;
      rep.casts.list += list.length;
      for (const l of c.left) left(l.reason);
    } else {
      const a = ai.get(entry);
      const fromAi = (a?.casts ?? []).filter((x) => kept(x.spell));
      for (const l of a?.left ?? []) left(l.reason);
      tallyAi(a, a?.casts.map((x) => kept(x.spell)));
      if (a?.phaseMask) rep.phaseMasks.push({ entry, name: name(entry) });
      if (fromAi.length) {
        mine = fromAi;
        rep.creatures.ai++;
        rep.casts.ai += fromAi.length;
      } else rep.noSource.push({ entry, name: name(entry) });
    }
    const aiMain = file || list.length ? [] : (ai.get(entry)?.main ?? []).filter((id) => kept(id) && mine.some((x) => x.spell === id));
    const listMain = !file && list.length ? (c.main ?? []).filter((id) => kept(id) && mine.some((x) => x.spell === id)) : [];
    if (!file && !list.length) for (const id of ai.get(entry)?.mainLost ?? []) mainLost.push(`${entry} ${name(entry)}: main spell ${id} ${parser.has(id) ? parser.name(id) : '(not in the dump)'}`);
    chosen.set(entry, { casts: mine, ...stance(entry, mine, aiMain, listMain, false) });
    if (spells.length && !mine.length && input.ct.str(input.templates.get(entry)!, 'ScriptName')) rep.scripted.bosses++;
  }
  // Creatures with no list (so not in `casts`' loop above) cannot have casts; but every flee is read for each world creature with EventAI.
  for (const entry of entries) {
    const f = modes.get(entry)?.flee;
    if (f === undefined) continue;
    const c = chosen.get(entry) ?? { casts: null };
    chosen.set(entry, { ...c, flee: f });
    bump(fleeMap, String(f));
    if (bossSet.has(entry)) rr.fleeBosses++;
  }
  for (const [entry, m] of modes) if (entries.has(entry)) for (const r of m.left) bump(rangedLeft, r);
  for (const [entry, c] of chosen) {
    const row = input.templates.get(entry)!;
    if (input.ct.num(row, 'MinLevelMana') > 0 || input.ct.num(row, 'MaxLevelMana') > 0) continue;
    const costed = (c.casts ?? []).some((x) => {
      const d = parser.parsed.get(x.spell);
      return !x.free && d !== undefined && d.power === 'mana' && !d.healthCost && (d.cost > 0 || d.costPct > 0);
    });
    if (costed) rr.zeroMana.push({ entry, name: name(entry), ranged: c.ranged !== undefined });
  }
  rr.notes = [...new Set([...casts.values()].flatMap((c) => c.notes ?? []))];
  rr.modes = [...modeCount].sort((a, b) => b[1] - a[1]);
  rr.meleeBelow = hist(meleeBelow);
  rr.flee = [...fleeMap].map(([k, n]): [number, number] => [Number(k), n]).sort((a, b) => b[1] - a[1]);
  rr.left = [...rangedLeft].sort((a, b) => b[1] - a[1]);
  if (mainLost.length && !lenient) throw new Error(`${mainLost.length} main spells (EventAI cast flag 0x100) parse to nothing the fight plays (--lenient-bosses reports them instead):\n${mainLost.map((m) => `  ${m}`).join('\n')}`);
  failures.push(...mainLost.map((m) => `main spell lost: ${m}`), ...mainLostOthers.map((m) => `main spell lost (a creature that is not a boss, it fights in melee): ${m}`));
  rep.left = [...leftCount].sort((a, b) => b[1] - a[1]);
  rep.events = { kept: [...keptByEvent].sort((a, b) => a[0] - b[0]), left: [...leftByEvent].sort((a, b) => b[1] - a[1]) };
  rep.scripted.others.sort((a, b) => a.level - b.level);
  rep.failures = failures;
  if (rep.noSource.length && !lenient) throw new Error(`${rep.noSource.length} bosses have no cast source (a written list in tools/import-cmangos/bosses, a creature_spell_list or EventAI casts; --lenient-bosses reports them instead):\n${rep.noSource.map((b) => `  ${b.entry} ${b.name}`).join('\n')}`);
  // The mana a creature's EventAI sets out of combat (the Obsidian Eradicator and Nullifier start empty), for the creatures that run EventAI.
  const startMana = eventAiStartMana(aiTable, new Set([...entries].filter(eventAiEntry)));
  const { creatures, report: cr } = creatureDefs(input.ct, input.templates, entries, input.of, chosen, startMana, T('creature_immunities'));
  for (const [entry, mana] of [...startMana].sort((a, b) => a[0] - b[0])) report.startMana.push({ entry, name: name(entry), mana });
  sections.creatures = creatures;
  report.creatures = cr;
  if (hunter && input.hunterPets) report.hunterPets!.tameable = markTameable(creatures, hunter.pets, input.ct, input.templates, input.hunterPets.spellData);
  report.casts = rep;
  report.noRadius = [...new Set(parser.noRadius)];
  report.scriptTargeted = [...parser.scriptTargeted].map(([id, n]) => `${id} ${n}`);
  for (const [id, d] of [...parser.parsed].sort((a, b) => a[0] - b[0])) sections.spells[id] = d;
  report.spellsKept = Object.keys(sections.spells).length;
  report.dropped = [...parser.dropped].sort((a, b) => b[1].n - a[1].n);
  report.emptied = parser.empty.length;
  // The charmed spells that went, with the creatures that would have cast them (from the dump's lists and EventAI rows).
  const charmedIds = new Set(parser.charmed.map((c) => c.id));
  const casters = new Map<number, Set<string>>();
  const seeCaster = (spell: number, entry: number): void => {
    if (charmedIds.has(spell) && entries.has(entry)) (casters.get(spell) ?? casters.set(spell, new Set()).get(spell)!).add(`${entry} ${name(entry)}`);
  };
  for (const r of T('creature_spell_list').rows) {
    const list = T('creature_spell_list').num(r, 'Id');
    for (const e of entries) if (listOf(e) === list) seeCaster(T('creature_spell_list').num(r, 'SpellId'), e);
  }
  for (const r of aiTable.rows) {
    for (const k of [1, 2, 3]) if (aiTable.num(r, `action${k}_type`) === 11) seeCaster(aiTable.num(r, `action${k}_param1`), aiTable.num(r, 'creature_id'));
  }
  for (const c of [...parser.charmed].sort((a, b) => a.id - b.id)) report.charmed.push({ ...c, casters: [...(casters.get(c.id) ?? [])].sort() });

  // The levels, the races' stats, the pets'.
  sections.classLevels = classLevels(T('player_classlevelstats'), cfg.classes);
  const raceIds = cfg.races ?? {};
  for (const r of input.races) if (raceIds[r.id] === undefined) throw new Error(`config races: no dump race id for "${r.id}"`);
  sections.raceStats = raceStats(T('player_levelstats'), raceIds, cfg.classes, (race) => input.races.find((x) => x.id === race)?.classes);
  const petT = T('pet_levelstats');
  const have = new Set(petT.rows.map((r) => petT.num(r, 'creature_entry')));
  sections.petStats = petStats(petT, minions.filter((e) => have.has(e)));
  for (const e of minions) if (!have.has(e)) throw new Error(`the summoned creature ${e} has no pet_levelstats row`);
  // A hunter's beast has no row of its own: the default hunter pet's (creature 1) are its stats.
  for (const [race, entry] of racePets) {
    if (have.has(entry)) {
      sections.petStats[`npc:${entry}`] = petStats(petT, [entry])[`npc:${entry}`];
    } else {
      sections.petStats[`npc:${entry}`] = petStats(petT, [1])['npc:1'];
      report.petFallbacks.push(`${race}: ${input.ct.str(input.templates.get(entry)!, 'Name')} (npc:${entry})`);
    }
  }

  // The coefficients: the client's SpellEffect.EffectBonusCoefficient of a direct effect against the dump's own.
  const coef = new Map<string, number>();
  for (const r of cs.effects.rows) coef.set(`${r.SpellID}:${r.EffectIndex}`, Number(r.EffectBonusCoefficient));
  for (const d of classDefs) {
    const j = parser.directEffect(d.id);
    if (j === null || d.dmgClass !== 'magic' || !d.effects.some((e) => e.kind === 'damage' || e.kind === 'heal')) continue;
    const client = coef.get(`${d.id}:${j - 1}`);
    if (client === undefined || !(client > 0)) continue;
    const base = d.bonus?.direct ?? clamp(d.castMs, 1500, 7000) / 3500;
    const expected = base * (d.spellLevel < 20 ? 1 - (20 - d.spellLevel) * 0.0375 : 1);
    if (expected > 0 && Math.abs(client - expected) / expected > 0.1) report.deviations.push({ id: d.id, name: d.name, rank: d.rank, client, expected, source: d.bonus?.direct !== undefined ? 'spell_bonus_data' : 'cast time' });
  }
  return { sections, report, bossFields };
}
