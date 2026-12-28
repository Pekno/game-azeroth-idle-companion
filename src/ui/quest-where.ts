import { tr } from '../i18n/index.ts';
import { zoneById } from '../content/index.ts';
import type { Game } from '../sim/game.ts';
import { questNextWhere } from '../sim/zone/next-zone.ts';
import { goalGot, type ZoneTask } from '../sim/zone.ts';

/*
 * Where a quest of the log is worked next (issue #339, step 4): the tracker and the quest log file each quest under the zone its next step stands in (a goal still to do, else the hand-in),
 * not under the zone whose list holds it, so the player sees why the hero leaves a zone. A step the dump gives no place for is filed under the zone that lists the quest (where the loop plays it)
 * and says so.
 */

export interface Where {
  /** The zone the next step is worked in (the hero's own when it stands there too). */
  zone: string;
  /** The zone's name. */
  name: string;
  /** The dump gives the next step no place: it is played where the hero stands, in the zone that lists the quest. */
  unknown: boolean;
  /** The next step is the hand-in. */
  ender: boolean;
  /** It stands in the hero's zone. */
  here: boolean;
}

const cache = new WeakMap<ZoneTask, { key: string; def: unknown; w: Where }>();

/** The place of a task's next step, read for the hero as he is (cached per task and per state: the goals met, the zone he is in). */
export function whereOf(g: Game, t: ZoneTask): Where {
  const key = `${g.player.zone}|${t.done ? 'd' : t.plan.goals.map((_, i) => goalGot(g, t, i)).join('.')}|${g.player.level}`;
  const hit = cache.get(t);
  if (hit && hit.key === key && hit.def === t.plan.def) return hit.w;
  const n = questNextWhere(g, t);
  const own = n.zones.includes(g.player.zone) ? g.player.zone : n.zones[0];
  const zone = own ?? t.zone;
  const w: Where = { zone, name: zoneById(g.content, zone)?.name ?? zone, unknown: n.status !== 'placed' || !n.zones.length, ender: n.ender, here: zone === g.player.zone };
  cache.set(t, { key, def: t.plan.def, w });
  return w;
}

/** « À rendre à Westfall », « Objectifs à Westfall », and « lieu inconnu » for a step the dump gives no place. */
export function whereText(w: Where): string {
  if (w.unknown) return tr`${w.name} · lieu inconnu`;
  return w.ender ? tr`À rendre : ${w.name}` : tr`Objectifs : ${w.name}`;
}

/** The log in the order the tracker and the quest log list it: the worked quest first, those worked where the hero stands, then each other zone by name (the log's order within a zone). */
export function byWhere(g: Game, log: readonly ZoneTask[], worked: ZoneTask | null): ZoneTask[] {
  const first = worked && log.includes(worked) ? [worked] : [];
  const rest = log.filter((t) => !first.includes(t));
  const place = new Map(rest.map((t) => [t, whereOf(g, t)]));
  const rank = (t: ZoneTask): string => (place.get(t)!.here ? '' : place.get(t)!.name);
  return [...first, ...rest.map((t, i) => ({ t, i })).sort((a, b) => (rank(a.t) < rank(b.t) ? -1 : rank(a.t) > rank(b.t) ? 1 : a.i - b.i)).map((x) => x.t)];
}
