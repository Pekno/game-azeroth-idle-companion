import { TOTEM_ELEMENTS, type TotemElement } from '../../content/types.ts';
import type { SaveV4 } from '../schema.ts';
import type { Ctx } from './context.ts';
import { isObj, num } from './shared.ts';

/* What carries over between fights: posture, totems, poisons, cooldowns, buffs. */

/** The totem picks a save lists: the four elements' keys only, a string of 1 to 60 characters each (createPlayer checks the lines). */
export function totemPicks(raw: unknown): Partial<Record<TotemElement, string>> {
  const out: Partial<Record<TotemElement, string>> = {};
  if (!isObj(raw)) return out;
  for (const el of TOTEM_ELEMENTS) {
    const v = raw[el];
    if (typeof v === 'string' && v.length > 0 && v.length <= 60) out[el] = v;
  }
  return out;
}

/** The poison picks a save lists: the two hands' keys only, a string of 1 to 60 characters each (createPlayer checks the lines). */
export function poisonPicks(raw: unknown): Partial<Record<'main' | 'off', string>> {
  const out: Partial<Record<'main' | 'off', string>> = {};
  if (!isObj(raw)) return out;
  for (const hand of ['main', 'off'] as const) {
    const v = raw[hand];
    if (typeof v === 'string' && v.length > 0 && v.length <= 60) out[hand] = v;
  }
  return out;
}

/** The timed buffs a save lists: at most 16, a whole spell id ≥ 1 once each, whole game ms from 1 to 4 h (the longest aura is a flask's 2 h). */
export function buffList(raw: unknown): Array<{ spell: number; left: number }> {
  if (!Array.isArray(raw)) return [];
  const out: Array<{ spell: number; left: number }> = [];
  for (const b of raw.slice(0, 16)) {
    if (!isObj(b) || !Number.isInteger(b.spell) || (b.spell as number) < 1 || typeof b.left !== 'number' || !Number.isFinite(b.left) || b.left < 1) continue;
    if (out.some((x) => x.spell === b.spell)) continue;
    out.push({ spell: b.spell as number, left: Math.min(4 * 3_600_000, Math.round(b.left)) });
  }
  return out;
}

/** The cooldowns a save lists: by whole spell id ≥ 1, whole game ms > 0 (a day at most). */
export function spellCds(raw: unknown): Record<number, number> {
  const out: Record<number, number> = {};
  if (!isObj(raw)) return out;
  for (const [k, v] of Object.entries(raw).slice(0, 500)) {
    const id = Number(k);
    if (Number.isInteger(id) && id >= 1 && typeof v === 'number' && Number.isFinite(v) && v >= 1) out[id] = Math.min(24 * 3_600_000, Math.round(v));
  }
  return out;
}

export const sanitizeCombatState = ({ o }: Ctx): Pick<SaveV4, 'posture' | 'totems' | 'poisons' | 'spellCds' | 'potionCd' | 'hearthCd' | 'buffs' | 'autoBuffs' | 'keepFor'> => ({
  posture: typeof o.posture === 'string' && o.posture.length > 0 && o.posture.length <= 60 ? o.posture : null,
  totems: totemPicks(o.totems),
  poisons: poisonPicks(o.poisons),
  spellCds: spellCds(o.spellCds),
  potionCd: Math.round(num(o.potionCd, 0, 0, 24 * 3_600_000)),
  hearthCd: Math.round(num(o.hearthCd, 0, 0, 24 * 3_600_000)),
  buffs: buffList(o.buffs),
  autoBuffs: typeof o.autoBuffs === 'boolean' ? o.autoBuffs : true,
  keepFor: Array.isArray(o.keepFor) ? [...new Set(o.keepFor.filter((f): f is string => typeof f === 'string' && f.length > 0 && f.length <= 60))].slice(0, 16) : [],
});
