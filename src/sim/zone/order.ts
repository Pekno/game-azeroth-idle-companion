import { CONFIG } from '../config.ts';
import { zoneById } from '../../content/index.ts';
import type { QuestDef, Spot, ZoneDef } from '../../content/types.ts';
import type { Game } from '../game.ts';
import { questEntry, questLogged, repOpen } from '../quests.ts';
import { questOpensAt } from '../levels.ts';
import { townById, usableTown } from '../towns.ts';
import { ORDER_KINDS, type MapOrder } from './types.ts';
import { tripTo } from './route.ts';
import { pullPool } from './mobs.ts';
import { zoneMob } from './quests.ts';
import { listedZone, offersAt, enderZones } from './where.ts';
import { placeSpots, sideOf } from './walk.ts';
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
  if (g.mode !== 'zone') return 'Termine d’abord ton donjon.';
  const zd = zoneById(g.content, ask.zone);
  if (!zd) return 'Zone inconnue.';
  const own = zd.id === g.player.zone;
  if (!own && !tripTo(g, zd)) return `Aucun chemin connu jusqu’à ${zd.name}.`;
  const L = g.player.level;
  if (ask.kind === 'giver') {
    const offers = offersAt(g, zd).filter((q) => nearSpots(ask.at, placeSpots(g, q.at?.giver, (listedZone(g, q) ?? zd).id, zd.id)));
    if (offers.some((q) => !questLogged(g, questEntry(q)) && !g.zone.log.some((t) => t.plan.def === q))) return null;
    const near = giversNear(g, zd, ask.at).filter((q) => !g.player.questsDone.includes(questEntry(q)));
    if (!near.length) return 'Rien à prendre ici.';
    if (near.some((q) => questLogged(g, questEntry(q)) || g.zone.log.some((t) => t.plan.def === q))) return 'Déjà pris.';
    const lows = near.filter((q) => L < questOpensAt(q));
    if (lows.length) return `Niveau ${Math.min(...lows.map(questOpensAt))} requis.`;
    if (near.some((q) => !repOpen(g, q))) return 'Réputation insuffisante.';
    return 'Rien à prendre ici.';
  }
  if (ask.kind === 'ender') {
    const ready = g.zone.log.filter((t) => t.done && enderZones(g, t.plan.def, t.zone).includes(zd.id) && nearSpots(ask.at, placeSpots(g, t.plan.def.at?.ender, t.zone, zd.id)));
    return ready.length ? null : 'Rien à rendre ici.';
  }
  if (ask.kind === 'objective') {
    const t = g.zone.log.find((x) => x.plan.quest === ask.quest);
    return t && !t.done ? null : 'Objectif déjà rempli.';
  }
  if (ask.kind === 'camp' || ask.kind === 'rare') {
    if (!ask.mob) return 'Aucun monstre à cet endroit.';
    if (own) {
      const ok = ask.kind === 'rare' ? !!zoneMob(zd, ask.mob) : pullPool(g).some((m) => m.id === ask.mob) || !!zoneMob(zd, ask.mob);
      if (!ok) return 'Aucun monstre à cet endroit.';
    }
    return null;
  }
  if (ask.kind === 'town') {
    const t = ask.town ? townById(g.content, ask.town) : null;
    return t && usableTown(g, t) ? null : 'Cette ville n’est pas ouverte à ton camp.';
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
    case 'giver': return `Prendre les quêtes à ${town?.name ?? zname}`;
    case 'ender': return `Rendre les quêtes à ${town?.name ?? zname}`;
    case 'objective': return `⚔ ${zname}, « ${quest ?? 'quête'} »`;
    case 'camp': return `⚔ ${zname}, ${mob ?? 'camp'}`;
    case 'rare': return `Traquer ${mob ?? 'un rare'} (${zname})`;
    case 'town': return `Aller à ${town?.name ?? zname}`;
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
    const label = orderLabel(g, pending);
    p.mapOrder = null;
    g.say(`Ordre annulé : ${label}.`, 'dim');
    g.emit({ type: 'order', state: 'cancel' });
    g.touch('tracker', 'save');
    return false;
  }
  const why = orderBlock(g, ask);
  if (why) {
    g.say(why, 'red');
    return !!pending;
  }
  if (ask.zone !== p.zone && !travelTo(g, ask.zone) && g.zone.travel?.to !== ask.zone) {
    g.say('Tu ne peux pas partir maintenant.', 'red');
    return !!pending;
  }
  p.mapOrder = { ...ask, at: [ask.at[0], ask.at[1]], deaths: 0 };
  g.say(`Ordre : ${orderLabel(g, p.mapOrder)}`, 'gold');
  g.emit({ type: 'order', state: 'given' });
  g.touch('tracker', 'save');
  return true;
}
