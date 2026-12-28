import { tr } from '../i18n/index.ts';
import type { Game } from '../sim/game.ts';
import { CONFIG } from '../sim/config.ts';
import { routed, stopYards } from '../sim/zone/stops.ts';
import type { OutingNode } from '../sim/zone.ts';
import { orderLabel } from '../sim/zone/order.ts';

/*
 * The outing bar's layout for a route (#481, step 10), pure and read-only: each stop as wide as its walk (stopYards), the fights met on the way as ticks
 * on the segment of the stop they lead to, the stops past `route.ahead` of the one under way under the fog, and home last. Positions are fractions of the
 * trail (0 to 1), by index of `z.track`.
 */

export interface RouteBar {
  /** The x (0..1) of each node of the track: a stop where its walk ends, a met fight on its segment. */
  x: number[];
  /** Whether each node is known (a stop within `route.ahead` stops of the one under way, or one passed). */
  seen: boolean[];
  /** The indexes of the stops (every node that is not a met fight), in order. */
  stops: number[];
  /** The fog's edge (0..1): the end of the last known stop. */
  edge: number;
  /** The pins in order, home last. */
  pins: Array<{ kind: 'stop' | 'home'; i: number; x: number }>;
}

/** Where the bar's stops and ticks stand. Null on a track that is not a route (the rolled steps' even slots stay for a track set by hand). */
export function routeBar(g: Game): RouteBar | null {
  if (!routed(g)) return null;
  const z = g.zone;
  const N = z.track.length;
  const yds: number[] = [];
  let total = 0;
  for (let i = 0; i < N; i++) {
    const y = z.track[i].met ? 0 : stopYards(g, i);
    yds.push(y);
    total += y;
  }
  const x = new Array<number>(N).fill(0);
  const stops: number[] = [];
  let cum = 0;
  let pending: number[] = [];
  const at = (v: number) => (total > 0 ? v / total : 1);
  for (let i = 0; i < N; i++) {
    if (z.track[i].met) { pending.push(i); continue; }
    const x0 = cum;
    cum += yds[i];
    pending.forEach((m, j) => { x[m] = at(x0 + ((j + 1) / (pending.length + 1)) * yds[i]); });
    pending = [];
    x[i] = at(cum);
    stops.push(i);
  }
  // (Met fights after the last stop, as the track ends: on the home stretch.)
  pending.forEach((m) => { x[m] = 1; });
  const cur = stops.findIndex((i) => i >= z.outing);
  const c = cur < 0 ? stops.length : cur;
  const last = Math.min(stops.length - 1, c + CONFIG.zone.route.ahead);
  const seen = z.track.map((n, i) => {
    if (i < z.outing || n.done) return true;
    const o = n.met ? stops.findIndex((s) => s > i) : stops.indexOf(i);
    return o < 0 || o <= c + CONFIG.zone.route.ahead;
  });
  const edge = last >= 0 && c + CONFIG.zone.route.ahead < stops.length - 1 ? x[stops[last]] : 1;
  const pins: RouteBar['pins'] = stops.map((i) => ({ kind: 'stop' as const, i, x: x[i] }));
  pins.push({ kind: 'home', i: N, x: 1 });
  return { x, seen, stops, edge, pins };
}

/** The bar's caption when the route is not the log's: a Quêtes outing that fell back to a grind, or a stuck route (null otherwise). */
export function routeCaption(g: Game): string | null {
  const z = g.zone;
  if (!routed(g)) return null;
  const grind: OutingNode | undefined = z.track.slice(z.outing).find((n) => n.grind && n.mob) ?? z.track.find((n) => n.grind && n.mob);
  const name = grind?.mob?.name;
  // A pending order is the next stop (issue #500).
  const o = g.player.mapOrder;
  if (o && z.track.slice(z.outing).some((n) => n.order)) return tr`Prochain : ${orderLabel(g, o)}`;
  if (z.stuck) return name ? tr`Itinéraire bloqué : chasse ${name}` : tr('Itinéraire bloqué');
  if (g.player.outingGoal.kind === 'quests' && name && z.track.slice(z.outing).every((n) => n.grind || n.met)) return tr`Chasse : ${name} (rien à faire au journal)`;
  return null;
}
