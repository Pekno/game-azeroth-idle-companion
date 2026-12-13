import type { SaveV4 } from '../schema.ts';
import type { Ctx } from './context.ts';
import { list } from './shared.ts';

/* The flight masters the hero has discovered (issues #326 and #339, step 2): ids of `world.flights.nodes`. */

const MAX = 80;

/** `taxi`: unique strings, 80 at most; with the content, only the ids of its flight masters. Missing or bad: none (createPlayer then gives the zone's own). */
export function sanitizeTaxi({ o, content }: Ctx): Pick<SaveV4, 'taxi'> {
  const known = content?.flights ? new Set(content.flights.nodes.map((n) => n.id)) : null;
  const ids = list(o.taxi).filter((v): v is string => typeof v === 'string' && v.length > 0 && v.length <= 40 && (!known || known.has(v)));
  return { taxi: [...new Set(ids)].slice(0, MAX) };
}
