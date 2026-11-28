import type { SaveV4 } from '../schema.ts';
import type { Ctx } from './context.ts';
import { isObj } from './shared.ts';

/* The talent ranks the hero holds (issue #1, 2026-11-13): talent id → rank. */

/**
 * `talents`: the keys that are whole talent ids (positive integers) with a whole rank 1..5, in key order (integer keys of an object
 * iterate ascending, so the order is the id's); anything else is dropped. The ids that are not the class's and a set that is not a legal
 * spending for the level are for createPlayer, which has the content.
 */
export function sanitizeTalents({ o }: Ctx): Pick<SaveV4, 'talents'> {
  const out: Record<number, number> = {};
  if (isObj(o.talents)) {
    for (const [k, v] of Object.entries(o.talents)) {
      const id = Number(k);
      if (!Number.isInteger(id) || id <= 0 || String(id) !== k) continue;
      if (typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 5) out[id] = v;
    }
  }
  return { talents: out };
}
