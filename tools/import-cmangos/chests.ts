import type { ChestLock } from '../../src/content/types.ts';
import type { Table as ClientTable } from '../lib/item-icons.ts';
import type { Cols } from './cols.ts';

/*
 * The treasure chests (issue #545): the `type 3` game objects of the dump that hold loot for everyone, the ones a hero finds along the road (Solid Chest,
 * Battered Footlocker…), read once; where they stand is places.ts, as the nodes'. A chest is one the client's Lock table opens with the
 * « Treasure » lock type (6) and that is nothing more: no quest container (`data8`, the quest it belongs to), no trap (`data7`), no scripted event (`data6`),
 * no row of its loot kept for a quest, and more in it than quest items (a Ritual Candle is what a quest sends for, not a treasure). What the lock asks beyond that is kept as `ChestLock`: a Pick Lock skill (the lock
 * type 1) or a key item (the lock's key slots); the Open (5) slot every hero casts asks no skill, a skill on it is an error: the importer does not guess.
 */

/** The lock types of Lock.csv (LockType.csv) a chest's lock may hold. */
const LOCK_PICK = 1;
const LOCK_OPEN = 5;
const LOCK_TREASURE = 6;
/** Lock.csv's `Type` of a slot: a key item, or a skill (the slot's `Index` is then a LockType). */
const SLOT_KEY = 1;
const SLOT_SKILL = 2;

export interface ChestTemplate {
  entry: number;
  name: string;
  display: number;
  size: number;
  /** gameobject_loot_template entry. */
  loot: number;
  /** gameobject_template mingold and maxgold (copper); missing: it holds no coins. */
  coins?: [min: number, max: number];
  lock?: ChestLock;
}

/** What a Lock.csv row says: whether it is the treasure lock, and what it asks. Throws, for a treasure lock only, for a slot it does not know. */
export function readLock(row: Record<string, string>, id: number): { treasure: boolean; lock?: ChestLock } {
  const [type, index, skill] = [row.Type, row.Index, row.Skill].map((s) => (s ?? '').split(',').map(Number));
  const lock: ChestLock = {};
  const odd: string[] = [];
  let treasure = false;
  for (let i = 0; i < type.length; i++) {
    if (!type[i]) continue;
    if (type[i] === SLOT_KEY) {
      if (lock.key !== undefined) odd.push('two key items');
      lock.key = index[i];
    } else if (type[i] !== SLOT_SKILL) odd.push(`a slot of type ${type[i]}`);
    else if (index[i] === LOCK_TREASURE) treasure = true;
    else if (index[i] === LOCK_PICK) lock.pick = skill[i] || undefined;
    else if (index[i] === LOCK_OPEN) {
      if (skill[i]) odd.push(`an Open slot that asks the skill ${skill[i]}`);
    } else odd.push(`the lock type ${index[i]}`);
  }
  if (!treasure) return { treasure: false };
  if (odd.length) throw new Error(`Lock ${id}, a treasure lock, has ${odd.join(' and ')}: a chest's lock is not read that way`);
  return { treasure, ...(lock.pick !== undefined || lock.key !== undefined ? { lock } : {}) };
}

/**
 * The chest templates of the dump by entry. `skip` hears what was left out and why (the importer's report).
 * `got`: gameobject_template; `glt`: gameobject_loot_template; `locks`: Lock.csv; `nameOf`: the object's English name; `questItem`: an item of the Quest class, or that starts a quest.
 */
export function chestTemplates(got: Cols, glt: Cols, locks: ClientTable, nameOf: (entry: number) => string, questItem: (item: number) => boolean, skip: (why: string) => void): Map<number, ChestTemplate> {
  const lockRows = new Map(locks.rows.map((r) => [Number(r.ID), r] as const));
  const treasure = new Set<number>();
  const forQuest = new Set<number>();
  for (const r of glt.rows) {
    if (glt.num(r, 'ChanceOrQuestChance') < 0) forQuest.add(glt.num(r, 'entry'));
    else if (glt.num(r, 'mincountOrRef') < 0 || !questItem(glt.num(r, 'item'))) treasure.add(glt.num(r, 'entry'));
  }
  const out = new Map<number, ChestTemplate>();
  for (const r of got.rows) {
    if (got.num(r, 'type') !== 3) continue;
    const row = lockRows.get(got.num(r, 'data0'));
    const read = row ? readLock(row, got.num(r, 'data0')) : null;
    if (!read?.treasure) continue;
    const entry = got.num(r, 'entry');
    if (got.num(r, 'data8')) {
      skip('treasure-locked objects that belong to a quest (a quest container), left out');
      continue;
    }
    if (got.num(r, 'data7') || got.num(r, 'data6')) {
      skip('treasure-locked objects with a trap or a scripted event, left out');
      continue;
    }
    const loot = got.num(r, 'data1');
    const display = got.num(r, 'displayId');
    if (loot <= 0 || display <= 0 || forQuest.has(loot) || !treasure.has(loot)) {
      skip('treasure-locked objects with no model, a quest row in their loot or quest items only, left out');
      continue;
    }
    const [min, max] = [got.num(r, 'mingold'), got.num(r, 'maxgold')];
    out.set(entry, { entry, name: (nameOf(entry) || got.str(r, 'name')).trim(), display, size: got.num(r, 'size') > 0 ? got.num(r, 'size') : 1, loot, ...(max > 0 ? { coins: [Math.min(min, max), max] } : {}), ...(read.lock ? { lock: read.lock } : {}) });
  }
  return out;
}
