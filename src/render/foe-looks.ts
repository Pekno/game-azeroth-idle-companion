import { pickLook, type Looked } from '../content/displays.ts';
import type { MobDef } from '../content/types.ts';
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

/** The outing's step each fight was first seen at: the sim moves `outing` at the kill, while the screen still plays the fight and shows its corpses. */
const fightStep = new WeakMap<object, number>();

/** A foe of the road, by its place in the pack (`slot`): its definition's look for this step of the outing. Given its `fight`, the step is the one the fight was first seen at, so the corpses keep the look the foe stood and died with. */
export const zoneFoeSpec = (game: Game, mob: Looked, slot: number, fight?: object): FoeSpec => {
  let step = game.zone.outing;
  if (fight) {
    const known = fightStep.get(fight);
    if (known === undefined) fightStep.set(fight, step);
    else step = known;
  }
  return { display: mob.display, look: pickLook(mob, step, slot) };
};

/** The zone's own mob a forecast pack names (its id is the zone mob's, `npc:<entry>@<zone>`, not the creature's). A missing one is an error. */
export function aheadMob(game: Game, look: Extract<PackLook, { kind: 'mob' }>): MobDef {
  const zd = game.zoneDef();
  const m = zd.mobs.find((x) => x.id === look.mob) ?? zd.questMobs?.find((x) => x.id === look.mob);
  if (!m) throw new Error(`The pack ahead names ${look.mob}, which is not a mob of ${zd.id}`);
  return m;
}

/** The pack ahead (the forecast knows its mob's id): the same pick as the fight it leads to, slot by slot. */
export const aheadFoeSpec = (game: Game, look: Extract<PackLook, { kind: 'mob' }>, slot: number): FoeSpec => zoneFoeSpec(game, aheadMob(game, look), slot);

/** The encounter's seed of a run's fight: the run's seed mixed with the node's index on the route. */
export const runFightSeed = (run: Run): number => {
  const node = run.fight?.node;
  const at = node ? run.map.route.indexOf(node) : 0;
  return (run.seed + Math.imul(at + 1, 0x9e3779b1)) | 0;
};

/** A foe of a run's fight (a boss's look or a pack member's creature) by its place `slot`. */
export const runFoeSpec = (run: Run, def: Looked, slot: number): FoeSpec => ({ display: def.display, look: pickLook(def, runFightSeed(run), slot) });
