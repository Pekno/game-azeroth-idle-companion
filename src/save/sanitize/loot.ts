import { CONFIG } from '../../sim/config.ts';
import { placeKnown } from '../../sim/player.ts';
import type { Content } from '../../content/types.ts';
import type { TripKind } from '../../sim/types.ts';
import { TRIP_KINDS } from '../../sim/types.ts';
import type { LootEntrySave, LootPileSave, LootRowSave, SaveV4 } from '../schema.ts';
import type { Ctx } from './context.ts';
import { itemV3 } from './item.ts';
import { isObj, list, num } from './shared.ts';

/* The loot window at a corpse, the loot history and the raid points. */

/**
 * A loot window open at a corpse or a chest (sim/loot-window.ts): its name, its rows (at most 16: whole copper > 0, items
 * by the item sanitizer with a count of 1..CONFIG.bag.maxCount); none left, or broken, no window (the group walks on).
 */
export function lootV4(raw: unknown): LootPileSave | null {
  if (!isObj(raw) || typeof raw.name !== 'string' || !raw.name) return null;
  const rows: LootRowSave[] = [];
  for (const r of list(raw.rows).slice(0, 16)) {
    if (!isObj(r)) continue;
    if (r.kind === 'coins') {
      const copper = Math.round(num(r.copper, 0, 0, 1e9));
      if (copper > 0) rows.push({ kind: 'coins', copper });
      continue;
    }
    const it = r.kind === 'item' ? itemV3(r.it) : null;
    if (!it) continue;
    const row: LootRowSave = { kind: 'item', it, count: Math.round(num(r.count, 1, 1, CONFIG.bag.maxCount)) };
    if (r.won === true) row.won = true;
    rows.push(row);
  }
  return rows.length ? { name: raw.name.slice(0, 60), src: raw.src === 'chest' || raw.src === 'node' || raw.src === 'skin' ? raw.src : 'kill', rows } : null;
}

/**
 * The loot history: at most CONFIG.loot.logMax entries, their items through itemV3, `who` and `how` non-empty strings
 * (length-capped), `trip` a whole number ≥ 0, `kind` a known one and, when the content is given, `place` the world's own.
 */
export function lootLogV4(raw: unknown, content?: Content): LootEntrySave[] {
  const out: LootEntrySave[] = [];
  for (const r of list(raw)) {
    if (out.length >= CONFIG.loot.logMax) break;
    if (!isObj(r)) continue;
    const item = itemV3(r.item);
    const kind = r.kind as TripKind;
    if (!item || !TRIP_KINDS.includes(kind) || typeof r.who !== 'string' || !r.who || typeof r.how !== 'string' || !r.how) continue;
    if (typeof r.place !== 'string' || !r.place || (content && !placeKnown(content, kind, r.place))) continue;
    out.push({ item, who: r.who.slice(0, 40), how: r.how.slice(0, 80), trip: Math.round(num(r.trip, 0, 0, 1e9)), kind, place: r.place.slice(0, 80) });
  }
  return out;
}

export const sanitizeLoot = ({ o, lootLog }: Ctx): Pick<SaveV4, 'dkp' | 'lootLog' | 'trips'> => ({
  dkp: Math.round(num(o.dkp, 0, 0, 1e6)),
  lootLog,
  trips: Math.max(Math.round(num(o.trips, 0, 0, 1e9)), ...lootLog.map((e) => e.trip)),
});
