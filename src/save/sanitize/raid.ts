import type { Content } from '../../content/types.ts';
import type { RaidLock } from '../../sim/types.ts';
import type { SaveV4 } from '../schema.ts';
import type { Ctx } from './context.ts';
import { isObj, list, strList } from './shared.ts';

/* The weekly raid: attunements and lockouts. */

/** The raids the hero is attuned to: the content's own raids when it is given, once each. */
export function attuned(raw: unknown, content?: Content): string[] {
  return strList(raw)
    .filter((id, i, all) => id.length > 0 && all.indexOf(id) === i && (!content || content.raids.some((r) => r.id === id)))
    .slice(0, 100);
}

/**
 * The raids' lockouts: by raid id (the content's own when it is given), a week id, the boss indices down that week (whole,
 * once each), and whether the week's attempt is over.
 */
export function raidLocks(raw: unknown, content?: Content): Record<string, RaidLock> {
  const out: Record<string, RaidLock> = {};
  if (!isObj(raw)) return out;
  for (const [id, v] of Object.entries(raw).slice(0, 100)) {
    if (!id || !isObj(v) || typeof v.weekId !== 'string' || !v.weekId || v.weekId.length > 40) continue;
    if (content && !content.raids.some((r) => r.id === id)) continue;
    const down = list(v.down).filter((k): k is number => Number.isInteger(k) && (k as number) >= 0 && (k as number) < 100);
    out[id] = { weekId: v.weekId, down: down.filter((k, i) => down.indexOf(k) === i) };
    if (v.ended === true) out[id].ended = true;
  }
  return out;
}

export const sanitizeRaid = ({ o, content }: Ctx): Pick<SaveV4, 'attuned' | 'raidLocks'> => ({
  attuned: attuned(o.attuned, content),
  raidLocks: raidLocks(o.raidLocks, content),
});
