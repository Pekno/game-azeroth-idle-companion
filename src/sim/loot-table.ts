import { enOf } from '../content/names.ts';
import type { Content, LootRow } from '../content/types.ts';
import type { Rng } from './rng.ts';
import { isCosmetic } from './items.ts';
import type { Item } from './types.ts';

/*
 * Loot tables with the CMaNGOS semantics, so imported drop rates mean what they meant there:
 * - rows outside groups roll one by one, each with its own chance;
 * - a group yields at most one row: explicit chances are tried in order on one roll in [0, 100),
 *   and if none hits, one of the 0-chance rows is picked evenly (an item already in the corpse's loot is
 *   passed over half the time, and the pick goes on among the others);
 * - a reference rolls its chance once, then runs the referenced table `times` times
 *   (only one of its groups when `group` is set);
 * - quest rows (Classic's « quest items ») take their chance and drop only for a roll that says the item is wanted: the hero holds
 *   a quest that still needs it (`wants`, sim/quest-items.ts wantsQuestItem); no `wants`, they drop nothing;
 * - a row with a condition (`cond`, #168) is passed over BEFORE its chance roll when the looter doesn't meet it, so it draws nothing
 *   (LootTemplate::Process: a reference row too). In a group, the explicit-chance pass skips it before `chance -= its chance` (its share of
 *   the interval vanishes, it doesn't go to the others) and the equal-chance pass checks the soft dedupe first, then the condition, and
 *   the pick goes on among the rest (LootGroup::Roll). A row with no condition costs exactly the draws it always did;
 * - Unique (`Item.unique`, the template's maxcount) is not checked while the table rolls, as CMaNGOS doesn't (pickup refuses it): the
 *   roll's drops are cut afterwards to what the looter can still hold (bag, worn, and what the roll already gave), in the order they came.
 */

export interface Drop {
  /** Item template id. */
  id: string;
  count: number;
}

/** References nest at most this deep (the validator also rejects cycles). */
const MAX_DEPTH = 8;

const hits = (rng: Rng, chance: number): boolean => chance >= 100 || rng.chance(chance / 100);

/** Which quest items a roll drops: asked with the item and what this roll already holds of it. */
export type Wants = (item: string, pending: number) => boolean;

/**
 * Whom a roll is for (#168; sim/loot-conditions.ts heroLooter builds the hero's): the quest items their quest in hand still needs,
 * the loot conditions they meet, and what they hold of an item, for its Unique count. No looter (a preview, the tests' bare rolls):
 * quest rows and conditioned rows drop nothing, and no Unique count applies. A looter with no `meets` meets no condition.
 */
export interface Looter {
  wants?: Wants;
  /** Whether the looter meets a condition (a key of the world's `conditions`): a row that says no is passed over before its roll. Missing: never. */
  meets?: (cond: string) => boolean;
  /** How many of an item the looter holds (bag and worn, and what an earlier roll of the same fight dropped): a drop that would take them past its `unique` count is cut. Missing: no count applies. */
  holds?: (item: string) => number;
  /**
   * A drop was cut to what the looter can still hold (Unique): `cut` copies stay on the corpse, `item` the world's template id. Called
   * once per drop cut, in the order of the roll, after the roll (no random draw is taken for it); the looter says its line (heroLooter:
   * one per item and fight). Missing: the copies are cut without a word.
   */
  onFull?: (item: string, cut: number) => void;
}

const meetsRow = (row: LootRow, looter?: Looter): boolean => !row.cond || !!looter?.meets?.(row.cond);

function add(rng: Rng, row: LootRow, out: Drop[], looter?: Looter): void {
  if (!row.item) return;
  if (row.quest && !looter?.wants?.(row.item, out.reduce((s, d) => s + (d.id === row.item ? d.count : 0), 0))) return;
  const min = row.min ?? 1;
  const max = Math.max(min, row.max ?? min);
  out.push({ id: row.item, count: min + (max > min ? rng.int(max - min + 1) : 0) });
}

function rollGroup(rng: Rng, rows: readonly LootRow[], out: Drop[], looter?: Looter): void {
  let won: LootRow | undefined;
  if (rows.some((r) => r.chance > 0)) {
    let roll = rng.next() * 100;
    for (const r of rows) {
      if (r.chance <= 0) continue;
      // LootGroup::Roll: a row the looter fails is skipped before its chance is taken off the roll.
      if (!meetsRow(r, looter)) continue;
      roll -= r.chance;
      if (r.chance >= 100 || roll < 0) {
        won = r;
        break;
      }
    }
  }
  if (!won) {
    // CMaNGOS's soft dedupe (LootGroup::Roll): an equal-chanced item already in the corpse's loot is passed over
    // half the time, and the draw goes on among the rest.
    const even = rows.filter((r) => r.chance <= 0);
    while (even.length) {
      const k = rng.int(even.length);
      const row = even[k];
      if (row.item && out.some((d) => d.id === row.item) && rng.chance(0.5)) {
        even.splice(k, 1);
        continue;
      }
      // The condition comes after the dedupe's draw, then the pick: a row the looter fails is passed over and the draw goes on.
      if (!meetsRow(row, looter)) {
        even.splice(k, 1);
        continue;
      }
      won = row;
      break;
    }
  }
  if (won) add(rng, won, out, looter);
}

function run(rng: Rng, content: Content, id: string, out: Drop[], depth: number, group?: number, looter?: Looter): void {
  const t = content.lootTables[id];
  if (!t || depth > MAX_DEPTH) return;
  if (group) {
    const g = t.groups?.[group - 1];
    if (g) rollGroup(rng, g, out, looter);
    return;
  }
  for (const row of t.rows ?? []) {
    // LootTemplate::Process: a row (a reference too) the looter fails is skipped before its chance is rolled.
    if (!meetsRow(row, looter)) continue;
    if (!hits(rng, row.chance)) continue;
    if (row.ref) for (let k = 0; k < (row.times ?? 1); k++) run(rng, content, row.ref, out, depth + 1, row.group, looter);
    else add(rng, row, out, looter);
  }
  for (const g of t.groups ?? []) rollGroup(rng, g, out, looter);
}

/**
 * Unique (#168): the roll's drops, in order, cut to what the looter can still hold of each item with a `unique` count: the count less what
 * `looter.holds` says and what the drops before already give. A drop cut to nothing leaves the list, a stack to what fits; `onFull` says
 * each cut. A table with no Unique item, or a looter with no `holds`, returns the list as it was.
 */
function capUnique(content: Content, drops: Drop[], looter?: Looter): Drop[] {
  const holds = looter?.holds;
  if (!holds || !drops.some((d) => content.items[d.id]?.unique)) return drops;
  const given = new Map<string, number>();
  const out: Drop[] = [];
  for (const d of drops) {
    const limit = content.items[d.id]?.unique;
    if (!limit) {
      out.push(d);
      continue;
    }
    const room = Math.max(0, limit - holds(d.id) - (given.get(d.id) ?? 0));
    const count = Math.min(d.count, room);
    if (count < d.count) looter?.onFull?.(d.id, d.count - count);
    if (count <= 0) continue;
    given.set(d.id, (given.get(d.id) ?? 0) + count);
    out.push(count === d.count ? d : { id: d.id, count });
  }
  return out;
}

/**
 * What one kill drops from a table, for a looter (`looter.wants`: the quest items the hero's quest in hand still needs; `meets`: the
 * conditions of the rows; `holds` and `onFull`: Unique, played on the drops once rolled).
 */
export function rollLoot(rng: Rng, content: Content, tableId: string, looter?: Looter): Drop[] {
  const out: Drop[] = [];
  run(rng, content, tableId, out, 0, undefined, looter);
  return capUnique(content, out, looter);
}

/**
 * The pace's extra gear from one kill (CONFIG.scale.loot): `share` − 1 more rolls of the table (the integer part, and the rest
 * as a chance), of which only the gear above gray is kept. The table itself and its other rows (grays, trade goods, quest
 * items) aren't touched, and at a share of 1 or less the stream isn't drawn at all.
 */
export function rollGear(rng: Rng, content: Content, tableId: string, share: number, looter?: Looter): Drop[] {
  const extra = share - 1;
  if (extra <= 0) return [];
  const whole = Math.floor(extra);
  const rolls = whole + (extra > whole && rng.chance(extra - whole) ? 1 : 0);
  const out: Drop[] = [];
  for (let k = 0; k < rolls; k++) {
    for (const d of rollLoot(rng, content, tableId, looter)) {
      const it = content.items[d.id];
      if (it?.slot && !isCosmetic(it) && it.quality !== 'gray') out.push(d);
    }
  }
  return out;
}

/**
 * A dropped item, from its template (a copy the game can own). With an Rng, a template with random suffixes (« of the Monkey »)
 * rolls one by weight (one draw of that stream): its name follows the item's, its stats and effects are added. Without one
 * (a preview) the template stays unrolled. The instance never carries the suffixes.
 */
export function instantiate(content: Content, id: string, rng?: Rng): Item | null {
  const t = content.items[id];
  if (!t) return null;
  const { suffixPool, en: _en, ...rest } = JSON.parse(JSON.stringify(t)) as Item;
  const it: Item = { ...rest, id };
  if (rng && suffixPool) {
    const pool = content.suffixPools[suffixPool];
    const [sid] = rng.weighted(pool, (x) => x[1]);
    const s = content.suffixes[sid];
    it.name = `${it.name} ${s.name}`;
    it.suffix = sid;
    it.stats = [...it.stats];
    for (const b of s.stats) {
      const at = it.stats.find((x) => x.stat === b.stat);
      if (at) at.v += b.v;
      else it.stats.push({ ...b });
    }
    if (s.effects?.length) it.effects = [...(it.effects ?? []), ...s.effects];
  } else if (suffixPool) it.suffixPool = suffixPool;
  return it;
}

/** A saved item's name in the game's language: its template's, with the suffix it rolled (a save from before `suffix` holds the English name alone, and the suffix is read from it). */
export function savedName(content: Content, it: Item, t: Item): string {
  if (!t.suffixPool) return t.name;
  const sid = it.suffix ?? content.suffixPools[t.suffixPool]?.find(([id]) => it.name === `${enOf(t)} ${enOf(content.suffixes[id])}`)?.[0];
  const s = sid === undefined ? undefined : content.suffixes[sid];
  return s ? `${t.name} ${s.name}` : it.suffixPool || it.name === enOf(t) ? t.name : it.name;
}

/* ---------- expectations (tests, import report, balance) ---------- */

const avgCountOf = (r: LootRow) => ((r.min ?? 1) + Math.max(r.min ?? 1, r.max ?? r.min ?? 1)) / 2;

function addTo(into: Map<string, number>, from: Map<string, number>, k: number): void {
  for (const [id, n] of from) into.set(id, (into.get(id) ?? 0) + n * k);
}

/** Probability of each row of a group, with the same order and tie rules as the roll. */
export function groupOdds(rows: readonly LootRow[]): number[] {
  let left = 1;
  const odds = rows.map((r) => {
    if (r.chance <= 0) return 0;
    const p = r.chance >= 100 ? left : Math.min(left, r.chance / 100);
    left -= p;
    return p;
  });
  const even = rows.filter((r) => r.chance <= 0).length;
  return rows.map((r, i) => (r.chance <= 0 ? left / even : odds[i]));
}

/**
 * Expected count of each item template per kill. Exact, from the table structure, but for the soft dedupe of the
 * equal-chanced rows (it only matters for a reference run several times, as on a raid boss). With `once`, the items it says
 * yes to count once per drop, whatever their stack (a stack of throwing axes is one item to roll for).
 */
export function expectedDrops(content: Content, tableId: string, once?: (item: string) => boolean): Map<string, number> {
  const avgCount = (r: LootRow) => (r.item && once?.(r.item) ? 1 : avgCountOf(r));
  const memo = new Map<string, Map<string, number>>();
  const table = (id: string, group: number | undefined, depth: number): Map<string, number> => {
    const key = `${id}#${group ?? 0}`;
    const known = memo.get(key);
    if (known) return known;
    const out = new Map<string, number>();
    const t = content.lootTables[id];
    if (t && depth <= MAX_DEPTH) {
      const groups = group ? [t.groups?.[group - 1] ?? []] : (t.groups ?? []);
      if (!group) {
        for (const r of t.rows ?? []) {
          const p = Math.min(1, r.chance / 100);
          if (r.ref) addTo(out, table(r.ref, r.group, depth + 1), p * (r.times ?? 1));
          else if (r.item && !r.quest) out.set(r.item, (out.get(r.item) ?? 0) + p * avgCount(r));
        }
      }
      for (const g of groups) {
        groupOdds(g).forEach((p, i) => {
          const r = g[i];
          if (r.item && !r.quest) out.set(r.item, (out.get(r.item) ?? 0) + p * avgCount(r));
        });
      }
    }
    memo.set(key, out);
    return out;
  };
  return table(tableId, undefined, 0);
}
