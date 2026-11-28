import { CONFIG } from '../../sim/config.ts';
import type { Content } from '../../content/types.ts';
import type { SaveV4 } from '../schema.ts';
import type { Ctx } from './context.ts';
import { type Obj, isObj, strList } from './shared.ts';

/* The reputation factions: points, tabards, mount. */

/**
 * The reputation factions' fields: points by faction id (whole, 0..CONFIG.reputation.max), the tabards (ids once each, the
 * content's own when it is given) and the one worn (one of them), the potions (inert since they were removed, 2026-11-09: whole,
 * 1..5, the content's factions), the blue items bought (inert too: ids once each), the mount (0, 1 or 2).
 */
export function factionFields(o: Obj, content?: Content): Pick<SaveV4, 'reputations' | 'tabards' | 'tabard' | 'potions' | 'factionItems' | 'mount'> {
  const R = CONFIG.reputation;
  const known = (id: string) => !content || !!content.reputations[id];
  const ids = (raw: unknown) => strList(raw).filter((id, i, all) => id.length > 0 && all.indexOf(id) === i).slice(0, 200);
  const points: Record<string, number> = {};
  if (isObj(o.reputations)) {
    for (const [k, v] of Object.entries(o.reputations).slice(0, 200)) if (k && typeof v === 'number' && Number.isFinite(v)) points[k] = Math.round(Math.min(R.max, Math.max(0, v)));
  }
  const potions: Record<string, number> = {};
  if (isObj(o.potions)) {
    for (const [k, v] of Object.entries(o.potions).slice(0, 200)) {
      if (k && known(k) && typeof v === 'number' && Number.isFinite(v) && v >= 1) potions[k] = Math.min(5, Math.floor(v));
    }
  }
  const tabards = ids(o.tabards).filter(known);
  return {
    reputations: points,
    tabards,
    tabard: typeof o.tabard === 'string' && tabards.includes(o.tabard) ? o.tabard : null,
    potions,
    factionItems: ids(o.factionItems),
    mount: o.mount === 1 || o.mount === 2 ? o.mount : 0,
  };
}

export const sanitizeFactions = ({ o, content }: Ctx): ReturnType<typeof factionFields> => factionFields(o, content);
