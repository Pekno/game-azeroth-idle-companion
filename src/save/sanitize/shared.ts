import { CRAFTS, type CraftSkillId } from '../../content/types.ts';
import type { ItemKind, Quality } from '../../sim/types.ts';
import { ITEM_KINDS } from '../../sim/types.ts';

/* The generic coercers every sanitizer shares. */

export const QUALITIES: readonly Quality[] = ['gray', 'white', 'green', 'blue', 'purple'];
export const KINDS: readonly ItemKind[] = ITEM_KINDS;
/** The crafts that take a slot of their own (Smelting is Mining's). */
export const CRAFT_SKILLS = CRAFTS.filter((c): c is CraftSkillId => c !== 'smelting');

export type Obj = Record<string, unknown>;
export const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
export const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
export const strList = (v: unknown): string[] => list(v).filter((x): x is string => typeof x === 'string');
export const num = (v: unknown, d: number, min = -Infinity, max = Infinity): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : d;
export const str = (v: unknown, d: string): string => (typeof v === 'string' && v.trim() ? v : d);
export const oneOf = <T extends string>(v: unknown, all: readonly T[], d: T): T => (all.includes(v as T) ? (v as T) : d);
export const nonNull = <T>(v: T | null): v is T => v !== null;

/** A mastery as saved: 0..100, two decimals; anything that is not a number is `d`. */
export function masteryValue(v: unknown, d: number): number {
  return Math.round(num(v, d, 0, 100) * 100) / 100;
}

/** A JcJ mastery as saved: 0..100, four decimals, so a road fight's tiny gain near the cap survives a reload. */
export function pvpMasteryValue(v: unknown, d: number): number {
  return Math.round(num(v, d, 0, 100) * 10000) / 10000;
}
