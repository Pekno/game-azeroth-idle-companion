import type { SaveV4 } from '../schema.ts';
import type { HunterPetState } from '../../sim/types.ts';
import { CONFIG } from '../../sim/config.ts';
import type { Ctx } from './context.ts';
import { isObj } from './shared.ts';

/* The hunter's tamed pet and his stable (issue #225): a creature with `tame`, its level and its fraction of the next level's XP. */

function pet(h: unknown, content: Ctx['content']): HunterPetState | null {
  if (!isObj(h) || typeof h.creature !== 'string') return null;
  if (content && !content.creatures[h.creature]?.tame) return null;
  const level = h.level;
  if (typeof level !== 'number' || !Number.isFinite(level)) return null;
  const lv = Math.min(60, Math.max(1, Math.round(level)));
  const xp = typeof h.xp === 'number' && Number.isFinite(h.xp) ? Math.min(0.999999, Math.max(0, h.xp)) : 0;
  return { creature: h.creature, level: lv, xp };
}

/**
 * `hunterPet`: a creature id (one with `tame` in the world, when the content is given), a whole level 1 to 60 and an `xp` in [0, 1).
 * Anything else is null, which is the race's beast at the hero's level.
 * `stable`: `slots` a whole number from 0 to CONFIG.pet.stable.slots, `pets` at most `slots` valid pets (the others dropped); missing: none.
 */
export function sanitizeHunterPet({ o, content }: Ctx): Pick<SaveV4, 'hunterPet' | 'stable'> {
  const s = isObj(o.stable) ? o.stable : {};
  const slots = typeof s.slots === 'number' && Number.isFinite(s.slots) ? Math.min(CONFIG.pet.stable.slots, Math.max(0, Math.floor(s.slots))) : 0;
  const pets = (Array.isArray(s.pets) ? s.pets : []).map((x) => pet(x, content)).filter((x): x is HunterPetState => !!x).slice(0, slots);
  return { hunterPet: pet(o.hunterPet, content), stable: { slots, pets } };
}
