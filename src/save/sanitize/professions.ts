import { CONFIG } from '../../sim/config.ts';
import { PROFESSIONS, type ProfessionId } from '../../content/types.ts';
import type { SaveV4 } from '../schema.ts';
import type { Ctx } from './context.ts';
import { isObj, num } from './shared.ts';

/* The gathering professions. */

/**
 * The gathering professions: the known ids (CONFIG.professions.max of them at most), `skill` a whole 1..300, `max` one of
 * the ranks' caps and at least the skill (else the smallest cap that holds it).
 */
export function professionsV4(raw: unknown): Partial<Record<ProfessionId, { skill: number; max: number }>> {
  const out: Partial<Record<ProfessionId, { skill: number; max: number }>> = {};
  if (!isObj(raw)) return out;
  const caps: number[] = CONFIG.professions.ranks.map((r) => r.max);
  const top = caps[caps.length - 1];
  for (const id of PROFESSIONS) {
    const v = raw[id];
    if (!isObj(v) || Object.keys(out).length >= CONFIG.professions.max) continue;
    const skill = Math.round(num(v.skill, 1, 1, top));
    const max = typeof v.max === 'number' && caps.includes(v.max) && v.max >= skill ? v.max : (caps.find((c) => c >= skill) ?? top);
    out[id] = { skill, max };
  }
  return out;
}

export const sanitizeProfessions = ({ o }: Ctx): Pick<SaveV4, 'professions'> => ({ professions: professionsV4(o.professions) });
