import type { ClassId } from '../../sim/types.ts';

/**
 * Where a set piece drops: a dungeon's boss or pack (by its index in the dungeon's `bosses` or `packs`, exactly one), and
 * how many of it a kill drops on average (CMaNGOS semantics, references included: expectedDrops). A boss's table is
 * rolled once a kill; a pack sums its monsters (each kind's table n times), so it can exceed 1. The importer writes
 * them, the dungeons' only.
 */
export interface DropSource {
  /** Dungeon id. */
  dungeon: string;
  boss?: number;
  pack?: number;
  /** Expected count per kill (a pack: summed over its monsters, so possibly above 1). */
  chance: number;
}

/** One piece of an item set, and where it drops (none: it drops in no dungeon of the world). */
export interface SetPiece {
  /** Item template id. */
  item: string;
  from: DropSource[];
}

/**
 * An item set (item_template.ItemSet; the client names them, so the importer names one after what its pieces' names
 * share: « Wildheart », « Valor »): its pieces and the classes it is made for. A spec's Dungeon Set (« Tenue de
 * donjon ») is, among the sets its class holds, one the spec Needs, of the most pieces (sim/sets.ts heroSet).
 */
export interface ItemSetDef {
  /** « set:<ItemSet> », its key in the content's `sets`. */
  id: string;
  name: string;
  pieces: SetPiece[];
  /** The classes it is made for (the config's, else the classes that can use every piece). Missing: none in particular. */
  cls?: ClassId[];
}
