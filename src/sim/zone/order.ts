import { tr } from '../../i18n/index.ts';
import { CONFIG } from '../config.ts';
import { zoneById } from '../../content/index.ts';
import type { QuestDef, Spot, ZoneDef } from '../../content/types.ts';
import type { Game } from '../game.ts';
import { questEntry, questLogged, repOpen } from '../quests.ts';
import { questOpensAt } from '../levels.ts';
import { townById, usableTown } from '../towns.ts';
import { ORDER_KINDS, type MapOrder, type OutingNode, type ZoneTask } from './types.ts';
import { tripTo } from './route.ts';
import { grindStops, refreshRoute } from './stops.ts';
import { sideNodes } from '../flights.ts';
import { zoneMob } from './quests.ts';
import { listedZone, offersAt, enderZones } from './where.ts';
import { placeSpots, sideOf, heroAt, heroNow, realWalks, type Pt } from './walk.ts';
import { travelTo } from './travel.ts';

/*
 * The orders of the zone map (issue #500): a click on a mark is one order, kept in `Player.mapOrder`, that goes ahead of the outing's route. This file is the command (giving, replacing, cancelling,
 * refusing); the order's run on the track and its ends come after it. One order at a time: a new one replaces the pending one, a second click on the same mark cancels it.
 */

/** What a click asks: a `MapOrder` as it is given, with no death yet. */
export type MapOrderAsk = Omit<MapOrder, 'deaths'>;

const H = CONFIG.zone.walk.hubRadius;

/** The ask is a well-formed one (a command's payload comes from the UI, and from a journal). */
export function isOrderAsk(a: unknown): a is MapOrderAsk {
  const o = a as Partial<MapOrderAsk> | null;
  return (
    !!o &&
    typeof o === 'object' &&
    (ORDER_KINDS as readonly unknown[]).includes(o.kind) &&
    typeof o.zone === 'string' &&
    Array.isArray(o.at) &&
    o.at.length === 2 &&
    o.at.every((n) => typeof n === 'number' && Number.isFinite(n)) &&
    (o.quest === undefined || Number.isInteger(o.quest)) &&
    (o.mob === undefined || typeof o.mob === 'string') &&
    (o.point === undefined || Number.isInteger(o.point)) &&
    (o.town === undefined || typeof o.town === 'string')
  );
}

/** Are two asks the same mark: kind, zone, quest, town and monster, and the place within a hub's reach. */
export const sameOrder = (a: MapOrderAsk, b: MapOrderAsk): boolean =>
  a.kind === b.kind && a.zone === b.zone && a.quest === b.quest && a.town === b.town && a.mob === b.mob && Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1]) <= H;

/** Is the place within a hub's reach of a spot of the list, or is the list empty (a giver with no place is « anywhere there »). */
const nearSpots = (at: readonly number[], spots: readonly Spot[]): boolean => !spots.length || spots.some((s) => Math.hypot(s[0] - at[0], s[1] - at[1]) - s[2] <= H);

const questOf = (zd: ZoneDef, entry: number | undefined): QuestDef | undefined => (entry === undefined ? undefined : zd.quests.find((q) => questEntry(q) === entry));

/** The quests of the zone (or of the others' it hosts) whose giver stands at the place. */
function giversNear(g: Game, zd: ZoneDef, at: readonly number[]): QuestDef[] {
  const out: QuestDef[] = [];
  for (const z of g.content.zones) {
    for (const q of z.quests) {
      if (q.side && q.side !== sideOf(g)) continue;
      if (!q.at?.giver?.length) continue;
      if (!listedHere(g, q, z, zd)) continue;
      if (nearSpots(at, placeSpots(g, q.at.giver, z.id, zd.id))) out.push(q);
    }
  }
  return out;
}

/** The quest listed in `z` is given in `zd` (its giver's zone). */
const listedHere = (g: Game, q: QuestDef, z: ZoneDef, zd: ZoneDef): boolean => z.id === zd.id || (listedZone(g, q) ?? z).id === z.id;

/** The French refusal of an ask, or null when the hero can do it (the same rules the route and the givers read). */
export function orderBlock(g: Game, ask: MapOrderAsk): string | null {
  if (g.mode !== 'zone') return tr('Termine d’abord ton donjon.');
  const zd = zoneById(g.content, ask.zone);
  if (!zd) return tr('Zone inconnue.');
  const own = zd.id === g.player.zone;
  // In flight the hero is still of the origin zone until he lands: an order for it would sit on no track.
  if (own && g.zone.phase === 'travel') return tr('Tu es en vol.');
  if (!own && !tripTo(g, zd)) return tr`Aucun chemin connu jusqu’à ${zd.name}.`;
  const L = g.player.level;
  if (ask.kind === 'giver') {
    const offers = offersAt(g, zd).filter((q) => nearSpots(ask.at, placeSpots(g, q.at?.giver, (listedZone(g, q) ?? zd).id, zd.id)));
    if (offers.some((q) => !questLogged(g, questEntry(q)) && !g.zone.log.some((t) => t.plan.def === q))) return null;
    const near = giversNear(g, zd, ask.at).filter((q) => !g.player.questsDone.includes(questEntry(q)));
    if (!near.length) return tr('Rien à prendre ici.');
    if (near.some((q) => questLogged(g, questEntry(q)) || g.zone.log.some((t) => t.plan.def === q))) return tr('Déjà pris.');
    const lows = near.filter((q) => L < questOpensAt(q));
    if (lows.length) return tr`Niveau ${Math.min(...lows.map(questOpensAt))} requis.`;
    if (near.some((q) => !repOpen(g, q))) return tr('Réputation insuffisante.');
    return tr('Rien à prendre ici.');
  }
  if (ask.kind === 'ender') {
    const ready = g.zone.log.filter((t) => t.done && enderZones(g, t.plan.def, t.zone).includes(zd.id) && nearSpots(ask.at, placeSpots(g, t.plan.def.at?.ender, t.zone, zd.id)));
    return ready.length ? null : tr('Rien à rendre ici.');
  }
  if (ask.kind === 'objective') {
    const t = g.zone.log.find((x) => x.plan.quest === ask.quest);
    return t && !t.done ? null : tr('Objectif déjà rempli.');
  }
  if (ask.kind === 'camp' || ask.kind === 'rare') {
    if (!ask.mob) return tr('Aucun monstre à cet endroit.');
    if (own) {
      // The planner's ban (the pull pool) does not bind the player: any monster of the zone can be ordered.
      const ok = !!zoneMob(zd, ask.mob);
      if (!ok) return tr('Aucun monstre à cet endroit.');
    }
    return null;
  }
  if (ask.kind === 'town') {
    const t = ask.town ? townById(g.content, ask.town) : null;
    return t && usableTown(g, t) ? null : tr('Cette ville n’est pas ouverte à ton camp.');
  }
  return null;
}

/** The words of an order, in French, shared by the chat, the map's strip and the outing bar: « ⚔ Razormane Grounds, « Encroachment » », « Prendre les quêtes à Razor Hill », « Aller à Orgrimmar ». */
export function orderLabel(g: Game, o: Pick<MapOrder, 'kind' | 'zone' | 'quest' | 'mob' | 'town' | 'at'>): string {
  const zd = zoneById(g.content, o.zone);
  const zname = zd?.name ?? o.zone;
  const town = o.town ? townById(g.content, o.town) : null;
  const quest = zd ? questOf(zd, o.quest)?.name : undefined;
  const mob = zd && o.mob ? zoneMob(zd, o.mob)?.name : undefined;
  switch (o.kind) {
    case 'giver': return tr`Prendre les quêtes à ${town?.name ?? zname}`;
    case 'ender': return tr`Rendre les quêtes à ${town?.name ?? zname}`;
    case 'objective': return tr`⚔ ${zname}, « ${quest ?? tr('quête')} »`;
    case 'camp': return `⚔ ${zname}, ${mob ?? 'camp'}`;
    case 'rare': return tr`Traquer ${mob ?? tr('un rare')} (${zname})`;
    case 'town': return tr`Aller à ${town?.name ?? zname}`;
  }
}

/**
 * Gives an order (the player's click), or cancels the pending one: `null`, or an ask equal to the pending order, cancels; a refused ask is a red chat line and changes nothing; any other replaces the
 * pending order. For another zone's mark the trip is asked first (`travelTo`) and the order kept. Returns whether an order is pending after the call.
 */
export function giveOrder(g: Game, ask: MapOrderAsk | null): boolean {
  const p = g.player;
  const pending = p.mapOrder;
  if (ask === null || (pending && sameOrder(pending, ask))) {
    if (!pending) return false;
    endOrder(g, 'cancel');
    return false;
  }
  const why = orderBlock(g, ask);
  if (why) {
    g.say(why, 'red');
    return !!pending;
  }
  if (ask.zone !== p.zone && !travelTo(g, ask.zone) && g.zone.travel?.to !== ask.zone) {
    g.say(tr('Tu ne peux pas partir maintenant.'), 'red');
    return !!pending;
  }
  // The order it replaces leaves the track first (no say: the new line follows).
  if (pending) dropOrderNodes(g);
  // A trip asked and not yet begun (a fight under way) gives way to an order of this zone: else the hero would fly off with the order never put on the track.
  if (ask.zone === p.zone && g.zone.travel && g.zone.phase !== 'travel') {
    g.zone.travel = null;
    g.say(tr('Tu restes où tu es.'), 'dim');
  }
  p.mapOrder = { ...ask, at: [ask.at[0], ask.at[1]], deaths: 0 };
  g.say(tr`Ordre : ${orderLabel(g, p.mapOrder)}`, 'gold');
  g.emit({ type: 'order', state: 'given' });
  g.touch('tracker', 'save');
  applyOrder(g);
  return true;
}

/* ---------- the order on the track (issue #500, step 4) ---------- */

/** The game time an order's objective step began (a step that ends in no time at all made no progress: `markStep` ends the order instead of asking it again). Runtime. */
const startedAt = new WeakMap<OutingNode, number>();
export const orderStartedAt = (node: OutingNode): number | undefined => startedAt.get(node);
export const orderStarted = (node: OutingNode, time: number): void => void startedAt.set(node, time);

/** The log's task the order's objective works, or null: not in the log, or done. */
export function orderTask(g: Game, o: Pick<MapOrder, 'quest'>): ZoneTask | null {
  return g.zone.log.find((t) => t.plan.quest === o.quest && !t.done) ?? null;
}

/** The place the town order walks to: the town's flight master of the hero's side within the town's reach when it has one (so he is learned by passing), else the town's own place. */
function townAt(g: Game, town: string, from: Pt): Pt | null {
  const t = townById(g.content, town);
  if (!t) return null;
  const map = g.zoneDef().extent?.map;
  const masters = map === undefined || t.zone !== g.player.zone ? [] : sideNodes(g.content, sideOf(g), map).filter((n) => Math.hypot(n.at[0] - t.at[0], n.at[1] - t.at[1]) <= CONFIG.towns.joinYd);
  masters.sort((a, b) => Math.hypot(a.at[0] - from[0], a.at[1] - from[1]) - Math.hypot(b.at[0] - from[0], b.at[1] - from[1]));
  const at = masters[0]?.at ?? t.at;
  return [at[0], at[1]];
}

/** The nodes an order puts on the track (all marked `order` and `fresh`). Empty when the order cannot be played here (a monster or a quest gone). */
export function orderStop(g: Game, o: MapOrder): OutingNode[] {
  const zd = g.zoneDef();
  const at: [number, number] = [o.at[0], o.at[1]];
  const mark = (nodes: OutingNode[]): OutingNode[] => nodes.map((n) => ({ ...n, order: true, fresh: true }));
  switch (o.kind) {
    case 'giver': case 'ender': return mark([{ kind: 'quest', at }]);
    case 'objective': {
      const t = orderTask(g, o);
      return t ? mark([{ kind: 'objective', plan: t.plan, at }]) : [];
    }
    case 'camp': {
      const mob = o.mob ? zoneMob(zd, o.mob) : null;
      return mob ? mark(grindStops({ mob, at })) : [];
    }
    case 'rare': {
      const mob = o.mob ? zoneMob(zd, o.mob) : null;
      return mob ? mark([{ kind: 'rare', mob, at }]) : [];
    }
    case 'town': {
      const to = o.town ? townAt(g, o.town, realWalks(g) ? heroAt(g) : at) : null;
      return o.town && to ? mark([{ kind: 'town', town: o.town, at: to }]) : [];
    }
  }
}

/** Is an order node still ahead on the track (the one at `z.outing` being played included). */
const orderAhead = (g: Game): boolean => g.zone.track.slice(g.zone.outing).some((n) => n.order);

/**
 * Puts the pending order on the track ahead of the route, when it stands for this zone and none of its nodes is ahead yet. `now`: where the hero is (a walk drops its leg and stands the hero where he is; any other phase
 * puts the order after the step under way); `played`: a step was just counted done, the order goes where the next one was; `new`: a fresh outing, its first place. Never in the inn or on a trip.
 */
export function applyOrder(g: Game, when: 'now' | 'played' | 'new' = 'now'): void {
  const z = g.zone;
  const o = g.player.mapOrder;
  if (g.mode !== 'zone' || !o || o.zone !== g.player.zone || orderAhead(g)) return;
  if (when === 'now' && (z.travel || z.phase === 'inn' || z.phase === 'travel')) return;
  const nodes = orderStop(g, o);
  if (!nodes.length) return void endOrder(g, 'failed');
  let at = z.outing;
  if (when === 'now') {
    if (z.phase === 'wait') {
      const here = heroNow(g) ?? (realWalks(g) ? heroAt(g) : null);
      if (here) {
        z.at = [here[0], here[1]];
        z.atZone = g.player.zone;
      }
      z.leg = null;
      z.t = 0;
    } else if (z.track[z.outing]) at = z.outing + 1;
  }
  z.track.splice(at, 0, ...nodes);
  g.touch('tracker');
}

/** The order's nodes still ahead leave the track. The one being played (not in a walk) is left to finish as a plain stop; the one walked to takes the walk with it. */
function dropOrderNodes(g: Game): void {
  const z = g.zone;
  for (let i = z.track.length - 1; i >= z.outing; i--) {
    const n = z.track[i];
    if (!n.order) continue;
    if (i === z.outing && z.phase !== 'wait') delete n.order;
    else {
      z.track.splice(i, 1);
      if (i === z.outing) z.leg = null;
    }
  }
}

/** The order's job is done: an objective when its quest is done or gone; the others once their nodes have been played. */
export function orderDone(g: Game): boolean {
  const o = g.player.mapOrder;
  if (!o) return true;
  if (o.kind === 'objective') return !orderTask(g, o);
  return !orderAhead(g);
}

const WHY_LINE = {
  done: tr('Ordre terminé'),
  cancel: tr('Ordre annulé'),
  deaths: tr`Ordre abandonné : ${CONFIG.zone.death.outingMax} morts`,
  stuck: tr('Ordre abandonné : rien ne progresse'),
  failed: tr('Ordre abandonné : quête abandonnée'),
} as const;
export type OrderEnd = keyof typeof WHY_LINE;

/** The order ends: it leaves the player and the track, the route is made again from where the hero stands, the chat says how it ended. */
export function endOrder(g: Game, why: OrderEnd): void {
  const o = g.player.mapOrder;
  if (!o) return;
  const label = orderLabel(g, o);
  g.player.mapOrder = null;
  if (g.mode === 'zone') {
    dropOrderNodes(g);
    refreshRoute(g);
  }
  const head = WHY_LINE[why];
  g.say(why === 'done' || why === 'cancel' ? tr`${head} : ${label}.` : `${head} (${label}).`, why === 'done' ? 'gold' : 'dim');
  g.emit({ type: 'order', state: why });
  g.touch('tracker', 'save');
}
