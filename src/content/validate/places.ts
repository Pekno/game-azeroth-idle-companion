import { isNum, isObj, isStr, whole } from './context.ts';
import type { Obj, Validator } from './context.ts';

/*
 * Where things are (issue #284; optional until the import has run, as a bare test dump has none): each zone's `extent` (the box of its picture, in
 * yards) and its `places` (the innkeepers, flight masters and food or drink vendors), the nodes' `at`, the quests' `at` (giver, ender) and the goals'
 * `at`. Every position lies inside its zone's extent, or names another zone of the world (`zone`), or a continent when it is in none of them (`map`).
 * The importer gives a point a zone only when that zone's box holds it, and a cluster's centre is the mean of its points, so a centre is inside the box:
 * the tolerance is the rounding of a yard to a whole number.
 */
export const PLACE_TOLERANCE = 1;

/** The goals that can carry positions; `explore` alone may stand outside the quest's zone (the trigger's own place). */
const WITH_AT = ['kill', 'loot', 'gather', 'use', 'escort', 'explore'];
const FROM = ['object', 'drop', 'escort'];

export const places: Validator = (ctx) => {
  const { err, p } = ctx;
  const zones = Array.isArray(p.zones) ? p.zones.filter(isObj) : [];
  const boxes = new Map<string, { map: number; box: number[] }>();
  const placed = zones.some((z) => z.extent !== undefined);
  zones.forEach((z, i) => {
    const at = `zones[${i}]`;
    if (!placed) {
      if (z.places !== undefined) err(`${at}.places`, 'a world with no zone extent has no places');
      return;
    }
    const e = z.extent;
    if (!isObj(e) || !(e.map === 0 || e.map === 1) || !Array.isArray(e.box) || e.box.length !== 4 || !e.box.every(isNum) || !(e.box[0] < e.box[2]) || !(e.box[1] < e.box[3])) {
      return err(`${at}.extent`, 'expected { map: 0 | 1, box: [minX, minY, maxX, maxY] } with min < max');
    }
    boxes.set(String(z.id), { map: e.map as number, box: e.box as number[] });
  });
  if (!placed) {
    // Nothing is placed: no quest, goal or node may carry a position either.
    zones.forEach((z, i) => {
      for (const m of Array.isArray(z.mobs) ? z.mobs.filter(isObj) : []) if (m.at !== undefined) err(`zones[${i}].mobs`, `"${String(m.id)}" has positions in a world with no zone extent`);
      for (const n of Array.isArray(z.nodes) ? z.nodes.filter(isObj) : []) if (n.at !== undefined) err(`zones[${i}].nodes`, `"${String(n.id)}" has positions in a world with no zone extent`);
      for (const q of Array.isArray(z.quests) ? z.quests.filter(isObj) : []) if (q.at !== undefined) err(`zones[${i}].quests`, `"${String(q.id)}" has positions in a world with no zone extent`);
    });
    return;
  }

  const inside = (zone: string, x: number, y: number): boolean => {
    const b = boxes.get(zone)!.box;
    return x >= b[0] - PLACE_TOLERANCE && x <= b[2] + PLACE_TOLERANCE && y >= b[1] - PLACE_TOLERANCE && y <= b[3] + PLACE_TOLERANCE;
  };
  const spot = (at: string, s: unknown, zone: string | null): void => {
    if (!Array.isArray(s) || s.length !== 4 || !s.every(whole) || s[2] < 0 || s[3] < 1) return err(at, 'expected a spot [x, y, r, n] of whole numbers, r >= 0, n >= 1');
    if (zone !== null && !inside(zone, s[0], s[1])) err(at, `the spot (${s[0]}, ${s[1]}) lies outside the extent of ${zone}`);
  };
  /** A list of places for something of `own`'s zone; `anywhere`: it may name another zone or a continent (a giver, an ender, an area trigger). */
  const placeList = (at: string, list: unknown, own: string, anywhere: boolean): void => {
    if (!Array.isArray(list) || !list.length) return err(at, 'expected a non-empty list of places');
    list.forEach((pl, i) => {
      const a = `${at}[${i}]`;
      if (!isObj(pl) || !Array.isArray(pl.at) || !pl.at.length) return err(a, 'expected { zone?, map?, at: [spot, ...] }');
      if (pl.zone !== undefined && pl.map !== undefined) err(a, 'a place names a zone or a map, never both');
      let zone: string | null = own;
      if (pl.zone !== undefined) {
        if (!anywhere) err(a, 'an objective is done in its own zone: expected no zone');
        if (!isStr(pl.zone) || !boxes.has(pl.zone)) {
          err(`${a}.zone`, `unknown zone "${String(pl.zone)}"`);
          zone = null;
        } else if (pl.zone === own) err(`${a}.zone`, 'the quest\'s own zone is left out');
        else zone = pl.zone;
      } else if (pl.map !== undefined) {
        if (!anywhere) err(a, 'an objective is done in its own zone: expected no map');
        if (pl.map !== 0 && pl.map !== 1) err(`${a}.map`, `expected 0 or 1 (got ${String(pl.map)})`);
        zone = null;
      }
      pl.at.forEach((s, k) => spot(`${a}.at[${k}]`, s, zone));
    });
  };

  zones.forEach((z, i) => {
    const at = `zones[${i}]`;
    const id = String(z.id);
    if (!boxes.has(id)) return;
    /* --- the landmarks --- */
    const pl = z.places;
    if (!isObj(pl)) err(`${at}.places`, 'expected { inns, flights, vendors, graveyards }');
    else {
      for (const kind of ['inns', 'flights', 'vendors', 'graveyards']) {
        const list = (pl as Obj)[kind];
        if (!Array.isArray(list)) {
          err(`${at}.places.${kind}`, 'expected a list');
          continue;
        }
        list.forEach((m, k) => {
          const a = `${at}.places.${kind}[${k}]`;
          if (!isObj(m) || !whole(m.entry) || !isStr(m.name) || !Array.isArray(m.at) || m.at.length !== 2 || !m.at.every(whole)) return err(a, 'expected { entry, name, at: [x, y] }');
          if (m.side !== undefined && m.side !== 'alliance' && m.side !== 'horde') err(`${a}.side`, `expected alliance or horde (got ${String(m.side)})`);
          // (A graveyard may stand outside the zone's box: it is where a ghost wakes.)
          if (kind !== 'graveyards' && !inside(id, m.at[0] as number, m.at[1] as number)) err(a, `${m.name} (${m.at.join(', ')}) lies outside the extent of ${id}`);
        });
      }
    }
    /* --- the monsters --- */
    for (const m of Array.isArray(z.mobs) ? z.mobs.filter(isObj) : []) {
      if (m.at === undefined) continue;
      if (!Array.isArray(m.at) || !m.at.length) err(`${at}.mobs`, `"${String(m.id)}".at: expected a non-empty list of spots`);
      else m.at.forEach((s, k) => spot(`${at}.mobs "${String(m.id)}".at[${k}]`, s, id));
    }
    /* --- the nodes --- */
    for (const n of Array.isArray(z.nodes) ? z.nodes.filter(isObj) : []) {
      if (n.at === undefined) continue;
      if (!Array.isArray(n.at) || !n.at.length) err(`${at}.nodes`, `"${String(n.id)}".at: expected a non-empty list of spots`);
      else n.at.forEach((s, k) => spot(`${at}.nodes "${String(n.id)}".at[${k}]`, s, id));
    }
    /* --- the quests --- */
    for (const q of Array.isArray(z.quests) ? z.quests.filter(isObj) : []) {
      const qa = `${at}.quests "${String(q.id)}"`;
      if (q.at !== undefined) {
        const a = q.at;
        if (!isObj(a)) err(`${qa}.at`, 'expected { giver?, from?, ender? }');
        else {
          if (a.giver !== undefined) placeList(`${qa}.at.giver`, a.giver, id, true);
          if (a.ender !== undefined) placeList(`${qa}.at.ender`, a.ender, id, true);
          if (a.from !== undefined && (!FROM.includes(a.from as string) || a.giver === undefined)) err(`${qa}.at.from`, `expected one of ${FROM.join(', ')}, and only with a giver (got ${String(a.from)})`);
        }
      }
      for (const [k, g] of (Array.isArray(q.goals) ? q.goals : []).entries()) {
        if (!isObj(g) || g.at === undefined) continue;
        if (!WITH_AT.includes(g.kind as string)) err(`${qa}.goals[${k}]`, `a ${String(g.kind)} objective has no place`);
        else placeList(`${qa}.goals[${k}].at`, g.at, id, g.kind === 'explore');
      }
    }
  });
};
