import type { Content } from '../../content/types.ts';
import type { SaveV4 } from '../schema.ts';
import type { Ctx } from './context.ts';
import { type Obj, isObj, strList } from './shared.ts';

/* The rares: kills, respawns, finished collections. */

/**
 * The rares' fields: kills by monster id (whole, ≥ 1), the time left before a killed rare is back (whole game ms > 0, a
 * week at most), the zones whose collection is complete (ids once each); the content's own rares and zones when it is given.
 */
export function rareFields(o: Obj, content?: Content): Pick<SaveV4, 'rares' | 'rareDown' | 'collections'> {
  const rares = content ? new Set(content.zones.flatMap((z) => z.mobs.filter((m) => m.rank === 'rare' || m.rank === 'rareElite').map((m) => m.id))) : null;
  const known = (id: string) => id.length > 0 && (!rares || rares.has(id));
  const wholes = (raw: unknown, max: number): Record<string, number> => {
    const out: Record<string, number> = {};
    if (!isObj(raw)) return out;
    for (const [k, v] of Object.entries(raw).slice(0, 2000)) {
      if (known(k) && typeof v === 'number' && Number.isFinite(v) && v >= 1) out[k] = Math.min(max, Math.round(v));
    }
    return out;
  };
  const zones = strList(o.collections).filter((id, i, all) => id.length > 0 && all.indexOf(id) === i && (!content || content.zones.some((z) => z.id === id)));
  return { rares: wholes(o.rares, 1e6), rareDown: wholes(o.rareDown, 7 * 24 * 3_600_000), collections: zones.slice(0, 500) };
}

export const sanitizeRares = ({ o, content }: Ctx): ReturnType<typeof rareFields> => rareFields(o, content);
