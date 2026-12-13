import { nodeById } from '../flights.ts';
import type { Game } from '../game.ts';
import { zoneNodes } from '../flights.ts';
import { money } from '../text.ts';
import { sideOf } from './walk.ts';

/*
 * The flight masters a hero knows, and the fare (issue #326, #339 step 2; docs/sim/flights.md). Classic teaches a master by standing at it; the sim's Town is a zone's one place, so a zone's masters
 * are learned together when the hero arrives in it, and the masters a walk between zones passes (`RouteLeg.learn`) with them. Ported from the branch `work/flight-trips` (`journey.ts`).
 */

/** « Nouveau trajet aérien découvert ! », the client's own line (ERR_NEWTAXIPATH, « New flight path discovered! »; the French client's strings are not in the export). */
const NEW = 'Nouveau trajet aérien découvert !';

/** The hero learns a flight master: said in the chat once, as the client does. False when he knew it, or it is not his side's. */
export function learnNode(g: Game, id: string): boolean {
  const n = nodeById(g.content, id);
  const taxi = g.player.taxi;
  if (!n || taxi.includes(id) || !n.sides.includes(sideOf(g))) return false;
  taxi.push(id);
  g.emit({ type: 'taxiLearned', id });
  g.say(`${NEW} (${n.name})`, 'gold');
  g.touch('save');
  return true;
}

/** The hero is in a zone's Town (a flight landed there): its flight masters of his side are known. A world with no flights does nothing. */
export function learnHere(g: Game): void {
  for (const n of zoneNodes(g.content, sideOf(g), g.zoneDef())) learnNode(g, n.id);
}

/** The fare, paid at take-off: the hero's copper (never below 0: the route was priced for the purse, and nothing spends it in between). */
export function payFare(g: Game, fare: number): void {
  if (fare <= 0) return;
  const p = g.player;
  const paid = Math.min(fare, p.gold);
  p.gold -= paid;
  g.emit({ type: 'fare', copper: paid });
  g.say(`Le maître de vol est payé : ${money(paid)}.`, 'dim');
  g.touch('inventory', 'hud');
}
