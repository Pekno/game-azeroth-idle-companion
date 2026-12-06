import { CONFIG } from '../../sim/config.ts';
import type { SaveV4 } from '../schema.ts';
import type { Ctx } from './context.ts';
import { isObj, list, num, str } from './shared.ts';

/* The zone and the quests: done, given up, put off, in hand. */

/** The most quest entries a save keeps (the world has ≈ 4,000 quests) and the highest entry (the dump's are under 10,000). */
export const QUEST_LIST_MAX = 20000;
export const QUEST_ENTRY_MAX = 99999;

/** The level each quest given up was given up at (Player.questsGaveAt): only for a quest still in `questsGiven`, a whole level 1 to the cap. */
export function questsGaveAtV4(raw: unknown, given: readonly number[]): Record<string, number> {
  const o = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const out: Record<string, number> = {};
  for (const e of given) {
    const v = o[String(e)];
    if (typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= CONFIG.levels.max) out[String(e)] = v;
  }
  return out;
}

/**
 * The progress of the quests in hand (Player.questGot): by quest entry (not a done one), at most 8 counts each (a line per goal), whole
 * numbers 0..999, at most 200 quests.
 */
export function questGotV4(raw: unknown, done: ReadonlySet<number>): Record<string, number[]> {
  const out: Record<string, number[]> = {};
  if (!isObj(raw)) return out;
  for (const [k, v] of Object.entries(raw)) {
    const e = Number(k);
    if (Object.keys(out).length >= 200) break;
    if (!Number.isInteger(e) || e < 1 || e > QUEST_ENTRY_MAX || done.has(e) || !Array.isArray(v)) continue;
    out[String(e)] = v.slice(0, 8).map((n) => Math.round(num(n, 0, 0, 999)));
  }
  return out;
}

/** The player's choice on each quest (Player.questChoice): `skip` or `take`, by whole quest entry not done, at most 2,000. */
export function questChoiceV4(raw: unknown, done: ReadonlySet<number>): Record<string, 'skip' | 'take'> {
  const out: Record<string, 'skip' | 'take'> = {};
  if (!isObj(raw)) return out;
  for (const [k, v] of Object.entries(raw)) {
    const e = Number(k);
    if (Object.keys(out).length >= 2000) break;
    if (!Number.isInteger(e) || e < 1 || e > QUEST_ENTRY_MAX || done.has(e) || (v !== 'skip' && v !== 'take')) continue;
    out[String(e)] = v;
  }
  return out;
}

/** A list of quest entries (whole numbers 1..QUEST_ENTRY_MAX) once each, bounded: sorted for the done ones, in order for the given up. */
export function entries(raw: unknown, sorted: boolean): number[] {
  const seen = new Set<number>();
  for (const v of list(raw)) {
    if (seen.size >= QUEST_LIST_MAX) break;
    if (typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= QUEST_ENTRY_MAX) seen.add(v);
  }
  const out = [...seen];
  return sorted ? out.sort((a, b) => a - b) : out;
}

export const sanitizeQuests = ({ o, d, done, questsDone }: Ctx): Pick<SaveV4, 'zone' | 'questsDone' | 'questsGiven' | 'questsLater' | 'questGot' | 'questsGaveAt' | 'questChoice'> => ({
  // Zone ids are checked against the content in createPlayer, like race and class.
  zone: str(o.zone, d.zone),
  // (v120: the pointer `zoneQuests` and `zoneFailed` of an earlier save are dropped, nothing was live: the quests start over.)
  questsDone,
  questsGiven: entries(o.questsGiven, false).filter((e) => !done.has(e)),
  questsLater: entries(o.questsLater, false).filter((e) => !done.has(e)),
  questGot: questGotV4(o.questGot, done),
  questsGaveAt: questsGaveAtV4(o.questsGaveAt, entries(o.questsGiven, false).filter((e) => !done.has(e))),
  questChoice: questChoiceV4(o.questChoice, done),
});
