import { tr } from '../i18n/index.ts';
import type { CityId, Content, Person, ReputationDef } from '../content/types.ts';
import { CONFIG } from './config.ts';
import type { Game } from './game.ts';
import { sideOf } from './zone/walk.ts';
import type { TownPage } from './zone/types.ts';
import { TOWN_PAGES } from './zone/types.ts';
import { bgFactionOfZone, factionClosed, factionOfZone } from './reputation.ts';

/*
 * The towns (issue #502, docs/sim/towns.md): every inn, every flight master's camp and the six capitals, each with the people of service who stand in it.
 * A faction's quartermaster who stands in none of them has an outpost of his own (`kind: 'quartermaster'`, issue #516): never a night's town, only the player's order goes there.
 * Pure and Game-free: built from `ZoneDef.people` and the flight network, once per content. A town offers only what Classic has there: its pages are
 * the ones whose person stands in it (a later step reads `people`).
 */

export interface Town {
  /** `town:inn:<entry>`, `town:flight:<entry>`, `town:repair:<entry>`, `town:city:<id>` or `town:qm:<entry>` (a quartermaster's outpost). */
  id: string;
  zone: string;
  kind: 'inn' | 'flight' | 'repair' | 'city' | 'quartermaster';
  city?: CityId;
  name: string;
  at: [number, number];
  side?: 'alliance' | 'horde';
  people: Person[];
}

/** The capitals' names: the client's French ones, as the world's names have them (tools/names). */
export const CITY_NAMES: Record<CityId, string> = {
  orgrimmar: tr('Orgrimmar'),
  undercity: tr('Fossoyeuse'),
  thunderbluff: tr('Les Pitons-du-Tonnerre'),
  stormwind: tr('Hurlevent'),
  ironforge: tr('Forgefer'),
  darnassus: tr('Darnassus'),
};

const CITY_SIDES: Record<CityId, 'alliance' | 'horde'> = {
  orgrimmar: 'horde',
  undercity: 'horde',
  thunderbluff: 'horde',
  stormwind: 'alliance',
  ironforge: 'alliance',
  darnassus: 'alliance',
};

const cache = new WeakMap<Content, Town[]>();

const dist = (a: readonly [number, number], b: readonly [number, number]): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
const compatible = (a?: 'alliance' | 'horde', b?: 'alliance' | 'horde'): boolean => !a || !b || a === b;
const has = (p: Person, role: Person['roles'][number]): boolean => p.roles.includes(role);

function nearest(towns: Town[], p: Person, maxYd: number): Town | null {
  let best: Town | null = null;
  let bestD = maxYd;
  for (const t of towns) {
    if (!compatible(t.side, p.side)) continue;
    const d = dist(t.at, p.at);
    if (d <= bestD) {
      best = t;
      bestD = d;
    }
  }
  return best;
}

/** A town's name: the place its anchor stands in (the client's subzone, `Person.place`), else the name of the flight node of its zone within `towns.joinYd`, else the anchor's own (#515). */
function nameFor(content: Content, zone: string, anchor: Person): string {
  if (anchor.place) return anchor.place;
  let best: string | null = null;
  let bestD: number = CONFIG.towns.joinYd;
  for (const n of content.flights?.nodes ?? []) {
    if (n.zone !== zone) continue;
    const d = dist(n.at, anchor.at);
    if (d <= bestD) {
      best = n.name;
      bestD = d;
    }
  }
  return best ? best.split(',')[0]!.trim() : anchor.name;
}

/** Every town of the world: the capitals, then the inns, then the flight masters' camps, in the order of the zones and of their people. */
export function buildTowns(content: Content): Town[] {
  const hit = cache.get(content);
  if (hit) return hit;
  const { peopleYd, joinYd } = CONFIG.towns;
  const out: Town[] = [];

  // The capitals: their people stand inside a neighbouring zone's box.
  const cities = new Map<CityId, { zone: string; people: Person[] }>();
  for (const z of content.zones) {
    for (const p of z.people ?? []) {
      if (!p.city) continue;
      const c = cities.get(p.city) ?? { zone: z.id, people: [] };
      c.people.push(p);
      cities.set(p.city, c);
    }
  }
  const cityTowns: Town[] = [];
  for (const [city, c] of cities) {
    const anchor = c.people.find((p) => has(p, 'innkeeper')) ?? c.people.find((p) => has(p, 'flight'));
    const at: [number, number] = anchor
      ? [anchor.at[0], anchor.at[1]]
      : [c.people.reduce((s, p) => s + p.at[0], 0) / c.people.length, c.people.reduce((s, p) => s + p.at[1], 0) / c.people.length];
    cityTowns.push({ id: `town:city:${city}`, zone: c.zone, kind: 'city', city, name: CITY_NAMES[city], at, side: CITY_SIDES[city], people: c.people });
  }
  out.push(...cityTowns);

  for (const z of content.zones) {
    const free = (z.people ?? []).filter((p) => !p.city);
    const inns: Town[] = [];
    const camps: Town[] = [];
    const repairs: Town[] = [];
    const used = new Set<Person>();
    // Inns: every innkeeper outside a capital.
    for (const p of free) {
      if (!has(p, 'innkeeper')) continue;
      used.add(p);
      inns.push({ id: `town:inn:${p.entry}`, zone: z.id, kind: 'inn', name: nameFor(content, z.id, p), at: [p.at[0], p.at[1]], side: p.side, people: [p] });
    }
    // Flight masters: the nearest inn within joinYd takes them, else they anchor a camp of their own.
    for (const p of free) {
      if (!has(p, 'flight') || used.has(p)) continue;
      used.add(p);
      const inn = nearest(inns, p, joinYd);
      if (inn) inn.people.push(p);
      else camps.push({ id: `town:flight:${p.entry}`, zone: z.id, kind: 'flight', name: nameFor(content, z.id, p), at: [p.at[0], p.at[1]], side: p.side, people: [p] });
    }
    const here = [...inns, ...camps];
    // Everyone else joins the nearest town within peopleYd.
    for (const p of free) {
      if (used.has(p)) continue;
      const t = nearest(here, p, peopleYd);
      if (t) {
        t.people.push(p);
        used.add(p);
      }
    }
    // A side with neither an inn nor a flight master here: a repairer's camp is its town, with the people left standing around it.
    for (const side of ['alliance', 'horde'] as const) {
      if (here.some((t) => compatible(t.side, side))) continue;
      for (const p of free) {
        if (used.has(p) || !has(p, 'repair') || !compatible(p.side, side)) continue;
        const camp = nearest(repairs, p, peopleYd);
        if (camp) {
          camp.people.push(p);
          used.add(p);
          continue;
        }
        const t: Town = { id: `town:repair:${p.entry}`, zone: z.id, kind: 'repair', name: p.name, at: [p.at[0], p.at[1]], side: p.side, people: [p] };
        used.add(p);
        repairs.push(t);
        here.push(t);
        for (const q of free) if (!used.has(q) && compatible(t.side, q.side) && dist(t.at, q.at) <= peopleYd) { t.people.push(q); used.add(q); }
      }
    }
    // A quartermaster in no town (Timbermaw Hold's in Felwood): an outpost of his own, the ones within peopleYd of him with him.
    const posts: Town[] = [];
    for (const p of free) {
      if (used.has(p) || !has(p, 'quartermaster')) continue;
      used.add(p);
      const post = nearest(posts, p, peopleYd);
      if (post) post.people.push(p);
      else posts.push({ id: `town:qm:${p.entry}`, zone: z.id, kind: 'quartermaster', name: p.place ?? p.name, at: [p.at[0], p.at[1]], side: p.side, people: [p] });
    }
    out.push(...here, ...posts);
  }
  cache.set(content, out);
  return out;
}

export const zoneTowns = (content: Content, zoneId: string): Town[] => buildTowns(content).filter((t) => t.zone === zoneId);
export const townById = (content: Content, id: string): Town | null => buildTowns(content).find((t) => t.id === id) ?? null;

/** A town the hero's side may use: it has no side, or his. */
export const usableTown = (g: Game, t: Town): boolean => !t.side || t.side === sideOf(g);
/** A person the hero's side may use. */
export const usablePerson = (g: Game, p: Person): boolean => !p.side || p.side === sideOf(g);

const trainsOf = (p: Person) => p.trains;

/** The faction quartermasters (#516) among some people that the hero's side may use and that serve a faction open to him (sells or takes). */
export const quartermastersAmong = (g: Game, people: readonly Person[]): Person[] =>
  people.filter((p) => has(p, 'quartermaster') && usablePerson(g, p) && [...(p.sells ?? []), ...(p.takes ?? [])].some((f) => !factionClosed(g, f)));

const served = new WeakMap<Content, Set<string>>();
/** The factions a quartermaster of the world serves (sells or takes), in a zone, a town or an instance. */
function quartermasterFactions(content: Content): Set<string> {
  let set = served.get(content);
  if (!set) {
    set = new Set();
    const people = [...content.zones, ...content.dungeons, ...content.raids].flatMap((x) => x.people ?? []);
    for (const p of people) if (has(p, 'quartermaster')) for (const f of [...(p.sells ?? []), ...(p.takes ?? [])]) set.add(f);
    served.set(content, set);
  }
  return set;
}

/**
 * The zone's own faction when no quartermaster of the world serves it (the capitals' reputations: Stormwind, Ironforge, Thunder Bluff…): the tabard and the mount discount have no person in the data,
 * so the page stays in the zone's towns as before (#516). Null for a faction with a quartermaster: his place holds the page.
 */
export function zoneFactionWithoutQuartermaster(g: Game, zoneId: string): ReputationDef | null {
  const f = factionOfZone(g, g.content.zones.find((z) => z.id === zoneId));
  return f && !quartermasterFactions(g.content).has(f.id) ? f : null;
}

/** The Town window's pages open in a town: each is open when a person the hero may use stands there (Classic's own towns offer only what stands in them). */
export function townPages(g: Game, town: Town): TownPage[] {
  // An outpost holds its quartermaster's page alone (Gorn One Eye is a vendor too, but there is no street to sell on).
  if (town.kind === 'quartermaster') return quartermastersAmong(g, town.people).length ? ['emissary'] : [];
  const who = town.people.filter((p) => usablePerson(g, p));
  const role = (r: Person['roles'][number]): boolean => who.some((p) => has(p, r));
  const open = (page: TownPage): boolean => {
    switch (page) {
      case 'inn': return role('innkeeper');
      case 'forge': return role('repair');
      case 'merchant': return role('vendor');
      case 'guild': return role('guild');
      // The faction quartermaster's page (#516): where one stands, and the zone's towns for a zone faction no quartermaster serves (and for the battlegrounds' goods, sold in such a zone).
      case 'emissary': return quartermastersAmong(g, town.people).length > 0 || zoneFactionWithoutQuartermaster(g, town.zone) !== null || bgFactionOfZone(g, town.zone) !== null;
      case 'quartermaster': return town.kind === 'city';
      case 'stables': return role('stable');
      case 'trainer': return who.some((p) => { const t = trainsOf(p); return !!t && typeof t === 'object' && 'class' in t && t.class === g.player.cls; });
      case 'professions': return who.some((p) => { const t = trainsOf(p); return !!t && typeof t === 'object' && ('profession' in t || 'skill' in t); });
      case 'dummy': return town.kind === 'city';
    }
  };
  return TOWN_PAGES.filter(open);
}

type Pt = readonly [number, number];

/**
 * The nearest town the hero may use that holds one of `need`'s pages (null: any town). First in the zone, then in the zones of the same continent, then anywhere.
 * `from` is a point of the zone `zoneId`'s own continent.
 */
export function nearestTown(g: Game, from: Pt, zoneId: string, need: readonly TownPage[] | null): Town | null {
  // (An outpost is never the nearest town: only the player's order goes to one.)
  return nearestAmong(g, from, zoneId, buildTowns(g.content).filter((t) => t.kind !== 'quartermaster' && usableTown(g, t) && (need === null || townPages(g, t).some((p) => need.includes(p)))));
}

/** The nearest of `pool` from `from`: first in the zone, then in the zones of the same continent, then anywhere. */
export function nearestAmong(g: Game, from: Pt, zoneId: string, pool: Town[]): Town | null {
  const zones = g.content.zones;
  const mapOf = (id: string) => zones.find((z) => z.id === id)?.extent?.map;
  const map = mapOf(zoneId);
  const pick = (list: Town[]): Town | null => {
    let best: Town | null = null;
    let bestD = Infinity;
    for (const t of list) {
      const d = dist(t.at, from);
      if (d < bestD) {
        best = t;
        bestD = d;
      }
    }
    return best;
  };
  return (
    pick(pool.filter((t) => t.zone === zoneId)) ??
    pick(pool.filter((t) => map !== undefined && mapOf(t.zone) === map)) ??
    pick(pool)
  );
}
