import type { Content } from '../../../src/content/types.ts';
import { CONFIG } from '../../../src/sim/config.ts';
import { Game } from '../../../src/sim/game.ts';
import { meMate, newMember } from '../../../src/sim/members.ts';
import { createRun } from '../../../src/sim/run.ts';
import { buildTowns, quartermastersAmong, usableTown, type Town } from '../../../src/sim/towns.ts';

/*
 * The faction quartermasters' places (issue #516): a hero in a run of the instance that holds one, at his node (the page opens) or before it (closed).
 */

/** The route index of the stop of `entry` (a Person entry) in `dungeonId`: CONFIG.towns.quartermasterStops, found on the run's route. */
export const stopOf = (g: Game, entry: number): number => {
  const at = CONFIG.towns.quartermasterStops[g.run!.dungeon.id][entry];
  return g.run!.map.route.findIndex((n) => n.x === at[0] && n.y === at[1] && n.f === at[2]);
};

/** `g` in a run of `dungeonId` (the group walking, nothing fought), at route node `index` (default: the first), as the run's step would leave it. */
export function inRun(g: Game, content: Content, dungeonId: string, index = 0): Game {
  const dungeon = [...content.dungeons, ...content.raids].find((d) => d.id === dungeonId)!;
  const mates = [meMate(g, g.hero.role), ...(['tank', 'heal', 'dps', 'dps'] as const).map((role) => newMember(g, g.rng.queue, role, true))];
  for (const m of mates) if (!m.me) Object.assign(m, { traits: [], level: 60 });
  g.run = createRun(g, dungeon as never, 41, mates, false);
  g.mode = 'dungeon';
  const r = g.run;
  r.incidents = [];
  const n = r.map.route[index];
  Object.assign(r, { i: index, x: n.x, y: n.y, f: n.f, arrived: r.mates.length, mode: 'move' });
  return g;
}

/** `g` in Blackrock Depths at Lokhtos Darkbargainer's node (`atStop`), or at the first node before it. */
export function atLokhtos(g: Game, content: Content, atStop = true): Game {
  inRun(g, content, 'dungeon:230');
  const stop = stopOf(g, 12944);
  g.run!.i = atStop ? stop : 0;
  return g;
}

/** `g` in the town (an outpost too) of the nearest quartermaster who serves `factionId`, its window open, as the night's town (what a town order leaves). */
export function atQuartermaster(g: Game, factionId: string, what: 'sells' | 'takes' | 'any' = 'any'): Town {
  const serves = (t: Town): boolean => usableTown(g, t) && quartermastersAmong(g, t.people).some((p) => (what !== 'takes' && p.sells?.includes(factionId)) || (what !== 'sells' && p.takes?.includes(factionId)));
  const all = buildTowns(g.content).filter(serves);
  // (No distance: a content without positions has no hero's place; the hero's own zone first.)
  const t = all.find((x) => x.zone === g.player.zone) ?? all[0];
  if (!t) throw new Error(`no quartermaster in a town for ${factionId}`);
  g.zone.town = t.id;
  g.zone.shop = { t: 0 };
  return t;
}

/** Runs `fn` as if the hero stood in a town's open window (a lesson, a recipe's learning need the zone), then puts the run's place back. */
export function inTown<T>(g: Game, fn: () => T): T {
  const mode = g.mode;
  const shop = g.zone.shop;
  g.mode = 'zone';
  g.zone.shop = { t: 0 };
  try {
    return fn();
  } finally {
    g.mode = mode;
    g.zone.shop = shop;
  }
}
