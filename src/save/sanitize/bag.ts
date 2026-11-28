import { CONFIG } from '../../sim/config.ts';
import type { Item, SlotKey } from '../../sim/types.ts';
import { DOLL_SLOTS } from '../../sim/types.ts';
import type { SaveV4 } from '../schema.ts';
import type { Ctx } from './context.ts';
import { bagItemV3, fitsSlot, itemV3 } from './item.ts';
import { isObj, list, nonNull, type Obj } from './shared.ts';

/* The bag, the bags worn and the doll. */

/**
 * The bags worn: exactly CONFIG.bags.slots places, each an item of kind `bag` with its cells (itemV3 keeps `slots` only on a
 * bag, a whole number of 1 to 36) or null.
 */
export function bagsV4(raw: unknown): Array<Item | null> {
  const saved = list(raw);
  return Array.from({ length: CONFIG.bags.slots }, (_, k) => {
    const it = itemV3(saved[k]);
    return it && it.kind === 'bag' && it.slots !== undefined ? it : null;
  });
}

export const sanitizeBag = ({ o, bags }: Ctx): Pick<SaveV4, 'bag' | 'bags' | 'equipment'> => {
  const eqRaw: Obj = isObj(o.equipment) ? o.equipment : {};
  const equipment: Partial<Record<SlotKey, Item>> = {};
  // (An older save's starting shirt, worn in the chest slot, goes to the shirt slot: itemV3 reads its `shirt` flag as that slot.)
  for (const k of DOLL_SLOTS) {
    const it = itemV3(eqRaw[k]);
    if (!it) continue;
    if (fitsSlot(it, k)) equipment[k] = it;
    else if (it.slot === 'shirt') equipment.shirt ??= it;
  }
  return {
    bag: list(o.bag).map(bagItemV3).filter(nonNull).slice(0, CONFIG.player.bagSize + bags.reduce((n, b) => n + (b?.slots ?? 0), 0)),
    bags,
    equipment,
  };
};
