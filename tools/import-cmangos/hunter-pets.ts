import type { ClassSpellLine, CreatureDef, HunterPetFamily, HunterPets } from '../../src/content/types.ts';
import type { Table as ClientTable } from '../lib/item-icons.ts';
import type { Cols } from './cols.ts';
import type { HunterPetsConfig } from './config.ts';
import type { Value } from './sql.ts';
import { petLine, type ClassReport, type Found, type SpellParser } from './spells.ts';

/*
 * Classic's hunter pets (issue #225): every tameable family, its abilities by rank, its modifiers, and the one growth every hunter pet
 * shares. The family list and the lines' French names are the config's; everything else is read, and checked both ways:
 * - a family is the client's CreatureFamily row (name, SkillLine, PetFoodMask, scale);
 * - its abilities are the active spells SkillLineAbility files under its skill line (Pet - Wolf, 208…), the general ones under 270
 *   (Pet - General): a configured line the skill line lacks, or an active ability of the skill line the config neither lists nor leaves
 *   out, stops the import (the client is a modern Classic Era one: its later additions are not in the 1.12 dump and are skipped);
 * - its modifiers are its « Tamed Pet Passive (DND) » spell (CMaNGOS Pet::LearnPetPassives), the one passive of that name only its own
 *   skill line holds: aura 79 damage done %, 142 armor % (misc 1), 133 max health %, each EffectBasePoints + 1;
 * - the growth is pet_levelstats of creature 1 (CMaNGOS Pet::InitStatsForLevel reads it for every HUNTER_PET);
 * - a tameable creature (CMaNGOS CreatureInfo::isTameable: CreatureType 1, a Family, CreatureTypeFlags & 1) of a kept family gets
 *   `tame`, with the abilities its CreatureSpellData row (PetSpellDataId) names among its family's ranks.
 */

/** The aura ids of a family passive's three effects. */
const AURA_DMG = 79;
const AURA_RESIST_PCT = 142;
const AURA_HP_PCT = 133;
/** The name every family passive (and the eight shared ones, each +0) carries. */
const PASSIVE = 'Tamed Pet Passive (DND)';
/** Pet - General: the abilities every hunter pet learns. */
const GENERAL_SKILL = 270;
/** SPELL_ATTR_PASSIVE (Attributes 0x40). */
const ATTR_PASSIVE = 0x40;
/** CreatureTypeFlags TAMEABLE (CreatureDefines.h). */
const TAMEABLE = 0x1;

export interface HunterPetsInput {
  cfg: HunterPetsConfig;
  parser: SpellParser;
  spells: Cols;
  petStats: Cols;
  client: { families: ClientTable; abilities: ClientTable; spellData: ClientTable };
}

export interface HunterPetsReport {
  families: Array<{ id: number; name: string; passive: number; dmgPct: number; armorPct: number; hpPct: number; lines: ClassReport['lines'] }>;
  general: ClassReport['lines'];
  /** The active abilities left out on purpose (the config's `leave`), by skill line. */
  left: string[];
  /** SkillLineAbility spells of a kept skill line the dump lacks (the modern client's additions). */
  absent: number[];
  /** Tameable world creatures by family id, and those whose CreatureSpellData names abilities. */
  tameable?: { byFamily: Record<string, number>; withSpells: number; total: number };
}

const rowOf = (byId: Map<number, Value[]>, id: number): Value[] => {
  const r = byId.get(id);
  if (!r) throw new Error(`spell ${id} is not in spell_template`);
  return r;
};

/** The world's `hunterPets` and what to report. */
export function buildHunterPets(input: HunterPetsInput): { pets: HunterPets; report: HunterPetsReport } {
  const { cfg, parser, spells: S } = input;
  const byId = new Map<number, Value[]>();
  for (const r of S.rows) byId.set(S.num(r, 'Id'), r);
  const report: HunterPetsReport = { families: [], general: [], left: [], absent: [] };
  const leave = new Set(cfg.leave.map(([name]) => name));
  const used = new Set<string>();

  // The skill lines' spells, by skill line: the dump's alone (the modern client's additions are reported, not kept).
  const bySkill = new Map<number, number[]>();
  const absent = new Map<number, number[]>();
  for (const r of input.client.abilities.rows) {
    const skill = Number(r.SkillLine);
    const id = Number(r.Spell);
    if (!byId.has(id)) {
      absent.set(skill, [...(absent.get(skill) ?? []), id]);
      continue;
    }
    bySkill.set(skill, [...(bySkill.get(skill) ?? []), id]);
  }
  const passive = (id: number): boolean => (S.num(rowOf(byId, id), 'Attributes') & ATTR_PASSIVE) !== 0;

  /** A skill line's lines: the config's, checked against the skill line's active abilities both ways. */
  const linesOf = (owner: string, skill: number, lines: HunterPetsConfig['general']): { lines: ClassSpellLine[]; report: ClassReport['lines'] } => {
    const ids = bySkill.get(skill) ?? [];
    report.absent.push(...(absent.get(skill) ?? []));
    const active = new Set(ids.filter((id) => !passive(id)).map((id) => parser.name(id)));
    const listed = new Set(lines.map(([en]) => en));
    for (const en of listed) if (!active.has(en)) throw new Error(`config hunterPets: ${owner}'s line "${en}" is no active ability of skill line ${skill} (${[...active].join(', ')})`);
    for (const en of active) {
      if (listed.has(en)) continue;
      if (leave.has(en)) {
        used.add(en);
        report.left.push(`${owner}: ${en}`);
        continue;
      }
      throw new Error(`config hunterPets: ${owner}'s skill line ${skill} has the active ability "${en}", which the config neither lists nor leaves out (hunterPets.leave)`);
    }
    const pool = new Map<number, Found>(ids.map((id) => [id, { id, level: parser.baseLevel(id), price: 0, from: 'pet' }]));
    const out = lines.map((l) => petLine(parser, pool, owner, l));
    return { lines: out.map((o) => o.line), report: out.map((o) => o.report) };
  };

  const general = linesOf('Pet - General', GENERAL_SKILL, cfg.general);
  report.general = general.report;

  // The family passives: the « Tamed Pet Passive (DND) » spells of each kept skill line; the family's own is the one no other kept line holds.
  const famRows = new Map(input.client.families.rows.map((r) => [Number(r.ID), r]));
  const skills = new Map<string, number>();
  for (const id of Object.keys(cfg.families)) {
    const r = famRows.get(Number(id));
    if (!r) throw new Error(`config hunterPets: family ${id} is not in the client's CreatureFamily`);
    skills.set(id, Number(String(r.SkillLine).split(',')[0]));
  }
  const passivesOf = (skill: number): number[] => (bySkill.get(skill) ?? []).filter((id) => passive(id) && parser.name(id) === PASSIVE);
  const holders = new Map<number, number>();
  for (const skill of skills.values()) for (const id of passivesOf(skill)) holders.set(id, (holders.get(id) ?? 0) + 1);

  const families: Record<string, HunterPetFamily> = {};
  for (const [id, [fr, lines]] of Object.entries(cfg.families)) {
    const r = famRows.get(Number(id))!;
    const skill = skills.get(id)!;
    const own = passivesOf(skill).filter((p) => holders.get(p) === 1);
    if (own.length !== 1) throw new Error(`hunterPets: family ${id} ${r.Name_lang} has ${own.length} « ${PASSIVE} » spells of its own on skill line ${skill}, expected 1 (${own.join(', ')})`);
    const row = rowOf(byId, own[0]);
    const mods = { dmgPct: 0, armorPct: 0, hpPct: 0 };
    for (const k of [1, 2, 3]) {
      const aura = S.num(row, `EffectApplyAuraName${k}`);
      const value = S.num(row, `EffectBasePoints${k}`) + 1;
      if (aura === AURA_DMG) mods.dmgPct = value;
      else if (aura === AURA_RESIST_PCT && S.num(row, `EffectMiscValue${k}`) === 1) mods.armorPct = value;
      else if (aura === AURA_HP_PCT) mods.hpPct = value;
      else if (aura) throw new Error(`hunterPets: the passive ${own[0]} of family ${id} has an aura ${aura} (effect ${k}) the importer does not read`);
    }
    const name = r.Name_lang;
    const res = linesOf(name, skill, lines);
    families[id] = {
      id: Number(id), name, fr, skill, passive: own[0], ...mods, food: Number(r.PetFoodMask),
      scale: { min: round(Number(r.MinScale)), minLevel: Number(r.MinScaleLevel), max: round(Number(r.MaxScale)), maxLevel: Number(r.MaxScaleLevel) },
      lines: res.lines,
    };
    report.families.push({ id: Number(id), name, passive: own[0], ...mods, lines: res.report });
  }
  report.absent = [...new Set(report.absent)].sort((a, b) => a - b);
  for (const en of leave) if (!used.has(en)) throw new Error(`config hunterPets.leave: "${en}" is no active ability of a kept skill line: remove it`);

  // The one growth: pet_levelstats of creature 1, levels 1 to 60.
  const P = input.petStats;
  const rows = P.rows.filter((r) => P.num(r, 'creature_entry') === cfg.statsEntry).sort((a, b) => P.num(a, 'level') - P.num(b, 'level'));
  if (rows.length !== 60 || rows.some((r, i) => P.num(r, 'level') !== i + 1)) throw new Error(`pet_levelstats: creature ${cfg.statsEntry} (the hunter pets') has ${rows.length} rows, expected levels 1 to 60`);
  const stats = rows.map((r) => ({
    hp: P.num(r, 'hp'), mana: P.num(r, 'mana'), armor: P.num(r, 'armor'),
    str: P.num(r, 'str'), agi: P.num(r, 'agi'), sta: P.num(r, 'sta'), int: P.num(r, 'inte'), spi: P.num(r, 'spi'),
  }));
  return { pets: { stats, general: general.lines, families }, report };
}

/** A float of the client's tables (0.699999988079071) at 3 decimals. */
const round = (x: number): number => Math.round(x * 1000) / 1000;

/**
 * Marks the tameable creatures of the world: `tame` on each whose template is tameable and of a kept family, with the abilities its
 * CreatureSpellData row names among the ranks of its family's lines and the general ones. Returns the counts for the report.
 */
export function markTameable(
  creatures: Record<string, CreatureDef>,
  pets: HunterPets,
  ct: Cols,
  templates: ReadonlyMap<number, Value[]>,
  spellData: ClientTable,
): NonNullable<HunterPetsReport['tameable']> {
  const data = new Map(spellData.rows.map((r) => [Number(r.ID), String(r.Spells).split(',').map(Number).filter((x) => x > 0)]));
  const out = { byFamily: {} as Record<string, number>, withSpells: 0, total: 0 };
  for (const [key, c] of Object.entries(creatures)) {
    const row = templates.get(Number(key.slice(4)));
    if (!row) continue;
    const family = ct.num(row, 'Family');
    if (ct.num(row, 'CreatureType') !== 1 || !family || (ct.num(row, 'CreatureTypeFlags') & TAMEABLE) === 0) continue;
    const fam = pets.families[String(family)];
    if (!fam) continue;
    const ranks = new Set([...fam.lines, ...pets.general].flatMap((l) => l.ranks.map((r) => r.id)));
    const spells = (data.get(ct.num(row, 'PetSpellDataId')) ?? []).filter((id) => ranks.has(id)).sort((a, b) => a - b);
    c.tame = spells.length ? { family, spells } : { family };
    out.byFamily[String(family)] = (out.byFamily[String(family)] ?? 0) + 1;
    out.total++;
    if (spells.length) out.withSpells++;
  }
  return out;
}
