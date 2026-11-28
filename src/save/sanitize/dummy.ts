import { CONFIG } from '../../sim/config.ts';
import { ROLES, type DummyTry } from '../../sim/types.ts';
import type { SaveV4 } from '../schema.ts';
import type { Ctx } from './context.ts';
import { isObj, list, nonNull } from './shared.ts';

/* The training dummy's archived tries (issue #69, 2026-11-15): kept with the hero across sessions. */

/** A number ≥ 0 (finite), else null. */
const pos = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null);

/** One try: a known role, a non-empty spec name, whole level and number ≥ 1, finite times and amounts ≥ 0; anything else is dropped. */
function tryV4(raw: unknown): DummyTry | null {
  if (!isObj(raw)) return null;
  const n = pos(raw.n);
  const level = pos(raw.level);
  const ms = pos(raw.ms);
  const dealt = pos(raw.dealt);
  const dps = pos(raw.dps);
  const gs = pos(raw.gs);
  if (n === null || n < 1 || level === null || level < 1 || ms === null || dealt === null || dps === null || gs === null) return null;
  if (!ROLES.includes(raw.role as DummyTry['role']) || typeof raw.spec !== 'string' || !raw.spec.trim()) return null;
  return { n: Math.round(n), role: raw.role as DummyTry['role'], spec: raw.spec.slice(0, 40), level: Math.round(level), boss: raw.boss === true, ms: Math.round(ms), dealt: Math.round(dealt), dps, gs: Math.round(gs) };
}

/** `dummyTries`: the well-formed tries, one per number, newest (highest number) first, at most CONFIG.dummy.tries; missing or bad: none. */
export function sanitizeDummy({ o }: Ctx): Pick<SaveV4, 'dummyTries'> {
  const tries = list(o.dummyTries).map(tryV4).filter(nonNull);
  const unique = tries.filter((t, i) => tries.findIndex((x) => x.n === t.n) === i).sort((a, b) => b.n - a.n);
  return { dummyTries: unique.slice(0, CONFIG.dummy.tries) };
}
