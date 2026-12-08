import type { SaveV4 } from '../schema.ts';
import type { Ctx } from './context.ts';
import { isObj } from './shared.ts';

/* The hunter's tamed pet (issue #225): a creature with `tame`, its level and its fraction of the next level's XP. */

/**
 * `hunterPet`: a creature id (one with `tame` in the world, when the content is given), a whole level 1 to 60 and an `xp` in [0, 1).
 * Anything else is null, which is the race's beast at the hero's level.
 */
export function sanitizeHunterPet({ o, content }: Ctx): Pick<SaveV4, 'hunterPet'> {
  const h = o.hunterPet;
  if (!isObj(h) || typeof h.creature !== 'string') return { hunterPet: null };
  if (content && !content.creatures[h.creature]?.tame) return { hunterPet: null };
  const level = h.level;
  if (typeof level !== 'number' || !Number.isFinite(level)) return { hunterPet: null };
  const lv = Math.min(60, Math.max(1, Math.round(level)));
  const xp = typeof h.xp === 'number' && Number.isFinite(h.xp) ? Math.min(0.999999, Math.max(0, h.xp)) : 0;
  return { hunterPet: { creature: h.creature, level: lv, xp } };
}
