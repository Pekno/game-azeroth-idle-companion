import type { Content } from '../../content/types.ts';
import { STAT_IDS } from '../../sim/stats.ts';
import type { SaveV4 } from '../schema.ts';
import type { Ctx } from './context.ts';
import { type Obj, isObj, list, strList } from './shared.ts';

/* The achievements, statistics, discoveries and boss kills. */

/**
 * The achievements, statistics, discoveries and boss kills: the achievements by known id (the content's own when it is
 * given) with a whole stamp ≥ 0, the statistics by known id with a whole count ≥ 0, the subzones by zone (the content's own
 * zones and their areas when given, once each), the boss kills by instance (the content's own, at most its bosses) with
 * whole counts ≥ 0.
 */
export function journalFields(o: Obj, content?: Content): Pick<SaveV4, 'achievements' | 'stats' | 'explored' | 'bossKills'> {
  const whole = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.min(Math.round(v), 1e15) : null);
  const achievements: Record<string, number> = {};
  const stats: Record<string, number> = {};
  const explored: Record<string, string[]> = {};
  const bossKills: Record<string, number[]> = {};
  if (isObj(o.achievements)) {
    const ids = content ? new Set(content.achievements.map((a) => a.id)) : null;
    for (const [id, at] of Object.entries(o.achievements).slice(0, 2000)) {
      const w = whole(at);
      if (id && w !== null && (!ids || ids.has(id))) achievements[id] = w;
    }
  }
  if (isObj(o.stats)) {
    for (const [id, n] of Object.entries(o.stats)) {
      const w = whole(n);
      if (STAT_IDS.includes(id) && w !== null) stats[id] = w;
    }
  }
  if (isObj(o.explored)) {
    for (const [id, seen] of Object.entries(o.explored).slice(0, 500)) {
      const zone = content?.zones.find((z) => z.id === id);
      if (!id || (content && !zone)) continue;
      const areas = strList(seen).filter((a, i, all) => a.length > 0 && all.indexOf(a) === i && (!zone || zone.areas.some((x) => x.id === a)));
      if (areas.length) explored[id] = areas.slice(0, 500);
    }
  }
  if (isObj(o.bossKills)) {
    for (const [id, counts] of Object.entries(o.bossKills).slice(0, 500)) {
      const inst = content ? [...content.dungeons, ...content.raids].find((d) => d.id === id) : null;
      if (!id || (content && !inst)) continue;
      const kills = list(counts).slice(0, inst?.bosses.length ?? 40).map((n) => whole(n) ?? 0);
      if (kills.some((n) => n > 0)) bossKills[id] = kills;
    }
  }
  return { achievements, stats, explored, bossKills };
}

export const sanitizeJournal = ({ o, content }: Ctx): ReturnType<typeof journalFields> => journalFields(o, content);
