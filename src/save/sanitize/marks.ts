import type { SaveV4 } from '../schema.ts';
import type { Ctx } from './context.ts';
import { list } from './shared.ts';

/* The Marks' non-repeatable turn-ins handed in (issue #243): ids of `pvp.turnIns`. */

const MAX = 50;

/** `marksDone`: unique strings, 50 at most; with the content, only the ids of its `pvp.turnIns`. Missing or bad: none. */
export function sanitizeMarks({ o, content }: Ctx): Pick<SaveV4, 'marksDone'> {
  const known = content ? new Set((content.pvp?.turnIns ?? []).map((t) => t.id)) : null;
  const ids = list(o.marksDone).filter((v): v is string => typeof v === 'string' && v.length > 0 && v.length <= 80 && (!known || known.has(v)));
  return { marksDone: [...new Set(ids)].slice(0, MAX) };
}
