import type { Game } from '../game.ts';
import { hostZone } from './where.ts';
import { nextStepPlaces } from './places.ts';
import { sideOf } from './walk.ts';
import type { ZoneTask } from './types.ts';

/*
 * Where a quest of the log is worked next (issue #339, step 4: the log and the tracker group the quests by it). A pure read of what the planner reads (`nextStepPlaces`: the open
 * goals' places, else the ender's), with nothing written and no stream drawn.
 */

/** `zones`: the zones the next step stands in, in the order met (a place outside every zone, a capital's street, stands at the zone of the nearest flight master of the hero's side: `hostZone`);
 *  `status`: `placed` the dump gives a place, `unplaced` it gives none (the loop plays the step where the hero stands), `free` the step has no place of its own (an item to bring, a standing to reach);
 *  `ender`: the next step is the hand-in. */
export interface NextWhere {
  zones: string[];
  status: 'placed' | 'unplaced' | 'free';
  ender: boolean;
}

/** The place of a log quest's next step. */
export function questNextWhere(g: Game, t: ZoneTask): NextWhere {
  const steps = nextStepPlaces(g, t);
  const side = sideOf(g);
  const zones: string[] = [];
  for (const s of steps) {
    for (const p of s.at) {
      const z = p.zone ?? (p.map !== null && p.spots[0] ? hostZone(g.content, side, p.map, p.spots[0]) : null);
      if (z && !zones.includes(z)) zones.push(z);
    }
  }
  const placed = steps.filter((s) => s.status === 'placed');
  const status = placed.length && zones.length ? 'placed' : steps.some((s) => s.status === 'unplaced') ? 'unplaced' : placed.length ? 'placed' : 'free';
  return { zones, status, ender: steps.length > 0 && steps.every((s) => s.role === 'ender') };
}

/**
 * The one zone to file the quest under: the hero's own when the next step stands there too (he works it where he is), else the first zone the step stands in; null when the dump gives
 * the step no place (`unplaced`) or it has none (`free`).
 */
export function questNextZone(g: Game, t: ZoneTask): string | null {
  const w = questNextWhere(g, t);
  if (!w.zones.length) return null;
  return w.zones.includes(g.player.zone) ? g.player.zone : w.zones[0];
}
