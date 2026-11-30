import { pickLook, type Looked } from '../content/displays.ts';
import type { Game } from '../sim/game.ts';
import type { Run } from '../sim/run.ts';
import type { PackLook } from '../sim/zone.ts';
import type { FoeSpec } from './monsters.ts';

/*
 * Which of a creature's looks (its client models, in its own weapons) the scene draws for a foe. No DOM, no Rng stream: the pick
 * is a hash of the encounter's seed and the foe's slot (content/displays.ts pickLook), so a foe keeps its look from the pack
 * walking up the road to the end of the fight, and the target frame draws the same one.
 *  - on the road: the encounter's seed is the outing's step (`game.zone.outing`, which foreseePack reads too: the step only moves
 *    once the fight is done);
 *  - in a run: the run's `seed` and the fight's node on the route (its index, which holds from the pull to the fight's end).
 */

/** A foe of the road, by its place in the pack (`slot`): its definition's look for this step of the outing. */
export const zoneFoeSpec = (game: Game, mob: Looked, slot: number): FoeSpec => ({ display: mob.display, look: pickLook(mob, game.zone.outing, slot) });

/** The pack ahead (the forecast knows its creature's id): the same pick as the fight it leads to, slot by slot. */
export function aheadFoeSpec(game: Game, look: Extract<PackLook, { kind: 'mob' }>, slot: number): FoeSpec {
  const c = game.content.creatures[look.mob];
  return c && c.display === look.display ? zoneFoeSpec(game, c, slot) : { display: look.display };
}

/** The encounter's seed of a run's fight: the run's seed mixed with the node's index on the route. */
export const runFightSeed = (run: Run): number => {
  const node = run.fight?.node;
  const at = node ? run.map.route.indexOf(node) : 0;
  return (run.seed + Math.imul(at + 1, 0x9e3779b1)) | 0;
};

/** A foe of a run's fight (a boss's look or a pack member's creature) by its place `slot`. */
export const runFoeSpec = (run: Run, def: Looked, slot: number): FoeSpec => ({ display: def.display, look: pickLook(def, runFightSeed(run), slot) });
