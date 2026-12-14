import type { AvDef, AvTower, BattlegroundDef, FactionGood, PvpFactionDef, PvpPlace, PvpSide, PvpSpot, PvpTurnIn, PvpVendor, RankGood, WorldPvp } from '../../src/content/types.ts';
import type { Table as ClientTable } from '../lib/item-icons.ts';
import { onPicture } from '../dungeon-maps/floors.ts';
import { Cols } from './cols.ts';
import { sideOfRaces } from './quests.ts';
import type { Value } from './sql.ts';

/*
 * Classic's PvP, as the dump and the client hold it (issue #237): the battlegrounds (battleground_template, the client's
 * BattlemasterList for the name and the map, UiMapAssignment for the zone picture's box), the rank gear and who sells it, the
 * battlegrounds' factions and their supply officers' goods, the Marks of Honor and the quests that take them. Data only: the
 * sim reads none of it, so nothing here goes into `reputations`, `factionGoods`, `turnIns` or the zones.
 * Nothing is listed by hand but what the dump cannot tell: Alterac Valley's two factions (config `pvpFactions`: its zone's quests pay
 * many more), and what the dump holds and cannot be played is counted in the report with its reason (an item no vendor sells, a
 * quest nobody gives or takes). Alterac Valley (issue #236) is read apart (`readAlterac`): its map is the dump's own towers,
 * graveyards, captains and generals, not Arathi Basin's bases and Warsong Gulch's flags; only the creatures the def names enter the world.
 */

/** `battleground_template.id` of Alterac Valley, the one battleground whose map is read by `readAlterac`. */
const ALTERAC_VALLEY = 1;
/** The dump's `requiredhonorrank` is Classic's rank + 4 (5 = Private / Scout … 18 = Grand Marshal / High Warlord). */
const RANK_SHIFT = 4;
/** `game_graveyard_zone.faction`: the team that may use the graveyard (469 Alliance, 67 Horde, 0 both). */
const TEAM_SIDE: Readonly<Record<number, PvpSide | undefined>> = { 469: 'alliance', 67: 'horde' };

export interface PvpClient {
  /** FactionTemplate.csv: a template's faction and the groups it belongs to (2 Alliance, 4 Horde). */
  factions: ClientTable;
  /** BattlemasterList.csv (the names) and BattlemasterListXMap.csv (the maps). */
  battlemasters: ClientTable;
  battlemasterMaps: ClientTable;
  /** UiMapAssignment.csv: each map's picture box in world yards. */
  uiMapAssignments: ClientTable;
}

export interface PvpInput {
  T: (name: string) => Cols;
  it: Cols;
  itemRows: Map<number, Value[]>;
  /** The config's faction names (the client names them: Faction.dbc). */
  factionNames: Record<string, string> | undefined;
  /** The config's `pvpFactions`: a battleground whose factions its zone's quests do not name, by `battleground_template.id`. */
  pvpFactions?: Record<string, { alliance: number; horde: number }>;
  client: PvpClient;
}

/** What the report says of the PvP section: counts, and every list left out with its reason. */
export interface PvpReport {
  battlegrounds: Array<{ name: string; map: number; area: number; graveyards: number; nodes: number; flags: number; buffs: number; marks: string }>;
  /** Alterac Valley's parts: each creature the world takes for it, with its role. */
  av?: { towers: number; graveyards: number; creatures: Array<{ entry: number; name: string; role: string }> };
  /** Rank goods by rank (1..14), each side. */
  rankByRank: Array<{ rank: number; alliance: number; horde: number }>;
  rankByClass: Array<[string, number]>;
  /** How each vendor's side was decided: the faction template's group, or the creatures of its spawn map. */
  sideRule: Array<{ vendor: string; by: string }>;
  goods: Array<{ faction: string; side: PvpSide; vendor: string; goods: number; byRank: Array<[number, number]> }>;
  turnIns: Array<{ battleground: string; side: PvpSide; n: number; repeatable: number }>;
  vendors: number;
  /** What the dump holds and the world leaves out: the reason, how many, a few names. */
  leftOut: Array<{ why: string; n: number; sample: string[] }>;
}

export interface PvpResult {
  pvp: WorldPvp;
  /** The item_template entries the section refers to: the world must hold them. */
  items: number[];
  /** The creature_template entries the section names (Alterac Valley's generals, captains, marshals and bowmen): the world must hold their combat sheets. */
  creatures: number[];
  report: PvpReport;
}

const round = (n: number, d: number): number => Math.round(n * 10 ** d) / 10 ** d;
const itemId = (e: number): string => `item:${e}`;

export function buildPvp(i: PvpInput): PvpResult {
  const { T, it, itemRows, client } = i;
  const problems: string[] = [];
  const leftOut: PvpReport['leftOut'] = [];
  const left = (why: string, names: string[]): void => {
    if (names.length) leftOut.push({ why, n: names.length, sample: names.slice(0, 6) });
  };
  const col = (t: ClientTable, name: string, cols: string[]): void => {
    const lacking = cols.filter((c) => !t.columns.includes(c));
    if (lacking.length) throw new Error(`The ${name} table has no ${lacking.join(', ')} column.`);
  };
  col(client.factions, 'FactionTemplate', ['ID', 'Faction', 'FactionGroup']);
  col(client.battlemasters, 'BattlemasterList', ['ID', 'Name_lang']);
  col(client.battlemasterMaps, 'BattlemasterListXMap', ['MapID', 'BattlemasterListID']);
  col(client.uiMapAssignments, 'UiMapAssignment', ['UiMapID', 'Region', 'MapID', 'AreaID', 'WMOGroupID']);

  /* --- sides: a faction template's group (2 Alliance, 4 Horde) --- */
  const groupSide = (g: number): PvpSide | undefined => ((g & 2) !== 0) === ((g & 4) !== 0) ? undefined : g & 2 ? 'alliance' : 'horde';
  const templateSide = new Map<number, PvpSide | undefined>(client.factions.rows.map((r) => [Number(r.ID), groupSide(Number(r.FactionGroup))]));
  const factionSide = (faction: number): PvpSide => {
    const sides = new Set(client.factions.rows.filter((r) => Number(r.Faction) === faction).map((r) => groupSide(Number(r.FactionGroup))));
    const [only] = [...sides];
    if (sides.size !== 1 || !only) throw new Error(`pvp: faction ${faction}'s templates in FactionTemplate.csv do not all belong to one side`);
    return only;
  };

  /* --- the dump's tables --- */
  const ct = T('creature_template');
  const template = new Map<number, Value[]>(ct.rows.map((r) => [ct.num(r, 'Entry'), r]));
  const spawns = T('creature');
  const mapsOf = new Map<number, Set<number>>();
  const mapVote = new Map<number, { alliance: number; horde: number }>();
  for (const r of spawns.rows) {
    const e = spawns.num(r, 'id');
    const m = spawns.num(r, 'map');
    (mapsOf.get(e) ?? mapsOf.set(e, new Set()).get(e)!).add(m);
    const side = templateSide.get(ct.num(template.get(e) ?? [], 'Faction'));
    if (!side) continue;
    const v = mapVote.get(m) ?? { alliance: 0, horde: 0 };
    v[side]++;
    mapVote.set(m, v);
  }
  const sideRule: PvpReport['sideRule'] = [];

  /** A creature's side: its faction template's group, else the side every sided creature on its spawn map belongs to. */
  const creatureSide = (entry: number): PvpSide => {
    const row = template.get(entry);
    if (!row) throw new Error(`pvp: creature ${entry} is not in creature_template`);
    const own = templateSide.get(ct.num(row, 'Faction'));
    if (own) {
      sideRule.push({ vendor: `${ct.str(row, 'Name')} (${entry})`, by: `faction template ${ct.num(row, 'Faction')}` });
      return own;
    }
    const maps = [...(mapsOf.get(entry) ?? [])];
    const votes = maps.map((m) => mapVote.get(m) ?? { alliance: 0, horde: 0 });
    const a = votes.reduce((s, v) => s + v.alliance, 0);
    const h = votes.reduce((s, v) => s + v.horde, 0);
    if ((a > 0) === (h > 0)) throw new Error(`pvp: creature ${entry} (${ct.str(row, 'Name')}) has a neutral faction template and its map ${maps.join(', ')} does not belong to one side (Alliance ${a}, Horde ${h} creatures)`);
    sideRule.push({ vendor: `${ct.str(row, 'Name')} (${entry})`, by: `map ${maps.join(', ')}: ${a ? `${a} Alliance` : `${h} Horde`} creatures, none of the other side` });
    return a ? 'alliance' : 'horde';
  };

  /* --- vendors: who sells what (npc_vendor, and npc_vendor_template through the creature's VendorTemplateId) --- */
  const sells = new Map<number, Set<number>>();
  const nv = T('npc_vendor');
  for (const r of nv.rows) (sells.get(nv.num(r, 'entry')) ?? sells.set(nv.num(r, 'entry'), new Set()).get(nv.num(r, 'entry'))!).add(nv.num(r, 'item'));
  const nvt = T('npc_vendor_template');
  const byTemplate = new Map<number, number[]>();
  for (const r of nvt.rows) (byTemplate.get(nvt.num(r, 'entry')) ?? byTemplate.set(nvt.num(r, 'entry'), []).get(nvt.num(r, 'entry'))!).push(nvt.num(r, 'item'));
  for (const [entry, row] of template) {
    const tpl = ct.num(row, 'VendorTemplateId');
    if (tpl && byTemplate.has(tpl)) {
      const set = sells.get(entry) ?? sells.set(entry, new Set()).get(entry)!;
      for (const item of byTemplate.get(tpl)!) set.add(item);
    }
  }
  const soldBy = new Map<number, number[]>();
  for (const [v, set] of sells) for (const item of set) (soldBy.get(item) ?? soldBy.set(item, []).get(item)!).push(v);

  const vendors: Record<number, PvpVendor> = {};
  const vendor = (entry: number): number => {
    if (!vendors[entry]) {
      const row = template.get(entry)!;
      const title = ct.str(row, 'SubName').trim();
      vendors[entry] = { id: entry, name: ct.str(row, 'Name').trim(), ...(title ? { title } : {}), side: creatureSide(entry) };
    }
    return entry;
  };
  const nameOf = (e: number): string => `${it.str(itemRows.get(e) ?? [], 'name')} (${e})`;
  const items = new Set<number>();
  const need = (e: number, why: string): number => {
    if (!itemRows.has(e)) throw new Error(`pvp: item ${e} (${why}) is not in item_template`);
    items.add(e);
    return e;
  };

  /* --- the rank gear: every item that asks an honor rank and a vendor sells --- */
  const rankGoods: RankGood[] = [];
  const noVendor: string[] = [];
  const classCount = new Map<string, number>();
  for (const [e, row] of [...itemRows].sort((a, b) => a[0] - b[0])) {
    const raw = it.num(row, 'requiredhonorrank');
    if (raw <= 0) continue;
    if (raw <= RANK_SHIFT || raw > RANK_SHIFT + 14) throw new Error(`pvp: ${nameOf(e)} asks honor rank ${raw}, outside Classic's 5..18`);
    const sellers = soldBy.get(e) ?? [];
    if (!sellers.length) {
      noVendor.push(nameOf(e));
      continue;
    }
    if (sellers.length > 1) throw new Error(`pvp: ${nameOf(e)} (a rank item) is sold by several creatures: ${sellers.join(', ')}`);
    const price = it.num(row, 'BuyPrice');
    if (price <= 0) throw new Error(`pvp: ${nameOf(e)} (a rank item) has no BuyPrice`);
    const v = vendor(sellers[0]);
    rankGoods.push({ item: itemId(need(e, 'rank gear')), rank: raw - RANK_SHIFT, side: vendors[v].side, price, vendor: v });
    const k = `class ${it.num(row, 'class')}`;
    classCount.set(k, (classCount.get(k) ?? 0) + 1);
  }
  rankGoods.sort((a, b) => a.rank - b.rank || (a.side < b.side ? -1 : a.side > b.side ? 1 : 0) || a.price - b.price || Number(a.item.slice(5)) - Number(b.item.slice(5)));
  left('rank gear no vendor sells', noVendor);

  /* --- the battlegrounds --- */
  const bgt = T('battleground_template');
  const bgEvents = T('battleground_events');
  const bgObjects = T('gameobject_battleground');
  const go = T('gameobject');
  const got = T('gameobject_template');
  const safe = T('world_safe_locs');
  const safeLoc = new Map<number, Value[]>(safe.rows.map((r) => [safe.num(r, 'id'), r]));
  const yards = T('game_graveyard_zone');
  const goBy = new Map<number, Value[]>(go.rows.map((r) => [go.num(r, 'guid'), r]));
  const battlegrounds: BattlegroundDef[] = [];
  const report: PvpReport = { battlegrounds: [], rankByRank: [], rankByClass: [], sideRule, goods: [], turnIns: [], vendors: 0, leftOut };
  const bgCreatures = T('creature_battleground');
  const spawnByGuid = new Map<number, Value[]>(spawns.rows.map((r) => [spawns.num(r, 'guid'), r]));
  const avCreatures = new Map<number, string>();
  let avParts: { towers: number; graveyards: number } | undefined;
  const bgOfArea = new Map<number, BattlegroundDef>();
  const marksOf = new Map<string, number>();
  for (const r of bgt.rows) {
    const bg = bgt.num(r, 'id');
    const label = client.battlemasters.rows.find((b) => Number(b.ID) === bg)?.Name_lang?.trim();
    if (!label) throw new Error(`pvp: battleground ${bg} is not in BattlemasterList.csv`);
    const maps = client.battlemasterMaps.rows.filter((m) => Number(m.BattlemasterListID) === bg);
    if (maps.length !== 1) throw new Error(`pvp: ${label} has ${maps.length} rows in BattlemasterListXMap.csv, one is needed`);
    const map = Number(maps[0].MapID);
    const picture = client.uiMapAssignments.rows.filter((a) => Number(a.MapID) === map && Number(a.WMOGroupID) === 0);
    if (picture.length !== 1) throw new Error(`pvp: ${label} (map ${map}) has ${picture.length} whole-map rows in UiMapAssignment.csv, one is needed`);
    const area = Number(picture[0].AreaID);
    const region = picture[0].Region.split(',').map(Number) as [number, number, number, number, number, number];
    if (region.length !== 6 || region.some((n) => !Number.isFinite(n))) throw new Error(`pvp: ${label}'s UiMapAssignment Region is not six numbers`);
    const spot = (x: number, y: number, what: string): PvpSpot => {
      const { u, v } = onPicture({ region }, x, y);
      if (u < 0 || u > 1 || v < 0 || v > 1) problems.push(`${label}: ${what} (${x}, ${y}) falls outside its picture (${round(u, 3)}, ${round(v, 3)})`);
      return { at: [round(x, 2), round(y, 2)], map: [round(u, 4), round(v, 4)] };
    };
    const loc = (id: number, what: string): Value[] => {
      const row = safeLoc.get(id);
      if (!row || safe.num(row, 'map') !== map) throw new Error(`pvp: ${label}'s ${what} (world_safe_locs ${id}) is missing or not on map ${map}`);
      return row;
    };
    const at = (row: Value[], what: string) => spot(safe.num(row, 'x'), safe.num(row, 'y'), what);
    const starts = { alliance: bgt.num(r, 'AllianceStartLoc'), horde: bgt.num(r, 'HordeStartLoc') };
    const start = { alliance: at(loc(starts.alliance, 'Alliance start'), 'Alliance start'), horde: at(loc(starts.horde, 'Horde start'), 'Horde start') };

    // Graveyards: the zone's graveyard links on the battleground's own map, but the starts (where a team enters).
    const graveyards: PvpPlace[] = [];
    for (const g of yards.rows) {
      const id = yards.num(g, 'id');
      if (yards.num(g, 'ghost_loc') !== area || Object.values(starts).includes(id)) continue;
      const row = safeLoc.get(id);
      // An exit (a place outside the battleground) is where a team leaves to, not a graveyard of it.
      if (!row || safe.num(row, 'map') !== map) continue;
      const team = yards.num(g, 'faction');
      if (team !== 0 && !TEAM_SIDE[team]) throw new Error(`pvp: graveyard ${id} is for team ${team}, not 469 (Alliance), 67 (Horde) or 0`);
      // « Arathi Basin - Graveyard, H-Mid (Farm) » is the Farm's; « Warsong Gulch - Alliance Rez Loc » is its own name.
      const full = safe.str(row, 'name').replace(new RegExp(`^${label} - `, 'i'), '');
      const name = /\(([^)]+)\)$/.exec(full)?.[1] ?? full;
      graveyards.push({ id, name, ...(TEAM_SIDE[team] ? { side: TEAM_SIDE[team] } : {}), ...at(row, name) });
    }
    graveyards.sort((a, b) => a.id - b.id);

    // Events: a base has a « <name> - Neutral » state (its banner, at its spot); a flag is « <side> Flag ».
    const events = bgEvents.rows.filter((e) => bgEvents.num(e, 'map') === map);
    const templateName = new Map(got.rows.map((g) => [got.num(g, 'entry'), got.str(g, 'name')]));
    const objectAt = (event1: number, event2: number, what: string, only = /./): Value[] => {
      const guids = bgObjects.rows.filter((b) => bgObjects.num(b, 'event1') === event1 && bgObjects.num(b, 'event2') === event2).map((b) => bgObjects.num(b, 'guid'));
      const rows = guids.map((g) => goBy.get(g)).filter((x): x is Value[] => !!x && go.num(x, 'map') === map && only.test(templateName.get(go.num(x, 'id')) ?? ''));
      if (rows.length !== 1) throw new Error(`pvp: ${label}'s ${what} has ${rows.length} objects in gameobject_battleground (event ${event1}/${event2}), one is needed`);
      return rows[0];
    };
    const pos = (row: Value[], what: string) => spot(go.num(row, 'position_x'), go.num(row, 'position_y'), what);
    const nodes: PvpPlace[] = [];
    const flags: Partial<Record<PvpSide, PvpSpot>> = {};
    // Alterac Valley's events are read apart below: its descriptions are not these two, and its one « Neutral » row is a graveyard's state.
    for (const e of bg === ALTERAC_VALLEY ? [] : events) {
      const description = bgEvents.str(e, 'description').trim();
      const event1 = bgEvents.num(e, 'event1');
      const neutral = /^(.+) - Neutral$/.exec(description);
      const flag = /^(Alliance|Horde) Flag$/.exec(description);
      if (neutral) {
        const name = neutral[1];
        const row = objectAt(event1, bgEvents.num(e, 'event2'), name);
        // Every state's banner (the other objects of a state, the farm's pumpkins, are scenery) stands on the node: a disagreement is a node that moves, which the data has none.
        for (const o of events.filter((x) => bgEvents.num(x, 'event1') === event1 && bgEvents.num(x, 'event2') !== 0)) {
          const other = objectAt(event1, bgEvents.num(o, 'event2'), `${name} (${bgEvents.str(o, 'description')})`, / Banner$/);
          if (Math.hypot(go.num(other, 'position_x') - go.num(row, 'position_x'), go.num(other, 'position_y') - go.num(row, 'position_y')) > 1) throw new Error(`pvp: ${label}'s ${name} banners are not all on one spot`);
        }
        nodes.push({ id: event1, name, ...pos(row, name) });
      } else if (flag) flags[flag[1] === 'Alliance' ? 'alliance' : 'horde'] = pos(objectAt(event1, bgEvents.num(e, 'event2'), description), description);
    }
    nodes.sort((a, b) => a.id - b.id);
    if (Object.keys(flags).length && !(flags.alliance && flags.horde)) throw new Error(`pvp: ${label} has a flag of one side only`);

    // Alterac Valley (issue #236): its towers, graveyards, captains and generals, and the creatures they name.
    let av: AvDef | undefined;
    if (bg === ALTERAC_VALLEY) {
      const key = (s: string): string => [...s.toLowerCase().replace(/[^a-z]/g, '')].sort().join('');
      const eventRows = events.map((e) => ({ e1: bgEvents.num(e, 'event1'), e2: bgEvents.num(e, 'event2'), text: bgEvents.str(e, 'description').trim() }));
      const creaturesAt = (e1: number, e2: number): Value[][] => bgCreatures.rows
        .filter((c) => bgCreatures.num(c, 'event1') === e1 && bgCreatures.num(c, 'event2') === e2)
        .map((c) => spawnByGuid.get(bgCreatures.num(c, 'guid')))
        .filter((x): x is Value[] => !!x && spawns.num(x, 'map') === map);
      const nameOfEntry = (e: number): string => ct.str(template.get(e) ?? [], 'Name').trim();
      const take = (entry: number, role: string, side: PvpSide): string => {
        if (!template.has(entry)) throw new Error(`pvp: ${label}'s ${role} (creature ${entry}) is not in creature_template`);
        const own = templateSide.get(ct.num(template.get(entry)!, 'Faction'));
        if (own && own !== side) problems.push(`${label}: ${role} (${nameOfEntry(entry)}, ${entry}) belongs to the ${own}, not the ${side}`);
        if (!avCreatures.has(entry)) avCreatures.set(entry, role);
        return `npc:${entry}`;
      };
      const one = (rows: Value[][], what: string): Value[] => {
        if (rows.length !== 1) throw new Error(`pvp: ${label}'s ${what} has ${rows.length} creatures in creature_battleground, one is needed`);
        return rows[0];
      };
      const spawnSpot = (row: Value[], what: string): PvpSpot => spot(spawns.num(row, 'position_x'), spawns.num(row, 'position_y'), what);
      const sideOf = (word: string): PvpSide => (word.toLowerCase() === 'alliance' ? 'alliance' : 'horde');
      const dist = (a: [number, number], b: [number, number]): number => Math.hypot(a[0] - b[0], a[1] - b[1]);

      // Graveyards: an event whose spirit guide stands on one of the map's graveyards (within 2 yards).
      const guideEntries = new Set([...template].filter(([, row]) => /Spirit Guide$/.test(ct.str(row, 'Name'))).map(([e]) => e));
      const yardOf = new Map<number, PvpPlace>();
      for (const e1 of new Set(eventRows.map((x) => x.e1))) {
        for (const x of eventRows.filter((y) => y.e1 === e1)) {
          for (const c of creaturesAt(e1, x.e2)) {
            if (!guideEntries.has(spawns.num(c, 'id'))) continue;
            const near = graveyards.filter((g) => dist(g.at, [spawns.num(c, 'position_x'), spawns.num(c, 'position_y')]) < 2);
            if (near.length === 1) yardOf.set(e1, near[0]);
          }
        }
      }
      if (yardOf.size !== graveyards.length || new Set([...yardOf.values()]).size !== graveyards.length) throw new Error(`pvp: ${label} has ${graveyards.length} graveyards and ${yardOf.size} events with a spirit guide on one of them`);
      const holders: Array<{ id: number; holder: PvpSide | null }> = [];
      for (const [e1, g] of yardOf) {
        const states = eventRows.filter((x) => x.e1 === e1).sort((a, b) => a.e2 - b.e2);
        const named = /^(.+?) - (?:Alliance|Horde|Neutral) Control$/i.exec(states.find((x) => /Control$/i.test(x.text))?.text ?? '');
        if (!named) throw new Error(`pvp: ${label}'s graveyard event ${e1} has no « <name> - <side> Control » state`);
        g.name = named[1];
        // Who holds it at the start: nobody when the dump gives it a neutral state, else the side whose start is nearer.
        const neutral = states.some((x) => /Neutral Control$/i.test(x.text));
        holders.push({ id: g.id, holder: neutral ? null : dist(g.at, start.alliance.at) <= dist(g.at, start.horde.at) ? 'alliance' : 'horde' });
      }
      holders.sort((a, b) => a.id - b.id);

      // Towers: a state of an event (not a graveyard's) with a « <side> Banner » object is the tower held by that side.
      const marshals = eventRows.map((x) => ({ ...x, m: /^(Alliance|Horde) Marshal - (.+)$/.exec(x.text) })).filter((x) => x.m);
      const towers: AvTower[] = [];
      for (const e1 of [...new Set(eventRows.map((x) => x.e1))].filter((x) => !yardOf.has(x)).sort((a, b) => a - b)) {
        const held: Array<{ e2: number; side: PvpSide; row: Value[]; text: string }> = [];
        for (const x of eventRows.filter((y) => y.e1 === e1)) {
          for (const b of bgObjects.rows.filter((o) => bgObjects.num(o, 'event1') === e1 && bgObjects.num(o, 'event2') === x.e2)) {
            const row = goBy.get(bgObjects.num(b, 'guid'));
            const banner = row && go.num(row, 'map') === map ? /^(Alliance|Horde) Banner$/.exec(templateName.get(go.num(row, 'id')) ?? '') : null;
            if (row && banner) held.push({ e2: x.e2, side: sideOf(banner[1]), row, text: x.text });
          }
        }
        if (!held.length) continue;
        if (held.length !== 1) throw new Error(`pvp: ${label}'s event ${e1} has ${held.length} states with a side's banner, one is needed`);
        const [h] = held;
        const named = /^(.+?) - (?:Alliance|Horde) Control$/i.exec(h.text);
        if (!named) throw new Error(`pvp: ${label}'s tower event ${e1} state « ${h.text} » is not « <name> - <side> Control »`);
        const name = named[1];
        const guards = new Map<number, number>();
        for (const c of creaturesAt(e1, h.e2)) guards.set(spawns.num(c, 'id'), (guards.get(spawns.num(c, 'id')) ?? 0) + 1);
        const mine = marshals.filter((x) => sideOf(x.m![1]) === h.side && key(x.m![2]) === key(name));
        if (mine.length !== 1) throw new Error(`pvp: ${label}'s tower ${name} (event ${e1}) has ${mine.length} marshals in battleground_events, one is needed`);
        const marshal = one(creaturesAt(mine[0].e1, mine[0].e2), `marshal of ${name}`);
        towers.push({
          id: e1,
          name,
          side: h.side,
          ...pos(h.row, name),
          guards: [...guards].sort((a, b) => a[0] - b[0]).map(([entry, n]) => ({ npc: take(entry, 'guard', h.side), n })),
          marshal: take(spawns.num(marshal, 'id'), 'marshal', h.side),
        });
        if (!towers[towers.length - 1].guards.length) throw new Error(`pvp: ${label}'s tower ${name} (event ${e1}) spawns no guard`);
      }

      // The captains and the generals: one creature each, by the events' own descriptions.
      const named = (re: RegExp, role: string): Record<PvpSide, PvpSpot & { npc: string }> => {
        const out: Partial<Record<PvpSide, PvpSpot & { npc: string }>> = {};
        for (const x of eventRows) {
          const m = re.exec(x.text);
          if (!m) continue;
          const side = sideOf(m[1]);
          const row = one(creaturesAt(x.e1, x.e2), `${side} ${role}`);
          if (out[side]) throw new Error(`pvp: ${label} has two ${side} ${role} events`);
          out[side] = { ...spawnSpot(row, `${side} ${role}`), npc: take(spawns.num(row, 'id'), role, side) };
        }
        if (!out.alliance || !out.horde) throw new Error(`pvp: ${label} lacks a ${role} for a side`);
        return out as Record<PvpSide, PvpSpot & { npc: string }>;
      };
      av = { towers, graveyards: holders, captains: named(/^(Alliance|Horde) Captain$/, 'captain'), generals: named(/^(Alliance|Horde) - Boss$/, 'general') };
    }

    // Buffs: the dump's Speed, Food and Berserk objects spawned on the battleground's map.
    const kinds: Record<string, 'speed' | 'food' | 'berserk'> = { 'Speed Buff': 'speed', 'Food Buff': 'food', 'Berserk Buff': 'berserk' };
    const buffs: BattlegroundDef['buffs'] = [];
    const buffEntries = new Map(got.rows.filter((g) => kinds[got.str(g, 'name').trim()]).map((g) => [got.num(g, 'entry'), kinds[got.str(g, 'name').trim()]]));
    for (const o of go.rows) {
      const kind = buffEntries.get(go.num(o, 'id'));
      if (kind && go.num(o, 'map') === map) buffs.push({ kind, ...pos(o, `${kind} buff`) });
    }

    // Its Mark of Honor: the item named after it.
    const marks = [...itemRows].filter(([, row]) => it.str(row, 'name') === `${label} Mark of Honor`).map(([e]) => e);
    if (marks.length !== 1) throw new Error(`pvp: « ${label} Mark of Honor » is ${marks.length} items of item_template, one is needed`);
    marksOf.set(label, marks[0]);

    const def: BattlegroundDef = {
      id: `bg:${bg}`,
      bg,
      map,
      area,
      name: label,
      minLevel: bgt.num(r, 'MinLvl'),
      maxLevel: bgt.num(r, 'MaxLvl'),
      minPlayers: bgt.num(r, 'MinPlayersPerTeam'),
      maxPlayers: bgt.num(r, 'MaxPlayersPerTeam'),
      mark: itemId(need(marks[0], `${label}'s mark`)),
      factions: { alliance: '', horde: '' },
      start,
      graveyards,
      nodes,
      ...(flags.alliance && flags.horde ? { flags: { alliance: flags.alliance, horde: flags.horde } } : {}),
      buffs,
      ...(av ? { av } : {}),
    };
    if (av) avParts = { towers: av.towers.length, graveyards: av.graveyards.length };
    battlegrounds.push(def);
    bgOfArea.set(area, def);
    report.battlegrounds.push({ name: label, map, area, graveyards: graveyards.length, nodes: nodes.length, flags: def.flags ? 2 : 0, buffs: buffs.length, marks: nameOf(marks[0]) });
  }
  battlegrounds.sort((a, b) => a.bg - b.bg);
  report.battlegrounds.sort((a, b) => (a.map < b.map ? -1 : 1));

  /* --- the battlegrounds' factions: the ones the quests of the battleground's zone pay --- */
  const qt = T('quest_template');
  const factions: Record<string, PvpFactionDef> = {};
  const names = i.factionNames ?? {};
  for (const [area, bg] of bgOfArea) {
    const paid = new Set<number>();
    const pinned = i.pvpFactions?.[String(bg.bg)];
    if (pinned) {
      // The zone's quests pay many factions (Alterac Valley's pay Ironforge, Darnassus, the Horde's cities…): the config names the two.
      paid.add(pinned.alliance).add(pinned.horde);
      if (factionSide(pinned.alliance) !== 'alliance' || factionSide(pinned.horde) !== 'horde') throw new Error(`pvp: config pvpFactions ${bg.bg}: ${pinned.alliance} is not an Alliance faction or ${pinned.horde} not a Horde one`);
    } else {
      for (const q of qt.rows) {
        if (qt.num(q, 'ZoneOrSort') !== area) continue;
        for (let k = 1; k <= 5; k++) if (qt.num(q, `RewRepFaction${k}`) > 0 && qt.num(q, `RewRepValue${k}`) > 0) paid.add(qt.num(q, `RewRepFaction${k}`));
      }
    }
    for (const f of [...paid].sort((a, b) => a - b)) {
      const side = factionSide(f);
      if (bg.factions[side]) throw new Error(`pvp: ${bg.name} has two ${side} factions (${bg.factions[side]}, faction:${f})`);
      const name = names[String(f)]?.trim();
      if (!name) throw new Error(`pvp: faction ${f} (${bg.name}'s ${side} one) has no name in the config's \`factions\``);
      bg.factions[side] = `faction:${f}`;
      // What it sells: the items that ask its standing and a vendor sells (the rest is counted).
      const goods: FactionGood[] = [];
      const sellersOf = new Set<number>();
      const unsold: string[] = [];
      const otherSide: string[] = [];
      const alsoOther: string[] = [];
      const own = new Map<number, number[]>();
      const shared: string[] = [];
      const partner = pinned ? (side === 'alliance' ? pinned.horde : pinned.alliance) : 0;
      for (const [e, row] of itemRows) {
        const asks = it.num(row, 'RequiredReputationFaction');
        // Only the officers of the faction's own side sell it. Alterac Valley's shared goods (tomes, rings…) ask Stormpike's standing in the dump and the
        // Frostwolf officers sell them too: a good the pinned pair's other faction names and this side's officers sell is this side's good, at the same rank
        // (the owner, 2026-12-14, issue #383: a gap of the dump, an item row holding one faction).
        if (asks !== f && (!asks || asks !== partner)) continue;
        const sellers = (soldBy.get(e) ?? []).filter((s) => vendors[vendor(s)].side === side);
        if (asks !== f) {
          if (!sellers.length) continue;
          shared.push(nameOf(e));
        }
        own.set(e, sellers);
        if (asks === f && sellers.length && (soldBy.get(e) ?? []).length > sellers.length) alsoOther.push(nameOf(e));
        if (!sellers.length) {
          (soldBy.get(e)?.length ? otherSide : unsold).push(nameOf(e));
          continue;
        }
        for (const s of sellers) sellersOf.add(s);
        const price = it.num(row, 'BuyPrice');
        const rank = it.num(row, 'RequiredReputationRank');
        if (price <= 0 || rank < 3 || rank > 7) throw new Error(`pvp: ${nameOf(e)} (faction ${f}'s good) has price ${price} and standing ${rank}`);
        goods.push({ item: itemId(need(e, `faction ${f}'s good`)), rank, price });
      }
      goods.sort((a, b) => a.rank - b.rank || a.price - b.price || Number(a.item.slice(5)) - Number(b.item.slice(5)));
      left(`faction ${f} (${name}) goods no vendor sells`, unsold);
      // Several sellers (Alterac Valley's: one inside the battleground, one outside it) each sell every good: `vendor` is the lowest entry, `sellers` all of them.
      const sellers = [...sellersOf].sort((a, b) => a - b);
      left(`faction ${f} (${name}) goods only the other side's supply officers sell`, otherSide);
      left(`faction ${f} (${name}) goods that ask the other faction's standing and its own supply officers sell (kept: sold at ${name}'s standing)`, shared);
      left(`faction ${f} (${name}) goods the other side's supply officers sell too (kept for this side's, the item asks only ${name}'s standing)`, alsoOther);
      for (const [e, by] of own) if (by.length && by.length !== sellers.length) throw new Error(`pvp: ${nameOf(e)} (faction ${f}'s good) is sold by ${by.join(', ')}, not by every seller of the faction (${sellers.join(', ')})`);
      const [seller] = sellers;
      factions[`faction:${f}`] = { id: `faction:${f}`, name, side, battleground: bg.id, ...(seller ? { vendor: vendor(seller) } : {}), ...(sellers.length > 1 ? { sellers: sellers.map(vendor) } : {}), goods };
      const byRank = new Map<number, number>();
      for (const g of goods) byRank.set(g.rank, (byRank.get(g.rank) ?? 0) + 1);
      report.goods.push({ faction: `${name} (${f})`, side, vendor: sellers.length ? sellers.map((s) => `${vendors[s].name} (${s})`).join(' + ') : 'none', goods: goods.length, byRank: [...byRank].sort((a, b) => a[0] - b[0]) });
    }
  }
  for (const bg of battlegrounds) for (const s of ['alliance', 'horde'] as const) if (!bg.factions[s]) throw new Error(`pvp: no ${s} faction found for ${bg.name} (no quest of its zone pays one)`);

  /* --- the quests that take Marks of Honor --- */
  const allMarks = new Set<number>([...marksOf.values()]);
  const markQuestLeft = new Map<string, string[]>();
  const leftQuest = (why: string, q: Value[]): void => void (markQuestLeft.get(why) ?? markQuestLeft.set(why, []).get(why)!).push(`${qt.str(q, 'Title').trim()} (${qt.num(q, 'entry')})`);
  const inv = T('creature_involvedrelation');
  const endersOf = new Map<number, number[]>();
  for (const r of inv.rows) (endersOf.get(inv.num(r, 'quest')) ?? endersOf.set(inv.num(r, 'quest'), []).get(inv.num(r, 'quest'))!).push(inv.num(r, 'id'));
  // Every « Mark of Honor » of the dump: the world's (by battleground), Alterac Valley's and the old one (19322).
  const anyMark = new Set<number>([...allMarks, ...[...itemRows].filter(([, row]) => /Mark of Honor$/.test(it.str(row, 'name'))).map(([e]) => e)]);
  const turnIns: PvpTurnIn[] = [];
  const mine = new Set(Object.keys(factions).map((f) => Number(f.slice(8))));
  for (const q of qt.rows) {
    const asks = [1, 2, 3, 4].map((k) => [qt.num(q, `ReqItemId${k}`), qt.num(q, `ReqItemCount${k}`)] as const).filter(([e]) => e > 0);
    if (!asks.some(([e]) => anyMark.has(e))) continue;
    if (asks.some(([e]) => !allMarks.has(e))) {
      leftQuest(`asks a mark no battleground of the world gives (${asks.filter(([e]) => !allMarks.has(e)).map(([e]) => nameOf(e)).join(', ')})`, q);
      continue;
    }
    // « For Great Honor » asks one mark of each battleground: a turn-in is one battleground's marks, so it is counted and left out.
    if (new Set(asks.filter(([e]) => allMarks.has(e)).map(([e]) => e)).size > 1) {
      leftQuest('asks the marks of several battlegrounds at once', q);
      continue;
    }
    const enders = (endersOf.get(qt.num(q, 'entry')) ?? []).sort((a, b) => a - b);
    if (!enders.length) {
      leftQuest('no creature takes it (its kill objective is the battleground\'s own)', q);
      continue;
    }
    if ([1, 2, 3, 4].some((k) => qt.num(q, `ReqCreatureOrGOId${k}`) !== 0 || qt.num(q, `ReqSpellCast${k}`) > 0)) {
      leftQuest('kill, use or cast objectives', q);
      continue;
    }
    const quest = qt.num(q, 'entry');
    const ender = vendor(enders[0]);
    const side = sideOfRaces(qt.num(q, 'RequiredRaces')).side ?? vendors[ender].side;
    if (vendors[ender].side !== side) throw new Error(`pvp: quest ${quest} is for the ${side} and its ender ${ender} for the ${vendors[ender].side}`);
    const rep = [1, 2, 3, 4, 5].map((k) => ({ faction: qt.num(q, `RewRepFaction${k}`), value: qt.num(q, `RewRepValue${k}`) })).filter((p) => p.value > 0 && p.faction > 0);
    const kept = rep.filter((p) => mine.has(p.faction)).map((p) => ({ faction: `faction:${p.faction}`, value: p.value }));
    const min = qt.num(q, 'MinLevel');
    const max = qt.num(q, 'MaxLevel');
    const money = qt.num(q, 'RewOrReqMoney');
    turnIns.push({
      id: `pvpturnin:${quest}`,
      quest,
      name: qt.str(q, 'Title').trim(),
      side,
      minLevel: min,
      // The dump's 255 (and a max under the min) says none.
      ...(max >= min && max < 255 ? { maxLevel: max } : {}),
      items: asks.map(([e, n]) => ({ item: itemId(need(e, 'a mark')), count: Math.max(1, n) })),
      rep: kept,
      ...(money > 0 ? { money } : {}),
      repeatable: (qt.num(q, 'SpecialFlags') & 1) !== 0,
      ender,
    });
  }
  turnIns.sort((a, b) => a.quest - b.quest);
  for (const [why, names2] of [...markQuestLeft].sort((a, b) => (a[0] < b[0] ? -1 : 1))) left(`quests: ${why}`, names2);
  for (const bg of battlegrounds) {
    for (const side of ['alliance', 'horde'] as const) {
      const mark = bg.mark;
      const list = turnIns.filter((t) => t.side === side && t.items.every((x) => x.item === mark));
      report.turnIns.push({ battleground: bg.name, side, n: list.length, repeatable: list.filter((t) => t.repeatable).length });
    }
  }
  const mixed = turnIns.filter((t) => new Set(t.items.map((x) => x.item)).size > 1);
  if (mixed.length) problems.push(`quests ask the marks of several battlegrounds: ${mixed.map((t) => t.quest).join(', ')}`);

  // Counts for the report.
  const byRank = new Map<number, { alliance: number; horde: number }>();
  for (const g of rankGoods) {
    const c = byRank.get(g.rank) ?? { alliance: 0, horde: 0 };
    c[g.side]++;
    byRank.set(g.rank, c);
  }
  report.rankByRank = [...byRank].sort((a, b) => a[0] - b[0]).map(([rank, c]) => ({ rank, ...c }));
  report.rankByClass = [...classCount].sort();
  report.vendors = Object.keys(vendors).length;
  if (problems.length) throw new Error(`The PvP section:\n${problems.map((p) => `  ${p}`).join('\n')}`);
  sideRule.sort((a, b) => (a.vendor < b.vendor ? -1 : 1));
  if (avParts) report.av = { ...avParts, creatures: [...avCreatures].sort((a, b) => a[0] - b[0]).map(([entry, role]) => ({ entry, name: ct.str(template.get(entry)!, 'Name').trim(), role })) };
  return {
    creatures: [...avCreatures.keys()].sort((a, b) => a - b),
    pvp: { battlegrounds, vendors: Object.fromEntries(Object.entries(vendors).sort((a, b) => Number(a[0]) - Number(b[0]))) as Record<number, PvpVendor>, rankGoods, factions, turnIns },
    items: [...items].sort((a, b) => a - b),
    report,
  };
}
