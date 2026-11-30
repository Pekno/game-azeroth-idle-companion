import type { LootCond, LootRow, LootTable, World } from '../../src/content/types.ts';
import { Cols } from './cols.ts';

/*
 * The dump's loot conditions (the `conditions` table, a row's `condition_id`) folded into the world's `LootCond` trees (#168,
 * `docs/design/decisions/loot-and-gear.md`). Pure: `CondFolder` is given the raw table and what the world holds, and returns for each
 * condition entry a tree, or a constant (the world settled it). Two environments fold the same table: the static one (what holds
 * whatever the world keeps: used before the loot rows are converted, so a row that can never drop adds no item and no quest asks
 * for it) and the final one (the world's items, kept quests and zones: used once they are known).
 *
 * A row's condition is the leaf's result, reversed when `flags & 1` (CONDITION_FLAG_REVERSE_RESULT); an AND (-1) / OR (-2) takes
 * the non-zero value1..value4 as condition entries, a NOT (-3) value1. The leaves:
 *   6  TEAM            469 Alliance, 67 Horde                        → { side }
 *   7  SKILL           value1 SkillLine, value2 minimum              → { skill, min }, a skill line the game has no profession for is never met
 *   2  ITEM, 23 ITEM_WITH_BANK (≥ value2), 16 NOITEM, 24 NOITEM_WITH_BANK (< value2) → { holds, count } (the sim has no bank)
 *   10 AD_COMMISSION_AURA                                            → { wears } one of the items whose equip spell gives the aura (the aura is the worn item's: #34; #168 first played it as held)
 *   8 QUESTREWARDED, 9 QUESTTAKEN, 22 QUEST_NONE (not taken, not rewarded) → { quest, state }; a quest the world doesn't keep is never taken or rewarded
 *   4  AREAID          value1 area, value2 0 in / 1 not in           → { zone } (a zone's own area id); any other area is never met
 *   every other type (a player aura, an instance script, a PvP rank, a holiday inside a compound…): never met (the owner: « never drop »).
 */

/** One row of the dump's `conditions`. */
export interface RawCond {
  type: number;
  v: [number, number, number, number];
  flags: number;
}

/** A folded condition: a tree, or what the world settled. */
export type Folded = LootCond | boolean;

/** What the fold asks of the world. */
export interface FoldEnv {
  /** Whether the world has this item (`holds` of an item it lacks is never met). */
  hasItem: (entry: number) => boolean;
  /** Whether the world keeps this quest (one it lacks is never taken and never rewarded). */
  hasQuest: (entry: number) => boolean;
  /** The world zone an AREAID is (`zone:<id>`), null when it is none. */
  zoneOfArea: (area: number) => string | null;
  /** SkillLine → the game's profession id (a gathering ProfessionId or a CraftId). */
  skills: ReadonlyMap<number, string>;
  /** The items whose equip spell gives an Argent Dawn Commission aura, by entry. */
  commission: readonly number[];
}

/** The leaf kinds a row's condition is made of (the raw tree, whatever it folds to), for the report. */
const KIND: Record<number, string> = { 6: 'side', 7: 'skill', 2: 'item', 23: 'item', 16: 'item', 24: 'item', 10: 'commission', 8: 'quest', 9: 'quest', 22: 'quest', 4: 'area' };
/** The names of the leaf types the fold never meets, for the report's reasons. */
const NEVER: Record<number, string> = { 1: 'a player or target aura', 3: 'a spell known', 5: 'a reputation rank', 11: 'a PvP rank', 12: 'a holiday or world event', 18: 'an instance script', 26: 'a holiday' };

/** The items whose worn aura is the Argent Dawn Commission's (CONDITION_AD_COMMISSION_AURA, read as `wears`: Argent Dawn Commission, Seal of the Dawn, Rune of the Dawn, Champion of the Dawn ×2). */
export const COMMISSION_AURAS = [17670, 23930, 24198, 29112, 29113] as const;

/** The dump's conditions by entry. */
export function readConditions(t: Cols): Map<number, RawCond> {
  const out = new Map<number, RawCond>();
  for (const r of t.rows) out.set(t.num(r, 'condition_entry'), { type: t.num(r, 'type'), v: [1, 2, 3, 4].map((k) => t.num(r, `value${k}`)) as RawCond['v'], flags: t.num(r, 'flags') });
  return out;
}

/** The `all` of its parts: the settled ones folded away, nested alls flattened. */
function and(parts: Folded[]): Folded {
  const out: LootCond[] = [];
  for (const p of parts) {
    if (p === false) return false;
    if (p === true) continue;
    if ('all' in p) out.push(...p.all);
    else out.push(p);
  }
  return out.length === 0 ? true : out.length === 1 ? out[0] : { all: out };
}
function or(parts: Folded[]): Folded {
  const out: LootCond[] = [];
  for (const p of parts) {
    if (p === true) return true;
    if (p === false) continue;
    if ('any' in p) out.push(...p.any);
    else out.push(p);
  }
  return out.length === 0 ? false : out.length === 1 ? out[0] : { any: out };
}
function not(p: Folded): Folded {
  if (typeof p === 'boolean') return !p;
  if ('not' in p) return p.not;
  return { not: p };
}

/** What a fold of one entry found: the folded condition, and why its constants are what they are. */
export interface FoldResult {
  folded: Folded;
  /** The reasons the entry's settled-false leaves are never met (sorted, each once), for the report. */
  never: string[];
}

export class CondFolder {
  private memo = new Map<number, FoldResult>();
  private kinds = new Map<number, string>();
  /** The QUESTTAKEN leaves with a value2 (what CMaNGOS reads as an option: it is read as taken either way), once each. */
  readonly takenWithValue2 = new Set<number>();
  private conds: ReadonlyMap<number, RawCond>;
  private env: FoldEnv;
  constructor(conds: ReadonlyMap<number, RawCond>, env: FoldEnv) {
    this.conds = conds;
    this.env = env;
  }

  /** Whether the dump has this condition. */
  has(entry: number): boolean {
    return this.conds.has(entry);
  }

  fold(entry: number): FoldResult {
    const had = this.memo.get(entry);
    if (had) return had;
    const never = new Set<string>();
    const folded = this.node(entry, never, 0);
    const out = { folded, never: [...never].sort() };
    this.memo.set(entry, out);
    return out;
  }

  /** The kinds of the leaves of the entry's raw tree: « side », « skill », « item+quest »… (the report's grouping, whatever the fold made of it). */
  kind(entry: number): string {
    const had = this.kinds.get(entry);
    if (had !== undefined) return had;
    const set = new Set<string>();
    const walk = (e: number, depth: number): void => {
      const c = this.conds.get(e);
      if (!c || depth > 8) return;
      if (c.type < 0) {
        if (c.type === -3) walk(c.v[0], depth + 1);
        else for (const v of c.v) if (v) walk(v, depth + 1);
      } else set.add(KIND[c.type] ?? 'other');
    };
    walk(entry, 0);
    const out = [...set].sort().join('+') || 'other';
    this.kinds.set(entry, out);
    return out;
  }

  private node(entry: number, never: Set<string>, depth: number): Folded {
    const c = this.conds.get(entry);
    if (!c) throw new Error(`loot condition ${entry} is not in the dump's conditions`);
    if (depth > 8) throw new Error(`loot condition ${entry} nests more than 8 levels`);
    const r = this.leaf(c, never, depth);
    return c.flags & 1 ? not(r) : r;
  }

  private leaf(c: RawCond, never: Set<string>, depth: number): Folded {
    const [a, b] = c.v;
    switch (c.type) {
      case -1:
        return and(c.v.filter((v) => v).map((v) => this.node(v, never, depth + 1)));
      case -2:
        return or(c.v.filter((v) => v).map((v) => this.node(v, never, depth + 1)));
      case -3:
        return not(this.node(a, never, depth + 1));
      case 6:
        if (a === 469) return { side: 'alliance' };
        if (a === 67) return { side: 'horde' };
        never.add(`a team of faction ${a}`);
        return false;
      case 7: {
        const skill = this.env.skills.get(a);
        if (skill === undefined) {
          never.add(`skill line ${a}, no profession of the game`);
          return false;
        }
        return { skill, min: Math.max(1, b) };
      }
      case 2:
      case 23:
        return this.holds(a, b, never);
      case 16:
      case 24:
        return not(this.holds(a, b, never));
      case 10: {
        const held = this.env.commission.filter((e) => this.env.hasItem(e));
        if (!held.length) {
          never.add('an Argent Dawn Commission the world has no item for');
          return false;
        }
        return or(held.map((e) => ({ wears: `item:${e}` })));
      }
      case 8:
      case 9:
      case 22: {
        const kept = this.env.hasQuest(a);
        if (c.type === 9 && b !== 0) this.takenWithValue2.add(a);
        if (c.type === 22) return kept ? { quest: `quest:${a}`, state: 'none' } : true;
        if (!kept) {
          never.add(`quest ${a} the world doesn't keep`);
          return false;
        }
        return { quest: `quest:${a}`, state: c.type === 8 ? 'rewarded' : 'taken' };
      }
      case 4: {
        const zone = this.env.zoneOfArea(a);
        if (zone === null) {
          never.add(`area ${a}, no zone of the world`);
          return false;
        }
        return b === 0 ? { zone } : { not: { zone } };
      }
      default:
        never.add(NEVER[c.type] ?? `condition type ${c.type}`);
        return false;
    }
  }

  private holds(item: number, count: number, never: Set<string>): Folded {
    if (count <= 0) return true;
    if (!this.env.hasItem(item)) {
      never.add(`item ${item} the world doesn't have`);
      return false;
    }
    return { holds: `item:${item}`, count };
  }
}

/** The static environment: every item and quest is taken as there, so a constant `false` is false whatever the world keeps. */
export function staticEnv(skills: ReadonlyMap<number, string>, zones: ReadonlySet<number>, commission: readonly number[]): FoldEnv {
  return { hasItem: () => true, hasQuest: () => true, zoneOfArea: (a) => (zones.has(a) ? `zone:${a}` : null), skills, commission };
}

/**
 * Every item of the dump whose equip spell (spellid_1..5, spelltrigger 1) is one of the commission auras: the Argent Dawn Commission and
 * its three successors (12846, 13209, 19812, 23206, 23207).
 */
export function commissionItems(it: Cols): number[] {
  const out: number[] = [];
  for (const r of it.rows) {
    for (let k = 1; k <= 5; k++) {
      if (it.num(r, `spelltrigger_${k}`) === 1 && (COMMISSION_AURAS as readonly number[]).includes(it.num(r, `spellid_${k}`))) {
        out.push(it.num(r, 'entry'));
        break;
      }
    }
  }
  return out.sort((x, y) => x - y);
}

/** What the importer's report says about the conditions. */
export interface ConditionsReport {
  /** Rows carrying a condition, as the converter met them: seasonal (12, 26) ones left out as before, never met whatever the world holds (left out at once), the rest. */
  rows: number;
  seasonal: number;
  /** Rows left out when they were converted, by reason (never met whatever the world keeps). */
  early: Record<string, number>;
  /** The rest after the world's items and quests were known: left out (reason), folded always true (no condition left), kept with a condition (by kind). */
  late: Record<string, number>;
  alwaysTrue: number;
  kept: Record<string, number>;
  /** Distinct conditions in the world, and how deep and wide the biggest tree is. */
  conditions: number;
  /** QUESTTAKEN leaves with a value2 ≠ 0 (read as taken, whatever value2 says), distinct quests. */
  takenWithValue2: number;
  /** Why each item lost its rows (the conditions' reasons), by item. */
  why: Record<string, string>;
  /** Items some row dropped before the pass that no row drops now, and whether something else still mentions them (a quest gives, asks or rewards it, a recipe, a set…: they stay). */
  lost: Array<{ id: string; name: string; kept: boolean }>;
  /** The lost items nothing mentions: they left the world. */
  removed: Array<{ id: string; name: string }>;
  /** Kept quests asking to loot or gather an item no remaining row drops from the mobs and objects listed (none once the build is stable). */
  undroppable: Array<{ quest: string; name: string; item: string }>;
  /** Quests the planner left out because their loot goal cannot drop (the rounds before: each one's item and what blocks it). */
  blocked: Array<{ quest: string; name: string; item: string; why: string }>;
  /** How many times the world was built to settle them (1: nothing was blocked). */
  rounds: number;
}

/** The items a table can give, references followed (rows and groups). */
export function tableItems(lootTables: Record<string, LootTable>): (id: string) => Set<string> {
  const memo = new Map<string, Set<string>>();
  const reach = (id: string, seen: Set<string>): Set<string> => {
    const had = memo.get(id);
    if (had) return had;
    const out = new Set<string>();
    if (seen.has(id)) return out;
    seen.add(id);
    const t = lootTables[id];
    for (const r of [...(t?.rows ?? []), ...(t?.groups ?? []).flat()]) {
      if (r.item) out.add(r.item);
      else if (r.ref) for (const x of reach(r.ref, seen)) out.add(x);
    }
    seen.delete(id);
    memo.set(id, out);
    return out;
  };
  return (id) => reach(id, new Set());
}

/** The kept quests whose loot or gather goal names an item that no mob (or object) of the goal drops any more. */
export function undroppableGoals(world: Pick<World, 'zones' | 'lootTables' | 'objects'>): ConditionsReport['undroppable'] {
  const items = tableItems(world.lootTables);
  const out: ConditionsReport['undroppable'] = [];
  for (const z of world.zones) {
    const loot = new Map<string, string>([...z.mobs, ...(z.questMobs ?? [])].map((m) => [m.id, m.loot]));
    for (const q of z.quests) {
      for (const g of q.goals ?? []) {
        if (g.kind === 'loot') {
          if (!g.from.some((f) => items(loot.get(f.mob) ?? 'empty').has(g.item))) out.push({ quest: q.id ?? q.name, name: q.name, item: g.item });
        } else if (g.kind === 'gather') {
          if (!g.from.some((f) => items(world.objects[f.object]?.loot ?? 'empty').has(g.item))) out.push({ quest: q.id ?? q.name, name: q.name, item: g.item });
        }
      }
    }
  }
  return out;
}

/** The report before the build has counted anything. */
export function emptyConditions(): ConditionsReport {
  return { rows: 0, seasonal: 0, early: {}, late: {}, alwaysTrue: 0, kept: {}, conditions: 0, takenWithValue2: 0, why: {}, lost: [], removed: [], undroppable: [], blocked: [], rounds: 1 };
}

/** Every item some row of the tables drops (plain rows and groups). */
export function rowItems(lootTables: Record<string, LootTable>): Set<string> {
  const out = new Set<string>();
  for (const t of Object.values(lootTables)) for (const r of [...(t.rows ?? []), ...(t.groups ?? []).flat()]) if (r.item) out.add(r.item);
  return out;
}

/**
 * The pass at the end of the build, once the world's items and kept quests are known (`folder` is made with them): each row that
 * carries a `cond: 'cond:<entry>'` is folded. Always true: the row loses its `cond`. Always false: the row is left out (its reason is
 * counted, and kept per item in `report.why`). Otherwise it keeps its `cond` and the tree goes into the returned `conditions`, only the
 * ones kept rows use. It can run again when the world's items changed (a row already settled stays settled: what the world settles
 * only ever turns a condition false, or leaves it a tree), and `kept` and `conditions` then count what is left.
 */
export function settleRows(lootTables: Record<string, LootTable>, folder: CondFolder, report: ConditionsReport): Record<string, LootCond> {
  const conditions: Record<string, LootCond> = {};
  report.kept = {};
  /** true: keep the row. */
  const settle = (r: LootRow): boolean => {
    if (!r.cond) return true;
    const entry = Number(r.cond.slice('cond:'.length));
    const { folded, never } = folder.fold(entry);
    if (folded === true) {
      delete r.cond;
      report.alwaysTrue++;
      return true;
    }
    if (folded === false) {
      const why = never.join(', ') || 'settled false by the world';
      report.late[why] = (report.late[why] ?? 0) + 1;
      if (r.item) report.why[r.item] = [...new Set([...(report.why[r.item]?.split('; ') ?? []), why])].join('; ');
      return false;
    }
    conditions[r.cond] = folded;
    const kind = folder.kind(entry);
    report.kept[kind] = (report.kept[kind] ?? 0) + 1;
    return true;
  };
  for (const t of Object.values(lootTables)) {
    if (t.rows) {
      t.rows = t.rows.filter(settle);
      if (!t.rows.length) delete t.rows;
    }
    if (t.groups) {
      t.groups = t.groups.map((g) => g.filter(settle));
      if (t.groups.every((g) => !g.length)) delete t.groups;
    }
  }
  report.conditions = Object.keys(conditions).length;
  return conditions;
}

/**
 * Which of the `candidates` (items) nothing in the world mentions any more: `sections` is every part of the world but its items and its
 * conditions, read for the quoted id (a loot row, a quest's reward, give or goal, an outfit, a set, a recipe, a vendor's goods, a turn-in…).
 * Items hold no reference to one another (checked on the world: none does).
 */
export function unreferenced(candidates: Iterable<string>, sections: unknown): string[] {
  const text = JSON.stringify(sections);
  return [...candidates].filter((id) => !text.includes(`"${id}"`)).sort();
}
