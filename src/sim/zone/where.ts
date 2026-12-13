import type { Content } from '../../content/index.ts';
import type { Place, QuestDef, ZoneDef } from '../../content/types.ts';
import type { FlightSide } from '../../content/types/flights.ts';
import { nearestNode } from '../flights.ts';
import type { Game } from '../game.ts';
import { questEntry, questFits, questReadyOne, questZone, questsReady } from '../quests.ts';
import { sideOf } from './walk.ts';

/*
 * Where a quest's giver and ender stand, as zones (issue #339, step 3): the planner's index, and the one rule the loop uses to say that a hand-in or an offer is « here ».
 * A place in a zone is that zone; a place outside every zone (a capital's street, `Place.map` with no zone) stands at the zone of the nearest flight master of the hero's side on
 * its continent (a stop with no grid and no monster: Orgrimmar's street is Durotar's Town for the loop; the least that works, 17 quests of 995 for the Horde, none for the Alliance); a step
 * the dump gives no place for stands at the zone that lists the quest (its Town). Pure, read once per content and side.
 */

const hosts = new WeakMap<Content, Map<string, string | null>>();

/** The zone that hosts a capital's street: the zone of the side's nearest master on the continent, else the zone whose middle is nearest. */
export function hostZone(content: Content, side: FlightSide, map: number, at: readonly number[]): string | null {
  let m = hosts.get(content);
  if (!m) hosts.set(content, (m = new Map()));
  const key = `${side}|${map}|${Math.round(at[0])}|${Math.round(at[1])}`;
  if (m.has(key)) return m.get(key)!;
  let zone: string | null = nearestNode(content, side, map, at)?.zone ?? null;
  if (!zone) {
    let best = Infinity;
    for (const z of content.zones) {
      const x = z.extent;
      if (!x || x.map !== map) continue;
      const d = Math.hypot((x.box[0] + x.box[2]) / 2 - at[0], (x.box[1] + x.box[3]) / 2 - at[1]);
      if (d < best) [best, zone] = [d, z.id];
    }
  }
  m.set(key, zone);
  return zone;
}

/** The zones where the places of a step stand, `listed` (the quest's own zone) when it has none: never empty. */
export function placeZones(content: Content, side: FlightSide, places: readonly Place[] | undefined, listed: string): string[] {
  if (!places?.length) return [listed];
  const out: string[] = [];
  for (const p of places) {
    const z = p.map !== undefined ? hostZone(content, side, p.map, p.at[0] ?? [0, 0]) : (p.zone ?? listed);
    if (z && !out.includes(z)) out.push(z);
  }
  return out.length ? out : [listed];
}

interface Ends {
  giver: string[];
  ender: string[];
}
const ends = new WeakMap<QuestDef, Partial<Record<FlightSide, Ends>>>();

/** Where a quest is given and handed in, for a side (the quest is listed in `listed`). */
export function endsOf(content: Content, side: FlightSide, def: QuestDef, listed: string): Ends {
  let bySide = ends.get(def);
  if (!bySide) ends.set(def, (bySide = {}));
  return (bySide[side] ??= { giver: placeZones(content, side, def.at?.giver, listed), ender: placeZones(content, side, def.at?.ender ?? def.at?.giver, listed) });
}

/** The zones where the hero can be given the quest (listed in `listed`). */
export const giverZones = (g: Game, def: QuestDef, listed: string): string[] => endsOf(g.content, sideOf(g), def, listed).giver;
/** The zones where the quest is handed in. */
export const enderZones = (g: Game, def: QuestDef, listed: string): string[] => endsOf(g.content, sideOf(g), def, listed).ender;

const givers = new WeakMap<Content, Partial<Record<FlightSide, Map<string, { def: QuestDef; zone: ZoneDef }[]>>>>();

/** The quests of the world a side is given in a zone, whichever zone lists them: those listed there first (the list's order), then the others. */
function giversIn(content: Content, side: FlightSide): Map<string, { def: QuestDef; zone: ZoneDef }[]> {
  let by = givers.get(content);
  if (!by) givers.set(content, (by = {}));
  let m = by[side];
  if (m) return m;
  m = new Map();
  const add = (zone: string, e: { def: QuestDef; zone: ZoneDef }): void => {
    const l = m!.get(zone);
    if (l) l.push(e);
    else m!.set(zone, [e]);
  };
  for (const pass of [0, 1]) {
    for (const z of content.zones) {
      for (const q of z.quests) {
        if (q.side && q.side !== side) continue;
        for (const at of endsOf(content, side, q, z.id).giver) if ((at === z.id) === (pass === 0)) add(at, { def: q, zone: z });
      }
    }
  }
  by[side] = m;
  return m;
}

/**
 * The quests a giver in `zd` offers the hero now, in the order the loop offers them: those the zone lists whose giver stands there (or has no place), by `questsReady`'s own order, then the
 * quests other zones list whose giver stands here (a quest of Stormwind given in Elwynn). A quest listed here whose giver stands in another zone is offered there, not here.
 */
export function offersAt(g: Game, zd: ZoneDef): QuestDef[] {
  const side = sideOf(g);
  const here = giversIn(g.content, side).get(zd.id) ?? [];
  const own = new Set(here.filter((e) => e.zone.id === zd.id).map((e) => e.def));
  const out = questsReady(g, zd).filter((q) => own.has(q));
  for (const e of here) if (e.zone.id !== zd.id && questFits(g, e.def) && questReadyOne(g, e.def, e.zone)) out.push(e.def);
  return out;
}

/** The zone that lists a quest, by its def. */
export const listedZone = (g: Game, def: QuestDef): ZoneDef | undefined => questZone(g.content, questEntry(def)) ?? undefined;

/** Does the quest's ender stand in the zone the hero is in (a quest listed in `listed`)? */
export const enderHere = (g: Game, def: QuestDef, listed: string): boolean => enderZones(g, def, listed).includes(g.player.zone);

/** Does the quest's giver stand in this zone? */
export const giverHere = (g: Game, def: QuestDef, listed: string): boolean => giverZones(g, def, listed).includes(g.player.zone);
