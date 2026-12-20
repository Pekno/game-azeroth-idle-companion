import type { Game } from '../game.ts';
import type { OutingNode } from './types.ts';

/*
 * A trip's fights (#499, step 9). A walk leg of a trip crosses ground with monsters on it (`tripMeets`, travel.ts); when `ZoneState.t` reaches the mark of a pack still up, the trip holds
 * (`travel.paused` is the `t` it holds at, `travel.fight` the pack's fight node, both runtime) and the fight is played by the zone's own phases (come, fight, die, loot). Where that fight ends
 * (`lootDone`), `resumeTrip` puts the trip back in phase 'travel' at the same `t`: nothing of the outing is advanced, the trip's bar keeps its progress.
 */

/** The trip is held for a fight on the way. */
export const held = (g: Game): boolean => g.zone.travel?.paused !== undefined;

/** The node the fight now being pulled is: the trip's pack while a trip is held, else the outing's step. */
export const fightNode = (g: Game): OutingNode | undefined => (held(g) ? g.zone.travel!.fight : g.zone.track[g.zone.outing]);

/** The fight on the way is over: the trip goes on from where it held. */
export function resumeTrip(g: Game): void {
  const z = g.zone;
  const t = z.travel;
  if (!t || t.paused === undefined) return;
  z.phase = 'travel';
  z.t = t.paused;
  delete t.paused;
  delete t.fight;
  z.task = null;
  g.touch('tracker', 'hud', 'save');
}
