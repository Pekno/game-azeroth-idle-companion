import type { CityId, Content, Person } from '../content/types.ts';
import { CONFIG } from './config.ts';

/*
 * The towns (issue #502, docs/sim/towns.md): every inn, every flight master's camp and the six capitals, each with the people of service who stand in it.
 * Pure and Game-free: built from `ZoneDef.people` and the flight network, once per content. A town offers only what Classic has there: its pages are
 * the ones whose person stands in it (a later step reads `people`).
 */

export interface Town {
  /** `town:inn:<entry>`, `town:flight:<entry>`, `town:repair:<entry>` or `town:city:<id>`. */
  id: string;
  zone: string;
  kind: 'inn' | 'flight' | 'repair' | 'city';
  city?: CityId;
  name: string;
  at: [number, number];
  side?: 'alliance' | 'horde';
  people: Person[];
}

/** Classic's names of the capitals. */
export const CITY_NAMES: Record<CityId, string> = {
  orgrimmar: 'Orgrimmar',
  undercity: 'Undercity',
  thunderbluff: 'Thunder Bluff',
  stormwind: 'Stormwind City',
  ironforge: 'Ironforge',
  darnassus: 'Darnassus',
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

function nameFor(content: Content, zone: string, anchor: Person): string {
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
      nearest(here, p, peopleYd)?.people.push(p);
    }
    out.push(...here);
  }
  cache.set(content, out);
  return out;
}
