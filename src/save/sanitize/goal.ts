import type { SaveV4 } from '../schema.ts';
import { CONFIG } from '../../sim/config.ts';
import { OUTING_GOALS, type OutingGoal } from '../../sim/zone/types.ts';
import type { Ctx } from './context.ts';
import { isObj, oneOf } from './shared.ts';

/* The outing's goal, the wear that sends the hero home, and the rares seen. */

/**
 * The goal's fields: an unknown kind is `quests`; a `target` is kept only when the content holds it (a monster id for hunt and track,
 * a node id for gather); `count` is a whole number, 1 to 99; `wornBelow` snaps to the nearest of `route.wornOptions`; `rareSeen` keeps
 * the content's rares with a whole game time ≥ 1 (the `wholes` pattern of rares.ts).
 */
export function goalFields(o: Record<string, unknown>, d: SaveV4, content?: Ctx['content']): Pick<SaveV4, 'outingGoal' | 'wornBelow' | 'rareSeen'> {
  const raw = isObj(o.outingGoal) ? o.outingGoal : {};
  const kind = oneOf(raw.kind, OUTING_GOALS, 'quests');
  const goal: OutingGoal = { kind };
  const mobs = content ? new Set(content.zones.flatMap((z) => z.mobs.map((m) => m.id))) : null;
  const nodes = content ? new Set(content.zones.flatMap((z) => z.nodes.map((n) => n.id))) : null;
  if (typeof raw.target === 'string' && raw.target && kind !== 'quests') {
    const ok = kind === 'gather' ? nodes : mobs;
    if (!ok || ok.has(raw.target)) goal.target = raw.target;
  }
  if (typeof raw.count === 'number' && Number.isFinite(raw.count) && kind === 'gather') goal.count = Math.min(99, Math.max(1, Math.round(raw.count)));
  if (kind === 'hunt' && goal.target && Array.isArray(raw.at) && raw.at.length === 2 && raw.at.every((v) => typeof v === 'number' && Number.isFinite(v))) goal.at = [Math.round(raw.at[0] as number), Math.round(raw.at[1] as number)];
  const options = CONFIG.zone.route.wornOptions;
  const worn = typeof o.wornBelow === 'number' && Number.isFinite(o.wornBelow) ? o.wornBelow : d.wornBelow;
  const wornBelow = options.reduce((best, v) => (Math.abs(v - worn) < Math.abs(best - worn) ? v : best), options[0]);
  const rareSeen: Record<string, number> = {};
  if (isObj(o.rareSeen)) {
    const rares = content ? new Set(content.zones.flatMap((z) => z.mobs.filter((m) => m.rank === 'rare' || m.rank === 'rareElite').map((m) => m.id))) : null;
    for (const [k, v] of Object.entries(o.rareSeen).slice(0, 2000)) {
      if (k.length > 0 && (!rares || rares.has(k)) && typeof v === 'number' && Number.isFinite(v) && v >= 1) rareSeen[k] = Math.round(v);
    }
  }
  return { outingGoal: goal, wornBelow, rareSeen };
}

export const sanitizeGoal = ({ o, d, content }: Ctx): ReturnType<typeof goalFields> => goalFields(o, d, content);
