import type { Content, DropSource, DungeonDef, ItemSetDef, LootTable, SetPiece } from '../../src/content/types.ts';
import { expectedDrops } from '../../src/sim/loot-table.ts';
import type { ClassId, Item } from '../../src/sim/types.ts';
import { SLOTS } from '../../src/sim/types.ts';
import type { ImportConfig } from './config.ts';

/*
 * Item sets (item_template.ItemSet) → the world's `sets`, with where each piece drops. Pure: build.ts hands this the
 * sets' pieces, the dungeons and their loot tables, and the items.
 *
 * - Sources: a reverse index item → the dungeons' bosses and packs whose table reaches it (references included), with
 *   the expected count a kill drops (expectedDrops, each drop counted once: a boss's table once, a pack's kinds n times each, summed in one source). Raids aside: not played.
 * - Kept: a set one of whose pieces drops in a dungeon; its other pieces come along, with no source.
 * - Name: the client names the sets, the dump doesn't. The words its pieces' names share at the start (« Wildheart
 *   Cowl », « Wildheart Boots » → Wildheart), else at the end after « of » (« Helm of Valor » → Valor), a possessive
 *   's dropped (« Beaststalker's Cap » → Beaststalker).
 * - Classes: the config's `setClasses` (the classes' Dungeon Sets carry no class mask in the dump), else the classes
 *   that can use every piece. A set the config pins is a sensible Need for its classes only: its pieces' `use` keeps
 *   them (a rogue doesn't Need the druid's leather), when that leaves anyone.
 */

/** A kept set, for the report. */
export interface SetReport {
  id: string;
  name: string;
  cls: ClassId[];
  pieces: number;
  /** Pieces that drop in a dungeon. */
  sourced: number;
  /** Dungeon ids and how many of its pieces each drops. */
  dungeons: Array<[string, number]>;
}

/** Where each wanted item drops in the dungeons: per boss and pack (by index), the expected count per kill. */
export function dropIndex(dungeons: readonly DungeonDef[], lootTables: Record<string, LootTable>, wanted: ReadonlySet<string>): Map<string, DropSource[]> {
  const content = { lootTables } as unknown as Content;
  const memo = new Map<string, Map<string, number>>();
  const drops = (table: string) => {
    let m = memo.get(table);
    if (!m) memo.set(table, (m = expectedDrops(content, table, () => true)));
    return m;
  };
  const out = new Map<string, DropSource[]>();
  // A source's tables, each rolled `n` times a kill: a boss's once, a pack's kinds once per monster, summed.
  const add = (d: DungeonDef, tables: ReadonlyArray<{ loot: string; n: number }>, src: Pick<DropSource, 'boss' | 'pack'>) => {
    const sum = new Map<string, number>();
    for (const t of tables) for (const [id, n] of drops(t.loot)) if (wanted.has(id)) sum.set(id, (sum.get(id) ?? 0) + n * t.n);
    for (const [id, n] of sum) {
      if (n <= 0) continue;
      const list = out.get(id) ?? [];
      list.push({ dungeon: d.id, ...src, chance: Math.round(n * 1e6) / 1e6 || 1e-6 });
      out.set(id, list);
    }
  };
  for (const d of dungeons) {
    d.bosses.forEach((b, k) => add(d, [{ loot: b.loot, n: 1 }], { boss: k }));
    (d.packs ?? []).forEach((p, k) => add(d, p.mobs, { pack: k }));
  }
  // The likeliest per kill first.
  for (const list of out.values()) list.sort((a, b) => b.chance - a.chance);
  return out;
}

/** Words that join a set's name to its pieces' (« Helm of Valor »), left off its front. */
const JOINS = new Set(['of', 'de', 'du', 'des', 'd’', "d'"]);

/** The name a set's pieces share: their first words, else their last ones (after « of »), a possessive's 's dropped. */
export function setName(names: readonly string[]): string {
  const words = names.map((n) => n.trim().split(/\s+/));
  if (words.length < 2) return names[0]?.trim() ?? '';
  const common = (lists: string[][]) => {
    const out: string[] = [];
    for (let i = 0; i < Math.min(...lists.map((l) => l.length)); i++) {
      const w = lists[0][i];
      if (!lists.every((l) => l[i] === w)) break;
      out.push(w);
    }
    return out;
  };
  let name = common(words);
  // A whole name shared is no name of its own (two pieces called alike): keep its first word only.
  if (name.length && words.every((w) => w.length === name.length)) name = name.slice(0, 1);
  if (!name.length) {
    name = common(words.map((w) => [...w].reverse())).reverse();
    while (name.length > 1 && JOINS.has(name[0].toLowerCase())) name.shift();
  }
  const text = name.join(' ').replace(/['’]s$/i, '');
  return text || names[0].trim();
}

/**
 * The kept sets: those one of whose pieces drops in a dungeon (`where`), every piece with its sources (none for one
 * that drops nowhere), the pieces in the doll's order; their classes from the config, else from the pieces' `use`.
 */
export function buildSets(pieces: ReadonlyMap<number, readonly number[]>, where: ReadonlyMap<string, DropSource[]>, items: Record<string, Item>, cfg: Pick<ImportConfig, 'classes' | 'setClasses'>): { sets: Record<string, ItemSetDef>; report: SetReport[] } {
  const sets: Record<string, ItemSetDef> = {};
  const report: SetReport[] = [];
  const slotOrder = (id: string) => {
    const k = SLOTS.indexOf(items[id]?.slot ?? 'ranged');
    return k < 0 ? SLOTS.length : k;
  };
  for (const [setId, entries] of [...pieces].sort((a, b) => a[0] - b[0])) {
    const ids = entries.map((e) => `item:${e}`).filter((id) => items[id]);
    if (!ids.some((id) => where.has(id))) continue;
    ids.sort((a, b) => slotOrder(a) - slotOrder(b) || Number(a.slice(5)) - Number(b.slice(5)));
    const id = `set:${setId}`;
    const pinned = cfg.setClasses?.[String(setId)]?.map((c) => cfg.classes[String(c)]).filter((c): c is string => !!c);
    const uses = ids.map((x) => items[x].use);
    const cls = pinned?.length ? pinned : uses[0].filter((c) => uses.every((u) => u.includes(c)));
    const list: SetPiece[] = ids.map((item) => ({ item, from: where.get(item) ?? [] }));
    const def: ItemSetDef = { id, name: setName(ids.map((x) => items[x].name)), pieces: list };
    if (cls.length) def.cls = cls;
    sets[id] = def;
    for (const x of ids) {
      items[x].set = id;
      const mine = pinned?.length ? items[x].use.filter((c) => pinned.includes(c)) : [];
      if (mine.length) items[x].use = mine;
    }
    const byDungeon = new Map<string, number>();
    for (const pc of list) for (const d of new Set(pc.from.map((s) => s.dungeon))) byDungeon.set(d, (byDungeon.get(d) ?? 0) + 1);
    report.push({ id, name: def.name, cls, pieces: list.length, sourced: list.filter((p) => p.from.length).length, dungeons: [...byDungeon].sort((a, b) => b[1] - a[1]) });
  }
  return { sets, report };
}
