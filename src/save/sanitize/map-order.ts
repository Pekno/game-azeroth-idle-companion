import type { SaveV4 } from '../schema.ts';
import { CONFIG } from '../../sim/config.ts';
import { questById } from '../../sim/quests.ts';
import { townById } from '../../sim/towns.ts';
import { ORDER_KINDS, type MapOrder } from '../../sim/zone/types.ts';
import type { Ctx } from './context.ts';
import { isObj } from './shared.ts';

/* The order the player gave from the zone map (issue #500). */

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/**
 * `mapOrder`: a known kind, a zone of the content (when it is given), a place of two finite numbers (rounded), and the quest, monster
 * or town it is for, kept only when the content holds it (an unknown one makes the whole order null: it would send the hero nowhere).
 * `deaths` is a whole number from 0 to `death.outingMax`. Anything else is null: no order.
 */
export function sanitizeMapOrder({ o, content }: Ctx): Pick<SaveV4, 'mapOrder'> {
  const r = o.mapOrder;
  if (!isObj(r) || !ORDER_KINDS.includes(r.kind as MapOrder['kind'])) return { mapOrder: null };
  if (typeof r.zone !== 'string' || !r.zone) return { mapOrder: null };
  if (!Array.isArray(r.at) || r.at.length !== 2 || !finite(r.at[0]) || !finite(r.at[1])) return { mapOrder: null };
  const zone = content?.zones.find((z) => z.id === r.zone);
  if (content && !zone) return { mapOrder: null };
  const order: MapOrder = {
    kind: r.kind as MapOrder['kind'],
    zone: r.zone,
    at: [Math.round(r.at[0]), Math.round(r.at[1])],
    deaths: finite(r.deaths) ? Math.min(CONFIG.zone.death.outingMax, Math.max(0, Math.floor(r.deaths))) : 0,
  };
  if (r.quest !== undefined) {
    if (!Number.isInteger(r.quest) || (r.quest as number) < 1) return { mapOrder: null };
    if (content && !questById(content, `quest:${r.quest}`)) return { mapOrder: null };
    order.quest = r.quest as number;
  }
  if (r.mob !== undefined) {
    if (typeof r.mob !== 'string' || (content && !zone?.mobs.some((m) => m.id === r.mob))) return { mapOrder: null };
    order.mob = r.mob;
  }
  if (Number.isInteger(r.point) && (r.point as number) >= 0 && (r.point as number) < 1_000_000) order.point = r.point as number;
  if (r.town !== undefined) {
    if (typeof r.town !== 'string' || (content && !townById(content, r.town))) return { mapOrder: null };
    order.town = r.town;
  }
  return { mapOrder: order };
}
