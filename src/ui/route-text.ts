import { routeNow, travelLegOf } from '../sim/zone.ts';
import type { Game } from '../sim/game.ts';

/*
 * What the zone change's route is doing now, in words (issue #339, step 2): the flight, the walk between zones, the wait at the dock with its countdown, the crossing.
 * Null off the route's own stretch (the hearthstone, the Town's street, the landing) or with no route (the flat flight).
 */

const secs = (ms: number): string => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return s >= 60 ? `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')} s` : `${s} s`;
};

export function routeLine(g: Game): string | null {
  const r = routeNow(g);
  if (!r) return null;
  const { leg, into } = r;
  const left = leg.ms - into;
  if (leg.kind === 'fly') return `En vol : ${leg.from} → ${leg.to} (${secs(left)})`;
  if (leg.kind === 'wait') return `Au quai de ${leg.from} : ${leg.by === 'zeppelin' ? 'zeppelin' : 'bateau'} pour ${leg.to} dans ${secs(left)}`;
  if (leg.kind === 'ride') return `${leg.by === 'zeppelin' ? 'En zeppelin' : 'En bateau'} : ${leg.from} → ${leg.to} (${secs(left)})`;
  return `À pied : ${leg.from} → ${leg.to} (${secs(left)})`;
}

/** A short state for the map's button line: « En vol… », « Au quai… », « En mer… », « À pied… »; null when the route has no say. */
export function routeState(g: Game): string | null {
  if (travelLegOf(g).leg !== 'fly') return null;
  const r = routeNow(g);
  if (!r) return null;
  const k = r.leg.kind;
  return k === 'fly' ? 'En vol…' : k === 'wait' ? 'Au quai…' : k === 'ride' ? (r.leg.by === 'zeppelin' ? 'En zeppelin…' : 'En mer…') : 'À pied…';
}
