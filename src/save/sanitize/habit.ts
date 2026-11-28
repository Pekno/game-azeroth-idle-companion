import type { SaveV4 } from '../schema.ts';
import type { Ctx } from './context.ts';
import { isObj } from './shared.ts';

/* The player's habit of random dungeons (issue #11, 2026-11-13): the online time in the zone or a dungeon, and in a dungeon. */

/** 30 days of play, in ms: far over the habit's window (CONFIG.offline.habit.windowMs), a corrupt number's ceiling. */
const MAX_MS = 30 * 24 * 3_600_000;

const whole = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? Math.min(MAX_MS, Math.max(0, Math.round(v))) : 0);

/** `awayHabit`: whole ms ≥ 0, the dungeon time at most the play time; missing or bad: no history. */
export function sanitizeHabit({ o }: Ctx): Pick<SaveV4, 'awayHabit'> {
  const h = isObj(o.awayHabit) ? o.awayHabit : {};
  const playMs = whole(h.playMs);
  return { awayHabit: { playMs, dungeonMs: Math.min(playMs, whole(h.dungeonMs)) } };
}
