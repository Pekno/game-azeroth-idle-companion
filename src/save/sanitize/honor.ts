import type { SaveV4 } from '../schema.ts';
import type { HonorLast } from '../../sim/types.ts';
import type { Ctx } from './context.ts';
import { isObj } from './shared.ts';

/* The hero's honor (issue #239): the week's kills and honor, the rank points, the best rank, the last settle. */

const CAP = 1e9;
const whole = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? Math.min(CAP, Math.max(0, Math.round(v))) : 0);
const weekId = (v: unknown): string => (typeof v === 'string' && v.length > 0 && v.length <= 40 ? v : '');
const rank = (v: unknown): number => Math.min(14, whole(v));

function last(v: unknown): HonorLast | null {
  if (!isObj(v)) return null;
  return { week: weekId(v.week), kills: whole(v.kills), points: whole(v.points), standing: whole(v.standing), earned: whole(v.earned), decay: whole(v.decay), was: rank(v.was) };
}

/** `honor`: whole numbers ≥ 0, `best` 0 to 14, a week id a non-empty string of at most 40 chars; missing or bad: zeros and no last week. */
export function sanitizeHonor({ o }: Ctx): Pick<SaveV4, 'honor'> {
  const h = isObj(o.honor) ? o.honor : {};
  return { honor: { week: weekId(h.week), kills: whole(h.kills), points: whole(h.points), rp: whole(h.rp), best: rank(h.best), last: last(h.last) } };
}
