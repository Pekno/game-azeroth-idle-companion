import type { Content, LootCond } from '../content/types.ts';
import type { Game } from './game.ts';
import { heroPlace, wornByConditions } from './loot-conditions.ts';
import type { Item, SlotKey } from './types.ts';

/*
 * Where the Argent Dawn Commission is wanted (#34, docs/sim/zone-loot.md « Conditions and Unique »): the places whose loot tables reach a row
 * whose condition asks for a worn item (a positive `wears` leaf). Pure and read-only; player.ts `dressCommission` wears or takes it off from it.
 * It imports no player.ts (that file imports this one).
 */

/** Whether a condition tree has a positive leaf `wears` one of `worn` (a leaf under a `not` asks the opposite and counts for nothing). */
function asksWorn(c: LootCond, worn: ReadonlySet<string>, positive = true): boolean {
  if ('all' in c) return c.all.some((x) => asksWorn(x, worn, positive));
  if ('any' in c) return c.any.some((x) => asksWorn(x, worn, positive));
  if ('not' in c) return asksWorn(c.not, worn, !positive);
  return positive && 'wears' in c && worn.has(c.wears);
}

/** Whether a table, or one it refers to, has a row whose condition asks for a worn item (a ref row counts by its own condition too). */
function tableWants(content: Content, id: string, worn: ReadonlySet<string>, seen: Set<string>): boolean {
  if (seen.has(id)) return false;
  seen.add(id);
  const t = content.lootTables[id];
  if (!t) return false;
  const rows = [...(t.rows ?? []), ...(t.groups ?? []).flat()];
  return rows.some((r) => {
    const c = r.cond ? content.conditions?.[r.cond] : undefined;
    if (c && asksWorn(c, worn)) return true;
    return !!r.ref && tableWants(content, r.ref, worn, seen);
  });
}

const places = new WeakMap<Content, ReadonlySet<string>>();

/** The zones, dungeons and raids whose loot reaches a row that asks for a worn item (the commission). Once per content. */
export function commissionPlaces(content: Content): ReadonlySet<string> {
  let out = places.get(content);
  if (out) return out;
  const set = new Set<string>();
  const worn = wornByConditions(content);
  if (worn.size) {
    const wants = (ids: Array<string | undefined>): boolean => ids.some((t) => !!t && tableWants(content, t, worn, new Set()));
    for (const z of content.zones) if (wants([...z.mobs, ...(z.questMobs ?? [])].map((m) => m.loot))) set.add(z.id);
    for (const d of [...content.dungeons, ...content.raids]) {
      const ids = [...d.bosses.flatMap((b) => [b.loot, ...(b.adds ?? []).map((a) => a.loot)]), ...d.packs.flatMap((p) => p.mobs.map((m) => m.loot))];
      if (wants(ids)) set.add(d.id);
    }
  }
  places.set(content, (out = set));
  return out;
}

/** Whether the hero is in a place that wants the commission worn. */
export const commissionPlace = (g: Game): boolean => commissionPlaces(g.content).has(heroPlace(g));

/** The doll slot that holds a commission (an item some condition asks worn), or null. */
export function wornCommission(g: Game): SlotKey | null {
  const worn = wornByConditions(g.content);
  for (const [slot, it] of Object.entries(g.player.equipment)) if (it?.id && worn.has(it.id)) return slot as SlotKey;
  return null;
}

/** The first commission in the bag, or null. */
export function carriedCommission(g: Game): Item | null {
  const worn = wornByConditions(g.content);
  return g.player.bag.find((it) => !!it.id && worn.has(it.id)) ?? null;
}
