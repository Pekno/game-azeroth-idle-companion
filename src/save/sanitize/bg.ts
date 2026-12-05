import type { SaveV4 } from '../schema.ts';
import { CONFIG } from '../../sim/config.ts';
import type { Ctx } from './context.ts';
import { isObj } from './shared.ts';

/* The battlegrounds' state (issue #240): the deserter's wait left. */

/** `bg.deserterMs`: a number from 0 to `CONFIG.bg.deserterMs`, else 0 (missing, negative, not a number: none). */
export function sanitizeBg({ o }: Ctx): Pick<SaveV4, 'bg'> {
  const b = isObj(o.bg) ? o.bg : {};
  const v = b.deserterMs;
  const ms = typeof v === 'number' && Number.isFinite(v) ? Math.min(CONFIG.bg.deserterMs, Math.max(0, Math.round(v))) : 0;
  return { bg: { deserterMs: ms } };
}
