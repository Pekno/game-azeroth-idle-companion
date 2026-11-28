import type { Content } from '../../content/types.ts';
import { outingLength, supplyCount } from '../../sim/road.ts';
import type { SupplyKind } from '../../sim/types.ts';
import { SUPPLY_KINDS } from '../../sim/types.ts';
import type { SaveV4 } from '../schema.ts';
import type { Ctx } from './context.ts';
import { type Obj, isObj, num } from './shared.ts';

/* The outing's length, the supplies carried, the restock and the town habits. */

/**
 * The supplies' tiers by kind (the one carried, the restock's pick): whole levels ≥ 0, a tier of the content when it is
 * given, else 0 (the tier of the hero's level / « Toujours la meilleure »; createPlayer checks them against the content again).
 */
export function tierLevels(raw: unknown, content?: Content): Record<SupplyKind, number> {
  const o: Obj = isObj(raw) ? raw : {};
  const out = { food: 0, drink: 0, potion: 0, mana: 0 };
  for (const k of SUPPLY_KINDS) {
    const v = o[k];
    const lv = Number.isInteger(v) && (v as number) > 0 && (v as number) <= 999 ? (v as number) : 0;
    out[k] = lv && (!content || content.supplies[k].some((t) => t.level === lv)) ? lv : 0;
  }
  return out;
}

/**
 * Food, drink and potion counts, each whole and capped (CONFIG.supplies.max). A kind missing from a saved object (the potion,
 * in a save from before it) takes `absent`'s count if it has one, else the default's; no object at all: the defaults.
 */
export function kit(raw: unknown, d: Record<SupplyKind, number>, absent: Partial<Record<SupplyKind, number>> = {}): Record<SupplyKind, number> {
  const o: Obj | null = isObj(raw) ? raw : null;
  const out = { ...d };
  for (const k of SUPPLY_KINDS) out[k] = supplyCount(num(o?.[k], o ? (absent[k] ?? d[k]) : d[k]));
  return out;
}

export const sanitizeSupplies = ({ o, d, content }: Ctx): Pick<SaveV4, 'outingSteps' | 'supplies' | 'restock' | 'supplyLevel' | 'supplyPick' | 'hearthWhenOut' | 'hearthWhenFull' | 'autoRepair' | 'autoBag'> => ({
  outingSteps: outingLength(num(o.outingSteps, d.outingSteps)),
  // A save from before the healing or the mana potions has none of them, and the default restock (kit's `absent`).
  supplies: kit(o.supplies, d.supplies, { potion: 0, mana: 0 }),
  restock: kit(o.restock, d.restock),
  supplyLevel: tierLevels(o.supplyLevel, content),
  supplyPick: tierLevels(o.supplyPick, content),
  hearthWhenOut: typeof o.hearthWhenOut === 'boolean' ? o.hearthWhenOut : d.hearthWhenOut,
  hearthWhenFull: typeof o.hearthWhenFull === 'boolean' ? o.hearthWhenFull : d.hearthWhenFull,
  autoRepair: typeof o.autoRepair === 'boolean' ? o.autoRepair : d.autoRepair,
  autoBag: typeof o.autoBag === 'boolean' ? o.autoBag : d.autoBag,
});
