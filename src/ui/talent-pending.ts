import type { Content } from '../content/types.ts';
import { canLearn, type Talents } from '../sim/talents.ts';
import type { ClassId } from '../sim/types.ts';

/*
 * The talent window's pending points (ui/talents.ts): the clicks the player has made and not yet validated, an ordered list of talent
 * ids (one per point). Nothing here is the sim's state: « Apprendre » sends the list in one `learnTalents` command, which applies it in
 * order, all or nothing. Pure and DOM-free, so the tests play the clicks without a window.
 */

/** The talents the hero holds with the pending points on top, as a record (talent id to rank). */
export function withPending(learned: Talents, pending: readonly number[]): Record<number, number> {
  const out: Record<number, number> = { ...learned };
  for (const id of pending) out[id] = (out[id] ?? 0) + 1;
  return out;
}

/** The points of one talent in the list. */
export const pendingOf = (pending: readonly number[], id: number): number => pending.reduce((n, x) => (x === id ? n + 1 : n), 0);

/** Whether the list can be replayed in order on top of what is learned, every point legal when it comes (the sim's own rule, `canLearn`). */
export function replays(content: Content, cls: ClassId, level: number, learned: Talents, pending: readonly number[]): boolean {
  const have: Record<number, number> = { ...learned };
  for (const id of pending) {
    if (canLearn(content, cls, level, have, id)) return false;
    have[id] = (have[id] ?? 0) + 1;
  }
  return true;
}

/** The list with a point added, or null: the point may not be learned now (`canLearn` on what is learned and pending). */
export function addPoint(content: Content, cls: ClassId, level: number, learned: Talents, pending: readonly number[], id: number): number[] | null {
  return canLearn(content, cls, level, withPending(learned, pending), id) ? null : [...pending, id];
}

/**
 * The list without the last pending point of `id`, or null when it has none or what remains no longer replays (a later pending point
 * needs this one: its tree's points, or a prerequisite at its last rank).
 */
export function removePoint(content: Content, cls: ClassId, level: number, learned: Talents, pending: readonly number[], id: number): number[] | null {
  const at = pending.lastIndexOf(id);
  if (at < 0) return null;
  const rest = [...pending.slice(0, at), ...pending.slice(at + 1)];
  return replays(content, cls, level, learned, rest) ? rest : null;
}
