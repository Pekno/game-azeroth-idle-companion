import type { ProfessionDef, ProfessionId, ProfessionRankDef, SpellDef } from '../../src/content/types.ts';
import type { Table as ClientTable } from '../lib/item-icons.ts';
import { Cols } from './cols.ts';
import type { ImportConfig } from './config.ts';
import { SpellParser, type DropTally } from './spells.ts';

/*
 * The gathering professions (Mining, Herbalism, Skinning): the trainers' rows of npc_trainer give each rank's price and
 * requirement, the client's SpellMisc and SpellCastTimes the cast time of each rank's gathering spell, and the client's Lock
 * table the skill a node asks. The gathering spells go to the world's spells with no modeled effect (their lock, skill and
 * skinning effects are the sim's): the parser reads them leniently, counts what it leaves out, and keeps their own icon.
 * Pure: everything it reads is passed in.
 */

const RANK_NAMES = ['Apprentice', 'Journeyman', 'Expert', 'Artisan'] as const;

/** What the report says about the professions. */
export interface ProfessionsReport {
  professions: Array<{
    id: ProfessionId;
    name: string;
    skill: number;
    /** Each rank's learn spell with its price (copper), requirement, level and how many trainer rows teach it. */
    ranks: Array<ProfessionRankDef & { trainers: number }>;
    /** Each rank's gathering spell, its cast time in ms and its own icon. */
    casts: Array<{ spell: number; ms: number; icon: string }>;
  }>;
  /** Learn spells whose trainer rows disagree on the price or the requirements (the commonest set is taken). */
  disagreements: string[];
  /** The gathering spells' effects the importer doesn't model (OPEN_LOCK, SKILL, SKINNING), by `effect:<id>`, as counted by the parser. */
  unmodeled: Array<[string, DropTally]>;
}

/** The skill locks of the nodes: Lock id → the profession it belongs to (the LockType of the config) and the skill it asks. */
export function lockBook(locks: ClientTable | undefined, cfg: ImportConfig['professions']): Map<number, { prof: 'mining' | 'herbalism'; skill: number }> {
  const out = new Map<number, { prof: 'mining' | 'herbalism'; skill: number }>();
  if (!locks) return out;
  const byType = new Map<number, 'mining' | 'herbalism'>();
  for (const id of ['mining', 'herbalism'] as const) {
    const t = cfg[id].lockType;
    if (t !== undefined) byType.set(t, id);
  }
  for (const r of locks.rows) {
    // A lock has up to 8 slots; a skill lock is of Type 2, its Index the LockType (2 Herbalism, 3 Mining), its Skill the value asked.
    const type = (r.Type ?? '').split(',');
    const index = (r.Index ?? '').split(',');
    const skill = (r.Skill ?? '').split(',');
    for (let i = 0; i < type.length; i++) {
      const prof = type[i] === '2' ? byType.get(Number(index[i])) : undefined;
      if (prof) {
        out.set(Number(r.ID), { prof, skill: Number(skill[i]) || 0 });
        break;
      }
    }
  }
  return out;
}

const EMPTY: ClientTable = { columns: [], rows: [] };

/**
 * The three professions and their twelve gathering spells. A learn spell with no trainer row, a trainer row for another
 * skill line (the Apprentice rows ask none), a gathering spell with no cast time, no icon or no spell_template row, or an icon missing from the client's
 * icons is an error naming it; all the reasons are thrown together.
 */
export function buildProfessions(input: {
  /** npc_trainer: entry, spell, spellcost, reqskill, reqskillvalue, reqlevel. */
  trainer: Cols;
  /** spell_template. */
  spells: Cols;
  cfg: ImportConfig['professions'];
  client: { spellMisc: ClientTable; castTimes: ClientTable; manifest: ClientTable; hasIcon: (name: string) => boolean };
}): { professions: ProfessionDef[]; spells: SpellDef[]; report: ProfessionsReport } {
  const { trainer: T, cfg, client } = input;
  const problems: string[] = [];
  const parser = new SpellParser(
    { spells: input.spells, chain: new Cols(undefined), bonus: new Cols(undefined), threat: new Cols(undefined), creatureSpells: new Cols(undefined) },
    { castTimes: client.castTimes, durations: EMPTY, ranges: EMPTY, radii: EMPTY, misc: client.spellMisc, manifest: client.manifest, enchantments: EMPTY },
  );
  const castBase = new Map(client.castTimes.rows.map((r) => [r.ID, Number(r.Base)]));
  /** A spell's cast time in ms from the client: SpellMisc's CastingTimeIndex (the base difficulty's row) → SpellCastTimes. */
  const castMsOf = (spell: number): number | undefined => {
    const rows = client.spellMisc.rows.filter((r) => r.SpellID === String(spell));
    const row = rows.find((r) => (r.DifficultyID ?? '0') === '0') ?? rows[0];
    return row ? castBase.get(row.CastingTimeIndex) : undefined;
  };
  const professions: ProfessionDef[] = [];
  const spells: SpellDef[] = [];
  const report: ProfessionsReport = { professions: [], disagreements: [], unmodeled: [] };
  for (const id of ['mining', 'herbalism', 'skinning'] as const) {
    const c = cfg[id];
    if (!c) {
      problems.push(`professions.${id}: missing from the config`);
      continue;
    }
    if (c.learn.length !== 4 || c.cast.length !== 4) {
      problems.push(`professions.${id}: expected 4 learn spells and 4 gathering spells (Apprentice to Artisan)`);
      continue;
    }
    if (!client.hasIcon(c.icon)) problems.push(`professions.${id}: the icon "${c.icon}" is not in the client's icons (local/client/icons)`);
    const ranks: ProfessionRankDef[] = [];
    const rankLines: ProfessionsReport['professions'][number]['ranks'] = [];
    c.learn.forEach((spell, k) => {
      const rows = T.rows.filter((r) => T.num(r, 'spell') === spell);
      if (!rows.length) {
        problems.push(`professions.${id}: no npc_trainer row teaches ${RANK_NAMES[k]} (spell ${spell})`);
        return;
      }
      // The Apprentice row asks no skill at all (reqskill 0); every other asks the profession's own skill line.
      const bad = rows.filter((r) => T.num(r, 'reqskill') !== c.skill && !(T.num(r, 'reqskill') === 0 && T.num(r, 'reqskillvalue') === 0));
      if (bad.length) {
        problems.push(`professions.${id}: ${RANK_NAMES[k]} (spell ${spell}) has ${bad.length} trainer rows whose reqskill is not the skill line ${c.skill} (${[...new Set(bad.map((r) => T.num(r, 'reqskill')))].join(', ')})`);
        return;
      }
      // Several trainers teach it: the commonest (price, requirement, level) set.
      const tally = new Map<string, { n: number; rank: ProfessionRankDef }>();
      for (const r of rows) {
        const rank: ProfessionRankDef = { spell, cost: T.num(r, 'spellcost'), reqSkill: T.num(r, 'reqskillvalue'), level: T.num(r, 'reqlevel') };
        const key = `${rank.cost}/${rank.reqSkill}/${rank.level}`;
        const t = tally.get(key) ?? { n: 0, rank };
        t.n++;
        tally.set(key, t);
      }
      const [best, ...others] = [...tally.values()].sort((a, b) => b.n - a.n || a.rank.cost - b.rank.cost);
      if (others.length) report.disagreements.push(`${id} ${RANK_NAMES[k]} (spell ${spell}): ${[best, ...others].map((t) => `${t.rank.cost} pc / skill ${t.rank.reqSkill} / level ${t.rank.level} in ${t.n} rows`).join('; ')}; taken: the first`);
      ranks.push(best.rank);
      rankLines.push({ ...best.rank, trainers: best.n });
    });
    const castMs: number[] = [];
    const casts: ProfessionsReport['professions'][number]['casts'] = [];
    c.cast.forEach((spell, k) => {
      const ms = castMsOf(spell);
      if (ms === undefined || !(ms > 0)) {
        problems.push(`professions.${id}: the gathering spell ${spell} (${RANK_NAMES[k]}) has no cast time in SpellMisc / SpellCastTimes`);
        return;
      }
      if (!parser.has(spell)) {
        problems.push(`professions.${id}: the gathering spell ${spell} (${RANK_NAMES[k]}) is not in spell_template`);
        return;
      }
      try {
        const def = parser.gathering(spell, k + 1, c.name);
        if (def.icon && !client.hasIcon(def.icon)) throw new Error(`the icon "${def.icon}" is not in the client's icons (local/client/icons)`);
        spells.push(def);
        casts.push({ spell, ms, icon: def.icon ?? '' });
      } catch (e) {
        problems.push(`professions.${id}: ${(e as Error).message}`);
        return;
      }
      castMs.push(ms);
    });
    if (ranks.length === 4 && castMs.length === 4) {
      professions.push({ id, name: c.name, skill: c.skill, icon: c.icon, ranks, castSpells: [...c.cast], castMs });
      report.professions.push({ id, name: c.name, skill: c.skill, ranks: rankLines, casts });
    }
  }
  if (problems.length) throw new Error(`The professions:\n${problems.map((p) => `  ${p}`).join('\n')}`);
  report.unmodeled = [...parser.dropped].sort((a, b) => b[1].n - a[1].n);
  return { professions, spells, report };
}
