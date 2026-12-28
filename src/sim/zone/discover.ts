import { tr } from '../../i18n/index.ts';
import { CONFIG } from '../config.ts';
import { nodeById, sideNodes } from '../flights.ts';
import type { Game } from '../game.ts';
import { money } from '../text.ts';
import { sideOf, type Pt } from './walk.ts';

/*
 * The flight masters a hero knows, and the fare (issue #326, #339 step 2; docs/sim/flights.md). Classic teaches a master by standing at it; the sim's Town is a zone's one place, so a master is learned when a walk passes within `flight.discoverYd` of it
 * (an outing's leg, a way home, a walk between zones: `RouteLeg.learn`); landing in a zone teaches nothing (the owner, #494/#500). Ported from the branch `work/flight-trips` (`journey.ts`).
 */

/** « Nouveau trajet aérien découvert ! », the client's own line (ERR_NEWTAXIPATH, « New flight path discovered! »; the French client's strings are not in the export). */
const NEW = tr('Nouveau trajet aérien découvert !');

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

/** The squared distance from a point to a segment. */
function segDist(p: readonly number[], a: Pt, b: Pt): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  const t = len2 > 0 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2)) : 0;
  return Math.hypot(p[0] - (a[0] + dx * t), p[1] - (a[1] + dy * t));
}

/** The masters of the hero's side, not known yet, on the map of `map`, within `flight.discoverYd` of any segment of the polyline. */
export function mastersAlong(g: Game, pts: readonly Pt[], map: number): string[] {
  const yd = CONFIG.zone.flight.discoverYd;
  const out: string[] = [];
  if (!pts.length) return out;
  for (const n of sideNodes(g.content, sideOf(g), map)) {
    if (g.player.taxi.includes(n.id)) continue;
    const near = pts.length === 1 ? Math.hypot(n.at[0] - pts[0]![0], n.at[1] - pts[0]![1]) <= yd : pts.some((a, i) => i > 0 && segDist(n.at, pts[i - 1]!, a) <= yd);
    if (near) out.push(n.id);
  }
  return out;
}

/** The masters near the polyline of a walk in the hero's zone. */
export function mastersNear(g: Game, pts: readonly Pt[]): string[] {
  const map = g.zoneDef().extent?.map;
  return map === undefined ? [] : mastersAlong(g, pts, map);
}

/** A walk in the hero's zone passed these masters: he learns them (the chat says it once each). */
export function learnAlong(g: Game, pts: readonly Pt[]): void {
  for (const id of mastersNear(g, pts)) learnNode(g, id);
}

/** The fare, paid at take-off: the hero's copper (never below 0: the route was priced for the purse, and nothing spends it in between). */
export function payFare(g: Game, fare: number): void {
  if (fare <= 0) return;
  const p = g.player;
  const paid = Math.min(fare, p.gold);
  p.gold -= paid;
  g.emit({ type: 'fare', copper: paid });
  g.say(tr`Le maître de vol est payé : ${money(paid)}.`, 'dim');
  g.touch('inventory', 'hud');
}
