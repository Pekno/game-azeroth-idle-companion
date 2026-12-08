import type { SaveV4 } from '../schema.ts';
import type { Ctx } from './context.ts';

/* Where a new hero stands until it first reaches an inn (`SaveV4.startBind`, 2026-12-08). */

/** A pair of finite numbers within the world's yards (20,000), rounded to a yard; anything else is none. */
export const sanitizeStart = ({ o }: Ctx): Pick<SaveV4, 'startBind'> => {
  const v = o.startBind;
  if (!Array.isArray(v) || v.length !== 2 || !v.every((n) => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= 20_000)) return {};
  return { startBind: [Math.round(v[0] as number), Math.round(v[1] as number)] };
};
