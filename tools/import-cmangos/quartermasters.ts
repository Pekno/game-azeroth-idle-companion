import type { Cols } from './cols.ts';

/*
 * The faction quartermasters (issue #516): for each reputation faction the world keeps, who in the dump sells its goods and who takes its turn-ins. Nothing is
 * invented: a creature is a quartermaster of a faction when
 *  - its vendor list (`npc_vendor` of its entry, and `npc_vendor_template` of its `VendorTemplateId`) holds an item of the faction's `factionGoods`, or
 *  - it ends (`creature_involvedrelation`) a quest of the faction's `turnIns`.
 * Where they stand (a zone or a dungeon) is places.ts's: it lists them as people of the role `quartermaster`; one with no spawn point on the kept maps (an
 * event's only, a summoned one) is listed nowhere.
 */

export interface QuartermasterInput {
  /** `World.factionGoods`: by `faction:<id>`, the goods (`item: 'item:<id>'`). */
  goods: Record<string, ReadonlyArray<{ item: string }>>;
  /** `World.turnIns`: the quest entry and the factions it pays. */
  turnIns: ReadonlyArray<{ quest: number; rep: ReadonlyArray<{ faction: string }> }>;
  T: (name: string) => Cols;
}

/** What a quartermaster does for the factions (keys of the reputations, sorted): sells their goods, takes their turn-ins. */
export interface Quartermaster {
  sells: string[];
  takes: string[];
}

/** Creature entry → what it is a quartermaster of. */
export function quartermasters(input: QuartermasterInput): Map<number, Quartermaster> {
  const { T } = input;
  const factionsOfItem = new Map<number, Set<string>>();
  for (const [faction, list] of Object.entries(input.goods)) {
    for (const g of list) {
      const id = Number(g.item.slice('item:'.length));
      (factionsOfItem.get(id) ?? factionsOfItem.set(id, new Set()).get(id)!).add(faction);
    }
  }
  const out = new Map<number, { sells: Set<string>; takes: Set<string> }>();
  const add = (entry: number, kind: 'sells' | 'takes', factions: Iterable<string>): void => {
    const s = out.get(entry) ?? out.set(entry, { sells: new Set(), takes: new Set() }).get(entry)!;
    for (const f of factions) s[kind].add(f);
  };
  // Vendors: the lists of `npc_vendor` (by creature entry) and of `npc_vendor_template` (by template id) that hold a faction's good.
  const sells = (name: string): Map<number, Set<string>> => {
    const t = T(name);
    const m = new Map<number, Set<string>>();
    for (const r of t.rows) {
      const fs = factionsOfItem.get(t.num(r, 'item'));
      if (!fs) continue;
      const k = t.num(r, 'entry');
      const s = m.get(k) ?? m.set(k, new Set()).get(k)!;
      for (const f of fs) s.add(f);
    }
    return m;
  };
  const own = sells('npc_vendor');
  const shared = sells('npc_vendor_template');
  const ct = T('creature_template');
  for (const r of ct.rows) {
    const entry = ct.num(r, 'Entry');
    const template = ct.num(r, 'VendorTemplateId');
    const fs = [...(own.get(entry) ?? []), ...(template ? (shared.get(template) ?? []) : [])];
    if (fs.length) add(entry, 'sells', fs);
  }
  // Turn-ins: whoever ends the quest.
  const pays = new Map(input.turnIns.map((t) => [t.quest, t.rep.map((x) => x.faction)] as const));
  const ends = T('creature_involvedrelation');
  for (const r of ends.rows) {
    const fs = pays.get(ends.num(r, 'quest'));
    if (fs) add(ends.num(r, 'id'), 'takes', fs);
  }
  return new Map([...out].map(([e, s]) => [e, { sells: [...s.sells].sort(), takes: [...s.takes].sort() }] as const));
}
