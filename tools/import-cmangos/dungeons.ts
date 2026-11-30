import type { BossDef, DungeonDef, DungeonLayout, LayoutNode, MobLook, PackDef, PatrolDef, RaidDef } from '../../src/content/types.ts';
import { LAYOUT_H, LAYOUT_W } from '../../src/content/types.ts';
import { checkEntry, composeLayout, frameToWorld, packKinds, packLead, stepPacks, type Region, type RouteEntries, type RouteEntry, type TrashSpawn } from '../../src/content/route-steps.ts';
import { assignFloors, fromPicture, onPicture, type InstanceMaps, type MapsFile } from '../dungeon-maps/floors.ts';
import type { Rgba } from '../lib/pixelize.ts';
import type { DungeonConfig, ImportConfig, WingConfig } from './config.ts';
import { patrolGroups, type PatrolGroup } from './patrols.ts';

/*
 * The instances of the dump → dungeons (one per wing) and raids, with their real bosses, packs, loot and a map drawn
 * from the spawn positions. Pure: build.ts reads the tables and hands this the spawns, the creatures and the entrance
 * triggers. Every step is a function of the data (no randomness): the same dump gives the same maps.
 *
 * - Wings: one per entrance trigger (triggers landing within 60 yards of each other are one door), or as the config
 *   lists them; each spawn goes to the wing whose entrance is nearest along the spawns (a walk from spawn to spawn,
 *   `dungeonMap.link` yards at most per hop), a wing's `areas` claiming the spawns inside them.
 * - Bosses: a dungeon's are the client's encounters of its map (DungeonEncounter: `dungeonEncounters`), all of them, in
 *   their order (its last boss last). Elsewhere (a raid, a dungeon the client lists none of): the config's pins, every
 *   rank 3 elite with a loot table, and the elites spawned once (not a rare's spawn point) within 3 levels of the wing's
 *   top one, with a table; at most `maxBosses` (`raidBosses`).
 * - Packs: the other elites, joined within `radius` yards, then the closest packs merged (Ward's cost) down to `packs`
 *   (`raidPacks`). Each is named after its commonest creature (« × n » the spawns in it) and drops that one's table.
 * - The route: from the entrance, the nearest pack or boss not met yet, the last boss at the end.
 * - The map: the client's real floors (tools/dungeon-maps): each point on its floor and in its picture's frame (300×200),
 *   each stop on the spawn of its cluster nearest its centre (a pack on one of its own monsters), the walk between stops
 *   the cheapest path over the wing's spawns (many short hops beat one long one), the graveyard by the entrance.
 * - A boss no spawn of the dump holds (a script summons it) stands where the client's Encounter Journal prints it on the
 *   instance's floors, else where the config's `summoned` pin says CMaNGOS's script summons it; with neither the import stops.
 */

/** A creature as the dungeon pass sees it. */
export interface Creature {
  entry: number;
  name: string;
  minLevel: number;
  maxLevel: number;
  /** creature_template.Rank: 1 elite, 2 rare elite, 3 boss, 4 rare. */
  rank: number;
  /** CreatureType (1 beast, 2 dragonkin, 3 demon, 4 elemental, 5 giant, 6 undead, 7 humanoid, 9 mechanical). */
  type: number;
  lootId: number;
  /** Fit to fight in a pack (the zones' rules, NPCs who only talk or give quests allowed). */
  trash: boolean;
  /** Fit to be a boss: the same, its unit flags aside (a boss a script wakes starts out of reach). */
  boss: boolean;
  /** It has NPC flags (it talks, gives quests): a normal creature that does is no fighter of an authored step. */
  talks?: boolean;
  look: MobLook;
}

/** A spawn point on an instance map, with its likeliest creature and the share of the time it is up (pools, groups). */
export interface InstSpawn {
  guid: number;
  map: number;
  x: number;
  y: number;
  z: number;
  entry: number;
  share: number;
  /** creature.MovementType: 0 still, 1 wandering around its spawn, 2 a waypoint path. */
  move?: number;
}

/** An areatrigger_teleport row: where its door leads. */
export interface Trigger {
  id: number;
  name: string;
  map: number;
  x: number;
  y: number;
  z: number;
}

/** instance_template: its players and its ghost entrance (outside, on the continent). */
export interface InstanceRow {
  map: number;
  maxPlayers: number;
  ghost: { map: number; x: number; y: number } | null;
}

export interface DungeonInput {
  cfg: Pick<ImportConfig, 'dungeons' | 'dungeonMap'> & Partial<Pick<ImportConfig, 'summonedAdds' | 'linkedAddRange'>>;
  spawns: readonly InstSpawn[];
  creature: (entry: number) => Creature | undefined;
  triggers: readonly Trigger[];
  instances: ReadonlyMap<number, InstanceRow>;
  /** The world's zone around a point of a continent (for the entrance), or null. */
  zoneAt: (map: number, x: number, y: number) => number | null;
  /** The retail UiMap tables' floors of every configured instance and its WMO groups (local/client/dungeon-maps/maps.json, `npm run dungeon-maps -- export`). */
  maps: MapsFile;
  /**
   * The client's DungeonEncounter.csv: a dungeon's bosses are its map's encounters (`dungeonEncounters`), and a raid's bosses
   * are fought in its OrderIndex order (Classic's), not the walk's nearest-first.
   */
  encounters?: { rows: ReadonlyArray<Record<string, string>> };
  /** instance_encounters (creditType 0): the creature whose kill credits a DungeonEncounter id. */
  credits?: ReadonlyMap<number, number>;
  /** The creature_template entries of a name. */
  named?: (name: string) => number[];
  /** tools/import-cmangos/routes.json: the routes authored by hand in the workshop's Dungeons tab, by dungeon or raid id (route-steps.ts). */
  routes?: RouteEntries;
  /** creature_linking: a spawn (`guid`) tied to its master's (`master`); creature_linking_template: every spawn of an entry (`entry`) on a map within `range` yards of its master entry's spawns (0: the map). A boss's linked spawns are its default adds. */
  links?: ReadonlyArray<{ guid: number; master: number; flag: number }>;
  linkTemplates?: ReadonlyArray<{ entry: number; map: number; master: number; range: number; flag: number }>;
  /** The creatures' waypoint paths, each ordered by point: creature_movement by spawn guid, creature_movement_template (pathId 0) by creature entry. */
  paths?: { byGuid: ReadonlyMap<number, P3[]>; byEntry: ReadonlyMap<number, P3[]> };
  /** A creature's skinning loot id (creature_template.SkinningLootId, 0 none): the world's packs carry it as `skin:<id>`. */
  skinOf?: (entry: number) => number;
}

const normName = (n: string) => n.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/**
 * A raid's bosses' Classic order: each boss's place in the client's encounters of its map (by its name, or the config's
 * `encounters` for an encounter of several bosses, in the order listed). Throws on a boss no encounter names.
 */
function classicOrder(d: DungeonConfig, rows: ReadonlyArray<Record<string, string>>, bosses: ReadonlyArray<{ entry: number; name: string }>): Map<number, number> {
  const mine = rows.filter((r) => Number(r.MapID) === d.map && Number(r.DifficultyID) === 0);
  const out = new Map<number, number>();
  const lost: string[] = [];
  for (const b of bosses) {
    const group = Object.entries(d.encounters ?? {}).find(([, es]) => es.includes(b.entry));
    const enc = group ? mine.find((r) => normName(r.Name_lang) === normName(group[0])) : mine.find((r) => normName(r.Name_lang) === normName(b.name));
    if (!enc) lost.push(`${b.entry} ${b.name}`);
    else out.set(b.entry, Number(enc.OrderIndex) + (group ? group[1].indexOf(b.entry) / 1000 : 0));
  }
  if (lost.length) throw new Error(`raid ${d.map}: no DungeonEncounter row for ${lost.join(', ')} (name it in the config's \`encounters\`)`);
  return out;
}

/** A dungeon's bosses as Classic lists them: every creature of its encounters, its place in their order, its encounter's name. */
export interface DungeonEncounters {
  order: Map<number, number>;
  name: Map<number, string>;
  /** The config's `draws`: each drawn encounter's creatures, the first standing for the group in an authored route. */
  groups: number[][];
}

/**
 * An instance's bosses from the client's encounters of its map (DungeonEncounter, difficulty 0, in OrderIndex order; the owner,
 * 2026-11-23: the client's list, not a level rule, for the dungeons and then the raids): each encounter's creatures are the config's `encounters` list for it (an
 * encounter of several creatures, fought one after the other; empty: one the dump has no creature for), else the creature
 * whose kill credits it (instance_encounters), else the one creature of its name, spawned on the map or pinned first. Null
 * for a map the client lists no encounter of (the level rule then). Throws on an encounter it can't resolve, and on a
 * config `encounters` key no encounter of the map has.
 */
export function dungeonEncounters(d: DungeonConfig, input: Pick<DungeonInput, 'encounters' | 'credits' | 'named' | 'creature'>, onMap: ReadonlySet<number>): DungeonEncounters | null {
  if (d.draws?.length && !input.encounters) throw new Error(`${d.map}: the config draws encounters, which needs the client's DungeonEncounter.csv`);
  const rows = (input.encounters?.rows ?? []).filter((r) => Number(r.MapID) === d.map && Number(r.DifficultyID) === 0).sort((a, b) => Number(a.OrderIndex) - Number(b.OrderIndex));
  if (!rows.length) return null;
  const own = Object.entries(d.encounters ?? {});
  for (const [k] of own) if (!rows.some((r) => normName(r.Name_lang) === normName(k))) throw new Error(`${d.map}: the config's encounters name "${k}", which no DungeonEncounter row of the map has`);
  const pinned = new Set([...(d.bosses ?? []), ...(d.wings ?? []).flatMap((w) => w.bosses ?? [])]);
  const out: DungeonEncounters = { order: new Map(), name: new Map(), groups: [] };
  for (const r of rows) {
    const set = own.find(([k]) => normName(k) === normName(r.Name_lang))?.[1];
    let entries: number[];
    if (set) entries = set;
    else {
      const credit = input.credits?.get(Number(r.ID));
      if (credit) entries = [credit];
      else {
        const all = input.named?.(r.Name_lang) ?? [];
        const here = all.filter((e) => onMap.has(e) || pinned.has(e));
        const pick = here.length ? here : all;
        if (pick.length !== 1) throw new Error(`${d.map}: the encounter "${r.Name_lang}" (DungeonEncounter ${r.ID}) is ${pick.length ? `${pick.length} creatures (${pick.join(', ')})` : 'no creature'} of the dump: name its creatures in the config's encounters (an empty list leaves it out)`);
        entries = pick;
      }
    }
    entries.forEach((e, k) => {
      if (!input.creature(e)) throw new Error(`${d.map}: the encounter "${r.Name_lang}" names creature ${e}, which the dump lacks`);
      if (out.order.has(e)) throw new Error(`${d.map}: creature ${e} is in two encounters`);
      out.order.set(e, Number(r.OrderIndex) + k / 1000);
      out.name.set(e, r.Name_lang);
    });
  }
  for (const e of pinned) if (!out.order.has(e)) throw new Error(`${d.map}: the config pins boss ${e}, which no encounter of the client names`);
  for (const n of d.draws ?? []) {
    const group = [...out.name].filter(([, x]) => normName(x) === normName(n)).map(([e]) => e);
    if (group.length < 2) throw new Error(`${d.map}: the config draws "${n}", which is no encounter of two creatures or more`);
    out.groups.push(group);
  }
  return out;
}

/** A boss or a pack as the report prints it. */
export interface FoeLine {
  entry: number;
  name: string;
  level: number;
  /** Its loot table; a pack lists its kinds (« creature:1 ×5, creature:2 ×2 »). */
  loot: string;
  /** A pack's monsters by kind, each table rolled n times a kill. */
  mobs?: PackDef['mobs'];
  /** Bosses: why it is one (pinned, rank 3, single); packs: spawns in it. */
  why: string;
  /** A pack's spawns (their `creature.guid`), for the workshop's pack preview. */
  guids?: number[];
}

export interface WingReport {
  id: string;
  name: string;
  map: number;
  raid: boolean;
  band: [number, number];
  size: number;
  zone: number | null;
  theme: string;
  triggers: number[];
  elites: number;
  /** Clusters before the merge. */
  clusters: number;
  bosses: FoeLine[];
  packs: FoeLine[];
  /** Boss candidates over the cap, left out. */
  dropped: string[];
  layout: DungeonLayout;
  /** The wing's elite spawns on the layout's floors: [x, y, floor, 1 for a boss]. */
  dots: Dot[];
  /** Each boss's linked spawns (creature_linking, creature_linking_template) among the fighters, by boss entry: its default adds in an authored route's starting point (at most `MAX_LINKED_ADDS`). */
  bossAdds: Record<number, number[]>;
  /** The fighters a hand-authored route's steps may pull (route-steps.ts): the packs' own spawns, on the layout's floors. */
  trash: TrashSpawn[];
  /** The wing's real patrols (issue #37), as written in its def. */
  patrols: PatrolLine[];
  /** The route points whose step pulled a patroller before the patrollers were left out of the steps. */
  lostPatrollers: Array<{ point: number; guid: number }>;
}

/** A real patrol as the report prints it. */
export interface PatrolLine {
  leader: number;
  guids: number[];
  name: string;
  level: number;
  /** Points of its path on the layout. */
  points: number;
  /** Fights within the import's scan. */
  near: number;
}

export interface DungeonResult {
  dungeons: DungeonDef[];
  raids: RaidDef[];
  wings: WingReport[];
  /** Instance maps in the config with no spawn in the dump. */
  empty: number[];
  /** Wings left out, and why (« 229#2: no boss »). */
  skipped: string[];
  /** LootIds the bosses and packs use (their tables are imported). */
  lootIds: Set<number>;
}

export interface P3 {
  x: number;
  y: number;
  z: number;
}

const dist = (a: P3, b: P3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

/* ---------- names ---------- */

/** A door's name without its « - Entering … », « Entrance », « (Entrance) » and zone prefix: the part it enters. */
export function doorName(trigger: string): string {
  return trigger
    .replace(/\s*\((?:Entrance|Exit|Inside)\)\s*$/i, '')
    .replace(/\s*-\s*(?:Entering|Entrance)\b.*$/i, '')
    .replace(/\s+(?:Entrance|Instance Start|Instance|Entering)\b.*$/i, '')
    .replace(/^.+?\s-\s/, '')
    .trim();
}

/* ---------- themes ---------- */

/** The dungeon themes the game draws (their ids in src/assets), in tie order. */
export const THEMES = ['bastion', 'braise', 'abysses', 'galeries', 'usine', 'terriers', 'ronces'] as const;

/** What a creature's name says about its dungeon, first match wins: generic nouns only. */
const THEME_HINT: ReadonlyArray<[RegExp, (typeof THEMES)[number]]> = [
  [/murloc|naga|makrura|turtle|hydra|tide|\bsea\b|\bdeep|water|lurker|crab|siren|shore/i, 'abysses'],
  [/fire|flame|lava|magma|molten|ember|blaze|scorch|\bash|pyro|infernal|smolder|burning|\bimp\b|core/i, 'braise'],
  [/kobold|miner|trogg|tunnel|cave|digger|excavat|geolog|quarry|\bstone|earthen/i, 'galeries'],
  [/mechan|robot|leper|golem|shredder|\bbot\b|machin|clockwork|construct|engineer|tinker/i, 'usine'],
  [/quill|boar|burrow|centaur|scarab|silithid|worm|beetle|sand|crypt/i, 'terriers'],
  [/\bvine|thorn|bramble|treant|lasher|dryad|satyr|\bbog\b|spore|jungle|panther|tiger|raptor|\bbat\b|spider|serpent|deviate|ancient|druid/i, 'ronces'],
];

/** By creature type, when the name says nothing: undead and humanoids keep (bastion), fire for dragons, demons and elementals. */
const TYPE_THEME: Readonly<Record<number, (typeof THEMES)[number]>> = { 1: 'ronces', 2: 'braise', 3: 'braise', 4: 'braise', 5: 'terriers', 6: 'bastion', 7: 'bastion', 9: 'usine', 10: 'terriers' };

/**
 * The theme most of the wing's elites point to (weighted by their spawns' shares): what their names say, else their
 * type, a humanoid's or a beast's counting a quarter (they are everywhere: what the others are decides).
 */
export function themeOf(elites: ReadonlyArray<{ c: Creature; share: number }>): string {
  const votes = new Map<string, number>();
  for (const { c, share } of elites) {
    const hint = THEME_HINT.find(([re]) => re.test(c.name))?.[1];
    const t = hint ?? TYPE_THEME[c.type] ?? 'bastion';
    votes.set(t, (votes.get(t) ?? 0) + share * (hint || (c.type !== 7 && c.type !== 1) ? 1 : 0.25));
  }
  return [...THEMES].sort((a, b) => (votes.get(b) ?? 0) - (votes.get(a) ?? 0) || THEMES.indexOf(a) - THEMES.indexOf(b))[0];
}

/* ---------- wings ---------- */

export interface Wing {
  cfg: WingConfig;
  entrance: P3;
  triggers: Trigger[];
}

/** The instance's wings: the config's, or one per door (triggers landing within 60 yards of each other are one). */
export function wingsOf(d: DungeonConfig, triggers: readonly Trigger[], spawns: readonly InstSpawn[]): Wing[] {
  const mine = triggers.filter((t) => t.map === d.map).sort((a, b) => a.id - b.id);
  if (d.wings?.length) {
    return d.wings.map((w) => {
      const ts = (w.triggers ?? []).map((id) => mine.find((t) => t.id === id)).filter((t): t is Trigger => !!t);
      const at = w.entrance ? { x: w.entrance[0], y: w.entrance[1], z: w.entrance[2] } : ts[0];
      return { cfg: w, entrance: at ?? spawns[0], triggers: ts };
    });
  }
  const groups: Trigger[][] = [];
  for (const t of mine) {
    const g = d.raid ? groups[0] : groups.find((x) => x.some((o) => dist(o, t) <= 60));
    if (g) g.push(t);
    else groups.push([t]);
  }
  if (!groups.length) return [{ cfg: {}, entrance: [...spawns].sort((a, b) => a.guid - b.guid)[0], triggers: [] }];
  return groups.map((ts) => ({ cfg: {}, entrance: ts[0], triggers: ts }));
}

/** Neighbours within `r` yards, through a grid. */
function neighbours(pts: readonly P3[], r: number): number[][] {
  const grid = new Map<string, number[]>();
  const key = (x: number, y: number) => `${Math.floor(x / r)}:${Math.floor(y / r)}`;
  pts.forEach((p, i) => {
    const k = key(p.x, p.y);
    const list = grid.get(k);
    if (list) list.push(i);
    else grid.set(k, [i]);
  });
  return pts.map((p, i) => {
    const out: number[] = [];
    const gx = Math.floor(p.x / r);
    const gy = Math.floor(p.y / r);
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (const j of grid.get(`${gx + dx}:${gy + dy}`) ?? []) if (j !== i && dist(p, pts[j]) <= r) out.push(j);
    return out.sort((a, b) => a - b);
  });
}

/**
 * Each spawn's wing: the one whose entrance is nearest walking from spawn to spawn (Dijkstra from each entrance, among
 * the spawns it may take: those in its `areas`, else those no wing's areas claim; a hop longer than `link` yards costs
 * four times its excess, so the walk keeps to the corridors the spawns line). -1 for a spawn no wing may take.
 */
export function assignWings(wings: readonly Wing[], pts: readonly P3[], link: number): number[] {
  const fits = (w: WingConfig, p: P3) => {
    const claim = wings.filter((x) => x.cfg.areas && inAreas(x.cfg.areas, p));
    return claim.length ? claim.some((x) => x.cfg === w) : !w.areas;
  };
  if (wings.length === 1) return pts.map((p) => (fits(wings[0].cfg, p) ? 0 : -1));
  // A hop's cost: its length up to `link` yards, four times what it has over (a gap with no spawn is a wall, not a door).
  const hop = (a: P3, b: P3) => {
    const x = dist(a, b);
    return x <= link ? x : link + (x - link) * 4;
  };
  const far = wings.map((w) => {
    const d = new Float64Array(pts.length).fill(Infinity);
    const done = new Uint8Array(pts.length);
    const ok = pts.map((p) => fits(w.cfg, p));
    pts.forEach((p, i) => ok[i] && (d[i] = hop(w.entrance, p)));
    for (;;) {
      let u = -1;
      for (let i = 0; i < pts.length; i++) if (!done[i] && ok[i] && (u < 0 || d[i] < d[u])) u = i;
      if (u < 0) break;
      done[u] = 1;
      for (let v = 0; v < pts.length; v++) {
        if (done[v] || !ok[v]) continue;
        const nd = d[u] + hop(pts[u], pts[v]);
        if (nd < d[v]) d[v] = nd;
      }
    }
    return d;
  });
  return pts.map((p, i) => {
    let best = -1;
    for (let k = 0; k < wings.length; k++) if (far[k][i] < Infinity && (best < 0 || far[k][i] < far[best][i])) best = k;
    if (best >= 0) return best;
    for (let k = 0; k < wings.length; k++) if (fits(wings[k].cfg, p) && (best < 0 || dist(p, wings[k].entrance) < dist(p, wings[best].entrance))) best = k;
    return best;
  });
}

/** Inside one of the boxes [x0, x1, y0, y1, z0, z1]. */
const inAreas = (areas: NonNullable<WingConfig['areas']>, p: P3) => areas.some(([x0, x1, y0, y1, z0, z1]) => p.x >= x0 && p.x < x1 && p.y >= y0 && p.y < y1 && p.z >= z0 && p.z < z1);

/* ---------- packs ---------- */

export interface Cluster {
  pts: Array<InstSpawn & { c: Creature }>;
  at: P3;
  /** A pack of the real pulls: pulled whole. */
  whole?: true;
}

const centroid = (pts: readonly P3[]): P3 => ({
  x: pts.reduce((s, p) => s + p.x, 0) / pts.length,
  y: pts.reduce((s, p) => s + p.y, 0) / pts.length,
  z: pts.reduce((s, p) => s + p.z, 0) / pts.length,
});

/** Elites within `radius` of each other are one pack; then the two packs whose merge costs least (Ward) are merged, down to `max`. */
export function clusterPacks(pts: ReadonlyArray<InstSpawn & { c: Creature }>, radius: number, max: number): { packs: Cluster[]; before: number } {
  const parent = pts.map((_, i) => i);
  const root = (i: number): number => (parent[i] === i ? i : (parent[i] = root(parent[i])));
  neighbours(pts, radius).forEach((ns, i) => ns.forEach((j) => (parent[Math.max(root(i), root(j))] = Math.min(root(i), root(j)))));
  const groups = new Map<number, Array<InstSpawn & { c: Creature }>>();
  pts.forEach((p, i) => {
    const r = root(i);
    groups.set(r, [...(groups.get(r) ?? []), p]);
  });
  const packs: Cluster[] = [...groups.values()].map((g) => ({ pts: g, at: centroid(g) }));
  const before = packs.length;
  while (packs.length > max) {
    let bi = 0;
    let bj = 1;
    let best = Infinity;
    for (let i = 0; i < packs.length; i++) {
      for (let j = i + 1; j < packs.length; j++) {
        const a = packs[i].pts.length;
        const b = packs[j].pts.length;
        const cost = ((a * b) / (a + b)) * dist(packs[i].at, packs[j].at) ** 2;
        if (cost < best) [best, bi, bj] = [cost, i, j];
      }
    }
    const pts2 = [...packs[bi].pts, ...packs[bj].pts];
    packs[bi] = { pts: pts2, at: centroid(pts2) };
    packs.splice(bj, 1);
  }
  return { packs, before };
}

/** The most spawns linked to a boss that are its default adds: a bigger group is a lair's trash, not its adds (Fankriss's 125 drones). */
export const MAX_LINKED_ADDS = 8;

/** creature_linking flags `FLAG_AGGRO_ON_AGGRO` (0x1) and `FLAG_TO_AGGRO_ON_AGGRO` (0x2): the slave fights with its master. Any other flag alone (can't spawn if the boss is dead 0x400, despawn, follow) ties no add. */
export const AGGRO_LINK = 0x3;

/**
 * A pack's monsters (or a boss's adds) by kind: each kind with a loot table, its count. A kind with no table (coins only) is left out
 * of a pack; a boss's add of that kind (`lootless`: Garr's Firesworn, Razuvious's Understudies) is kept, with the `empty` table.
 */
export function mobsOf(pts: ReadonlyArray<InstSpawn & { c: Creature }>, kinds = packKinds(pts).kinds, lootless = false): PackDef['mobs'] {
  const mobs: PackDef['mobs'] = [];
  for (const { entry: e, n: k } of kinds) {
    const lootId = pts.find((p) => p.entry === e)!.c.lootId;
    if ((!lootId && !lootless) || k < 1) continue;
    const loot = lootId ? `creature:${lootId}` : 'empty';
    const id = `npc:${e}`;
    const same = mobs.find((m) => m.id === id && m.loot === loot);
    if (same) same.n += k;
    else mobs.push({ id, loot, n: k });
  }
  return mobs;
}

/**
 * A pack's def: its commonest creature's name (the diagnostics add « × n », the spawns in it), body and level (the spawns'
 * mean), and its monsters by kind: the n spawns split among the cluster's creature entries by their share (largest remainder),
 * each kind with a loot table rolling it once per monster. Kinds with no table (coins only) take their count but give nothing.
 */
export function packDef(cl: Cluster): { def: PackDef; line: FoeLine } {
  const entry = packLead(cl.pts);
  const c = cl.pts.find((p) => p.entry === entry)!.c;
  const w = cl.pts.reduce((s, p) => s + p.share, 0) || 1;
  const { n, kinds: count } = packKinds(cl.pts);
  const level = Math.max(1, Math.round(cl.pts.reduce((s, p) => s + p.share * ((p.c.minLevel + p.c.maxLevel) / 2), 0) / w));
  const mobs = mobsOf(cl.pts, count);
  const loot = mobs.map((m) => `${m.loot} ×${m.n}`).join(', ') || 'empty';
  return { def: { name: c.name, look: c.look, mobs, level, ...(cl.whole ? { whole: true as const } : {}) }, line: { entry, name: n > 1 ? `${c.name} × ${n}` : c.name, level, loot, mobs, why: `${cl.pts.length} spawns`, guids: cl.pts.map((p) => p.guid) } };
}

/**
 * Fills each kind's `at` (a pack's `mobs`): the spots of its spawns, in guid order, `m.n` of them. A kind with fewer spawns than `n`
 * (the largest-remainder rounding of `packKinds`) reuses them cyclically, so `at.length === n` always; a kind comes from the pack's own spawns, so it always has one at least (the validator rejects a pack mob without `at`).
 */
export function placeMobs(mobs: PackDef['mobs'], pts: ReadonlyArray<InstSpawn>, place: (p: InstSpawn) => [number, number, number]): void {
  for (const m of mobs) {
    const mine = pts.filter((p) => `npc:${p.entry}` === m.id).sort((a, b) => a.guid - b.guid);
    if (!mine.length) continue;
    const spots = mine.map(place);
    m.at = Array.from({ length: m.n }, (_, i) => spots[i % spots.length]);
  }
}

/** A spawn's spot on the layout: its place in its floor's picture, rounded and kept EDGE units from the frame as `projectSpawns` does; a floor of -1 takes `fallback`. */
export function spotOn(regions: readonly Region[], floorOf: (p: InstSpawn) => number, fallback: number): (p: InstSpawn) => [number, number, number] {
  const to = (t: number, size: number) => Math.round(Math.max(EDGE, Math.min(size - EDGE, t * size)) * 10) / 10;
  return (p) => {
    const f = floorOf(p) >= 0 ? floorOf(p) : fallback;
    const { u, v } = onPicture({ region: regions[f] }, p.x, p.y);
    return [to(u, LAYOUT_W), to(v, LAYOUT_H), f];
  };
}

/* ---------- the map ---------- */

interface Stop {
  kind: 'pack' | 'boss';
  ref: number;
  /** Its centre: the cluster's centroid, a boss's spawn, an unspawned boss's offset place. */
  at: P3;
  /** The spawns of its cluster (the stop stands on the one nearest `at`): a pack's own monsters' only. */
  pts: P3[];
  /** The floor (an index into the instance's) of a summoned boss the Encounter Journal places; else the floor of its point. */
  floor?: number;
}

/** A spawn of the check picture: its place on a layout floor and whether it is a boss's. */
export type Dot = [x: number, y: number, f: number, boss: number];

/** Layout corners on one floor closer than this (units) to the point before them or after them are dropped. */
const CORNER_GAP = 6;
/** The margin the points keep from the frame's edge, in units. */
const EDGE = 1;
/** A pack's or boss's chest and graveyard offsets, in units. */
const CHEST_OFF = 7;
const GRAVE_OFF = 8;

/** A binary min-heap of [cost, node]. */
class Heap {
  private a: Array<[number, number]> = [];
  get size() {
    return this.a.length;
  }
  push(cost: number, node: number) {
    const a = this.a;
    a.push([cost, node]);
    for (let i = a.length - 1; i > 0; ) {
      const p = (i - 1) >> 1;
      if (a[p][0] <= a[i][0]) break;
      [a[p], a[i]] = [a[i], a[p]];
      i = p;
    }
  }
  pop(): [number, number] {
    const a = this.a;
    const top = a[0];
    const last = a.pop()!;
    if (a.length) {
      a[0] = last;
      for (let i = 0; ; ) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < a.length && a[l][0] < a[m][0]) m = l;
        if (r < a.length && a[r][0] < a[m][0]) m = r;
        if (m === i) break;
        [a[m], a[i]] = [a[i], a[m]];
        i = m;
      }
    }
    return top;
  }
}

/**
 * The cheapest path from `from` to `to` over `adj` (an edge costs its length in yards to the power `power`), as node
 * indexes with both ends; null when none. A power over 1 makes a chain of short hops through the rooms cheaper than one
 * long jump through a wall.
 */
function shortest(pts: readonly P3[], adj: readonly number[][], from: number, to: number, power: number): number[] | null {
  const d = new Float64Array(pts.length).fill(Infinity);
  const prev = new Int32Array(pts.length).fill(-1);
  const heap = new Heap();
  d[from] = 0;
  heap.push(0, from);
  while (heap.size) {
    const [c, u] = heap.pop();
    if (c > d[u]) continue;
    if (u === to) break;
    for (const v of adj[u]) {
      const nd = c + dist(pts[u], pts[v]) ** power;
      if (nd < d[v]) {
        d[v] = nd;
        prev[v] = u;
        heap.push(nd, v);
      }
    }
  }
  if (!Number.isFinite(d[to])) return null;
  const path = [to];
  while (path[0] !== from) path.unshift(prev[path[0]]);
  return path;
}

/**
 * The route's layout on the instance's real floors. Every point (the entrance, each stop, the spawns the route walks
 * through) gets its floor (`assignFloors` over all the instance's spawns, so a point in no WMO group takes its
 * neighbour's floor) and its place in that floor's picture, in the LAYOUT_W × LAYOUT_H frame. A stop stands on the spawn
 * of its cluster nearest its centre. The walk between two stops is the cheapest path over the wing's spawns (hops of
 * `hop` yards at most on a floor, `link` between floors, a hop costing its length to the power `hopPower`) whose spawns in between are the route's corners (corners within CORNER_GAP units of the point
 * before them or after them on one floor are dropped); no path is a straight hop. Two nodes in a row on two floors are
 * a stair. The graveyard is by the entrance. `dots` (the
 * wing's elite spawns) are placed too, for the check picture.
 */
export function placeLayout(maps: InstanceMaps, O: { link: number; hop: number; hopPower: number }, entrance: P3, stops: readonly Stop[], all: readonly P3[], mine: readonly number[], dots: ReadonlyArray<P3 & { boss: number }>, floorBy?: (p: P3) => number): { layout: DungeonLayout; dots: Dot[] } {
  const anchors = stops.map((st) => st.pts.reduce((best, p) => (dist(p, st.at) < dist(best, st.at) ? p : best), st.pts[0]));
  const pool: P3[] = [...all, entrance, ...anchors, ...dots];
  const floorOf = floorBy === undefined ? assignFloors(pool, maps) : pool.map(floorBy);
  const entranceF = floorOf[all.length];
  const anchorF = anchors.map((_, k) => (floorBy === undefined ? stops[k].floor : undefined) ?? floorOf[all.length + 1 + k]);
  const dotF = dots.map((_, k) => floorOf[all.length + 1 + anchors.length + k]);
  const spot = (p: P3, f: number) => {
    const { u, v } = onPicture(maps.floors[f], p.x, p.y);
    const at = (t: number, size: number) => Math.round(Math.max(EDGE, Math.min(size - EDGE, t * size)) * 10) / 10;
    return { x: at(u, LAYOUT_W), y: at(v, LAYOUT_H), f };
  };
  // The graph: the entrance, the stops' spawns, then the wing's spawns.
  const nodes: P3[] = [entrance, ...anchors, ...mine.map((i) => all[i])];
  const nodeF = [entranceF, ...anchorF, ...mine.map((i) => floorOf[i])];
  // Hops of `hop` yards at most on a floor, `link` between two floors (a stair is short).
  const adj = neighbours(nodes, O.hop).map((ns, i) => ns.filter((j) => nodeF[i] === nodeF[j] || dist(nodes[i], nodes[j]) <= O.link));
  const route: LayoutNode[] = [{ ...spot(entrance, entranceF), t: 'start' }];
  stops.forEach((st, k) => {
    const to = spot(anchors[k], anchorF[k]);
    const path = shortest(nodes, adj, k, k + 1, O.hopPower);
    let last: { x: number; y: number; f: number } = route[route.length - 1];
    for (const i of path?.slice(1, -1) ?? []) {
      const c = spot(nodes[i], nodeF[i]);
      if (c.f === last.f && Math.hypot(c.x - last.x, c.y - last.y) < CORNER_GAP) continue;
      if (c.f === to.f && Math.hypot(c.x - to.x, c.y - to.y) < CORNER_GAP) continue;
      route.push(c);
      last = c;
    }
    route.push({ ...to, t: st.kind, ref: st.ref, ...(k === stops.length - 1 ? { last: true } : {}) });
  });
  const end = route[route.length - 1];
  route.push({ x: end.x, y: Math.max(EDGE, Math.min(LAYOUT_H - EDGE, end.y + (end.y > LAYOUT_H / 2 ? -CHEST_OFF : CHEST_OFF))), f: end.f, t: 'chest' });
  const start = route[0];
  const inFrame = (x: number, y: number) => x >= EDGE + 2 && x <= LAYOUT_W - EDGE - 2 && y >= EDGE + 2 && y <= LAYOUT_H - EDGE - 2;
  const [gx, gy] = ([[-1, 0], [1, 0], [0, -1], [0, 1]] as const).map(([dx, dy]) => [start.x + dx * GRAVE_OFF, start.y + dy * GRAVE_OFF]).find(([x, y]) => inFrame(x, y)) ?? [start.x, start.y];
  const graveyard = { x: gx, y: gy, f: start.f };
  // Only the floors something stands on, in the instance's order; every `f` indexes that list.
  const used = [...new Set([...route.map((n) => n.f), graveyard.f])].sort((a, b) => a - b);
  const remap = new Map(used.map((f, i) => [f, i]));
  for (const p of [...route, graveyard]) p.f = remap.get(p.f)!;
  const floors = used.map((f) => ({ map: maps.floors[f].uiMap, name: maps.floors[f].name }));
  const out: Dot[] = [];
  dots.forEach((p, k) => {
    const f = remap.get(dotF[k]);
    if (f === undefined) return;
    const s = spot(p, dotF[k]);
    out.push([s.x, s.y, f, p.boss]);
  });
  return { layout: { floors, route, graveyard }, dots: out };
}

/** The index of a wing's configured floor among the instance's, or a stop naming the floor nobody has. */
export function wingFloor(maps: InstanceMaps, map: number, uiMap: number): number {
  const f = maps.floors.findIndex((x) => x.uiMap === uiMap);
  if (f < 0) throw new Error(`map ${map}: a wing's floor ${uiMap} is not one of the instance's`);
  return f;
}

/**
 * A wing's floor for each point when its config sets them (`floor`: one for all; `floors`: by height, the first whose
 * `below` is over the point's), as an index into the instance's floors; undefined when the WMO groups tell (`assignFloors`).
 */
export function wingFloorBy(maps: InstanceMaps, map: number, cfg: Pick<WingConfig, 'floor' | 'floors'>): ((p: { z: number }) => number) | undefined {
  if (cfg.floor !== undefined && cfg.floors) throw new Error(`map ${map}: a wing sets both floor and floors`);
  if (cfg.floor !== undefined) {
    const f = wingFloor(maps, map, cfg.floor);
    return () => f;
  }
  if (!cfg.floors) return undefined;
  const bands = cfg.floors.map((b, i) => {
    if ((b.below === undefined) !== (i === cfg.floors!.length - 1)) throw new Error(`map ${map}: a wing's floors need a « below » on each but the last`);
    if (i > 0 && b.below !== undefined && b.below <= cfg.floors![i - 1].below!) throw new Error(`map ${map}: a wing's floors go from the lowest up`);
    return { f: wingFloor(maps, map, b.map), below: b.below ?? Infinity };
  });
  return (p) => bands.find((b) => p.z < b.below)!.f;
}

/* ---------- authored routes (issue #231) ---------- */

/**
 * A wing's layout, bosses and packs from its authored entry (routes.json, route-steps.ts): the bosses in the entry's order, each
 * step's trash a pack (the importer's own `packDef`: « Name × n », shares, loot, level; pulled whole), the points as the
 * layout's nodes. The bosses the entry names must be the import's, and every `add` / `drop` a trash elite of the wing: else
 * the import stops naming the id and what is wrong.
 */
export function authoredWing(
  id: string,
  entry: RouteEntry,
  o: { bosses: readonly BossDef[]; layout: DungeonLayout; trash: ReadonlyArray<InstSpawn & { c: Creature }>; trashF: readonly number[]; regions: readonly Region[]; assist: number; groups?: readonly number[][]; patrol?: ReadonlySet<number> },
): { layout: DungeonLayout; bosses: BossDef[]; packs: PackDef[]; packLines: FoeLine[]; spawns: TrashSpawn[]; lostPatrollers: Array<{ point: number; guid: number }> } {
  // A drawn group's first boss stands for it in the route; the others are put at its point, right after it.
  const others = new Map((o.groups ?? []).map((g) => [g[0], g.slice(1)] as const));
  const behind = new Set([...others.values()].flat());
  const entries = o.bosses.map((b) => Number(b.id.slice('npc:'.length))).filter((e) => !behind.has(e));
  const spawns: TrashSpawn[] = o.trash.flatMap((s, i) => (o.trashF[i] >= 0 ? [{ guid: s.guid, entry: s.entry, share: s.share, wx: s.x, wy: s.y, f: o.trashF[i], ...(o.patrol?.has(s.guid) ? { patrol: true as const } : {}) }] : []));
  const problems = checkEntry(entry, entries, o.layout.floors.length, new Set(spawns.map((t) => t.guid)));
  if (problems.length) throw new Error(`${id}: its route in routes.json doesn't fit the import (${problems.join('; ')}): re-edit it in the workshop's Dungeons tab or delete its entry`);
  // The entry's own radius first (the editor's « dungeon radius »), as the workshop draws and counts it, else the config's.
  const sp = stepPacks(entry, spawns, o.regions, entry.assist ?? o.assist);
  // The patrollers a step used to pull and no longer does (the import lists them: the author may place the route again).
  const lostPatrollers: Array<{ point: number; guid: number }> = [];
  if (o.patrol?.size) {
    const before = stepPacks(entry, spawns.map(({ patrol: _, ...t }) => t), o.regions, entry.assist ?? o.assist);
    for (const [g, point] of [...before.owner].sort((a, b) => a[0] - b[0])) if (o.patrol.has(g) && !sp.owner.has(g)) lostPatrollers.push({ point, guid: g });
  }
  const composed = composeLayout(o.layout.floors, entry, sp);
  const byGuid = new Map(o.trash.map((s) => [s.guid, s] as const));
  const bossAdds = new Map<number, BossDef['adds']>();
  for (const [at, guids] of sp.per) {
    const p = entry.route[at];
    if (p.k !== 'boss') continue;
    const adds = mobsOf(guids.map((g) => byGuid.get(g)!), undefined, true);
    if (adds.length) bossAdds.set(p.entry ?? 0, adds);
  }
  const defs = composed.packAt.map((at) => packDef({ pts: sp.per.get(at)!.map((g) => byGuid.get(g)!), at: centroid(sp.per.get(at)!.map((g) => byGuid.get(g)!)), whole: true }));
  const floorOfGuid = new Map(o.trash.map((s, i) => [s.guid, o.trashF[i]] as const));
  defs.forEach((x, k) => {
    const node = composed.layout.route.find((n) => n.t === 'pack' && n.ref === k);
    placeMobs(x.def.mobs, sp.per.get(composed.packAt[k])!.map((g) => byGuid.get(g)!), spotOn(o.regions, (p) => floorOfGuid.get(p.guid) ?? -1, node?.f ?? 0));
  });
  // The drawn groups' other bosses, each a node at its group's first's point: the refs after them shift.
  const order = composed.bosses.flatMap((e) => [e, ...(others.get(e) ?? [])]);
  const route = composed.layout.route.flatMap((n) => {
    if (n.t !== 'boss' || n.ref == null) return [n];
    const e = composed.bosses[n.ref];
    return [{ ...n, ref: order.indexOf(e) }, ...(others.get(e) ?? []).map((x) => ({ ...n, ref: order.indexOf(x) }))];
  });
  return {
    layout: { ...composed.layout, route },
    bosses: order.map((e) => {
      const b = o.bosses.find((x) => x.id === `npc:${e}`)!;
      const adds = bossAdds.get(e);
      return adds ? { ...b, adds } : b;
    }),
    packs: defs.map((x) => x.def),
    packLines: defs.map((x) => x.line),
    spawns,
    lostPatrollers,
  };
}

/* ---------- real patrols (issue #37) ---------- */

/** Its path's points on the layout, as a point of a floor: the floors the layout shows, the frame's margin kept. */
function onFrame(maps: InstanceMaps, f: number, p: P3): { x: number; y: number } {
  const { u, v } = onPicture(maps.floors[f], p.x, p.y);
  const at = (t: number, size: number) => Math.round(Math.max(EDGE, Math.min(size - EDGE, t * size)) * 10) / 10;
  return { x: at(u, LAYOUT_W), y: at(v, LAYOUT_H) };
}

/**
 * The wing's patrols as defs, without their `near`: each group's creatures as a pack (`packDef`, pulled whole, its walker's kind first),
 * its path on the layout (floors as `placeLayout` takes them). A point off the layout's floors is dropped, and a patrol left with fewer than
 * 2 points with it. `world` holds each kept point's yards, in the path's order and its floor, for `patrolNear`.
 */
export function placePatrols(
  groups: readonly PatrolGroup[],
  fighters: ReadonlyArray<InstSpawn & { c: Creature }>,
  o: { maps: InstanceMaps; layout: DungeonLayout; floorBy?: (p: P3) => number },
): Array<{ group: PatrolGroup; def: PatrolDef; name: string; level: number; world: Array<P3 & { f: number }> }> {
  const byGuid = new Map(fighters.map((s) => [s.guid, s] as const));
  const out: ReturnType<typeof placePatrols> = [];
  for (const group of groups) {
    const pts = group.guids.flatMap((g) => byGuid.get(g) ?? []);
    if (!pts.length) continue;
    const { def } = packDef({ pts, at: centroid(pts), whole: true });
    let mobs = def.mobs.length ? def.mobs : mobsOf(pts, undefined, true);
    const lead = `npc:${byGuid.get(group.leader)?.entry}`;
    mobs = [...mobs.filter((m) => m.id === lead), ...mobs.filter((m) => m.id !== lead)];
    if (!mobs.length) continue;
    const floorOf = o.floorBy === undefined ? assignFloors(group.path, o.maps) : group.path.map(o.floorBy);
    const path: PatrolDef['path'] = [];
    const world: Array<P3 & { f: number }> = [];
    group.path.forEach((p, i) => {
      const f = o.layout.floors.findIndex((fl) => fl.map === o.maps.floors[floorOf[i]]?.uiMap);
      if (f < 0) return;
      path.push({ ...onFrame(o.maps, floorOf[i], p), f });
      world.push({ x: p.x, y: p.y, z: p.z, f });
    });
    if (path.length < 2) continue;
    const { name, look, level } = def;
    out.push({ group, def: { name, look, level, mobs, path, near: [] }, name, level, world });
  }
  return out;
}

/** The distance in yards (2D) from a point to the segment a-b. */
function segmentDist(px: number, py: number, a: { x: number; y: number }, b: { x: number; y: number }): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = dx * dx + dy * dy;
  const t = len === 0 ? 0 : Math.max(0, Math.min(1, ((px - a.x) * dx + (py - a.y) * dy) / len));
  return Math.hypot(px - (a.x + t * dx), py - (a.y + t * dy));
}

/**
 * The fights a patrol's path passes within `scan` yards of, on the final layout: each pack or boss node's point in yards
 * (`frameToWorld`) against the segments of the path that lie on the node's floor, `yd` rounded to 0.1. Sorted by route node.
 */
export function patrolNear(world: ReadonlyArray<{ x: number; y: number; f: number }>, layout: DungeonLayout, regions: readonly Region[], scan: number): PatrolDef['near'] {
  const near: PatrolDef['near'] = [];
  for (const n of layout.route) {
    if ((n.t !== 'pack' && n.t !== 'boss') || n.ref == null || !regions[n.f]) continue;
    const at = frameToWorld(regions[n.f], n.x, n.y);
    let best = Infinity;
    for (let i = 1; i < world.length; i++) if (world[i - 1].f === n.f && world[i].f === n.f) best = Math.min(best, segmentDist(at.x, at.y, world[i - 1], world[i]));
    if (best <= scan) near.push({ t: n.t, ref: n.ref, yd: Math.round(best * 10) / 10 });
  }
  return near;
}

/* ---------- the pass ---------- */

/** Every configured instance → its dungeons (one per wing) or its raid. */
export function buildDungeons(input: DungeonInput): DungeonResult {
  const { cfg } = input;
  const O = cfg.dungeonMap;
  const out: DungeonResult = { dungeons: [], raids: [], wings: [], empty: [], skipped: [], lootIds: new Set() };
  for (const d of cfg.dungeons) {
    if (!input.maps.maps[String(d.map)]) throw new Error(`map ${d.map} has no floors in the dungeon maps: npm run dungeon-maps -- export`);
  }
  const built = new Set<string>();
  for (const d of cfg.dungeons) {
    const spawns = input.spawns.filter((s) => s.map === d.map).sort((a, b) => a.guid - b.guid);
    if (!spawns.length) {
      out.empty.push(d.map);
      continue;
    }
    const raid = !!d.raid;
    const maps = input.maps.maps[String(d.map)];
    const wings = wingsOf(d, input.triggers, spawns);
    const wingOf = assignWings(wings, spawns, O.link);
    // A wing's own pins are its own, wherever the walk sent them.
    wings.forEach((w, k) => spawns.forEach((s, i) => w.cfg.bosses?.includes(s.entry) && (wingOf[i] = k)));
    // How many times each creature is spawned in the instance (a boss is spawned once).
    const count = new Map<number, number>();
    for (const s of spawns) count.set(s.entry, (count.get(s.entry) ?? 0) + 1);
    const inst = input.instances.get(d.map);
    const names = wings.map((w) => w.cfg.name?.trim() || doorName(w.triggers[0]?.name ?? '') || '');
    // The words the doors' names share (the instance's name): each wing is the rest.
    const common = commonPrefix(names);
    const pins = (w: WingConfig) => [...(w.bosses ?? []), ...(d.bosses ?? [])];
    // An instance's bosses are the client's encounters of its map (null: none listed, the level rule below).
    const onMap = new Set(spawns.map((s) => s.entry));
    const enc = dungeonEncounters(d, input, onMap);
    // Where the client's Encounter Journal prints a boss on the instance's floors: by its encounter's name, then its own.
    const journalOf = (e: number): { x: number; y: number; floor: number } | null => {
      const group = Object.entries(d.encounters ?? {}).find(([, es]) => es.includes(e))?.[0];
      for (const n of [enc?.name.get(e), group, input.creature(e)?.name]) {
        const j = n ? maps.encounters?.find((x) => normName(x.name) === normName(n)) : undefined;
        const fl = j ? maps.floors.findIndex((f) => f.uiMap === j.uiMap) : -1;
        if (j && fl >= 0) return { ...fromPicture(maps.floors[fl], j.u, j.v), floor: fl };
      }
      return null;
    };
    // An encounter's creature no spawn holds belongs to the wing that pins it, else to the wing of the spawn nearest where it
    // is summoned (the journal's place, or the config's pin), else to the last wing.
    const encWing = new Map<number, number>();
    for (const e of enc?.order.keys() ?? []) {
      if (onMap.has(e)) continue;
      let wing = wings.findIndex((w) => w.cfg.bosses?.includes(e));
      if (wing < 0) {
        const pin = d.summoned?.[String(e)];
        const at = pin ? { x: pin[0], y: pin[1], z: pin[2] } : journalOf(e);
        let bd = Infinity;
        wing = wings.length - 1;
        if (at) spawns.forEach((s, i) => {
          const dd = Math.hypot(s.x - at.x, s.y - at.y) + ('z' in at ? Math.abs(s.z - at.z) : 0);
          if (wingOf[i] >= 0 && dd < bd) [bd, wing] = [dd, wingOf[i]];
        });
      }
      encWing.set(e, wing);
    }
    wings.forEach((w, k) => {
      const mine = spawns.filter((_, i) => wingOf[i] === k);
      const elites = mine
        .map((s) => ({ ...s, c: input.creature(s.entry)! }))
        .filter((s) => s.c && ((s.c.rank >= 1 && s.c.rank <= 3 && (s.c.trash || s.c.boss)) || pins(w.cfg).includes(s.entry) || enc?.order.has(s.entry)));
      if (!elites.length) return void out.skipped.push(`${d.map}#${k + 1}: no elite spawn`);
      const top = Math.max(...elites.map((s) => s.c.maxLevel));
      const not = new Set([...(d.notBosses ?? []), ...(w.cfg.notBosses ?? [])]);
      const pinned = pins(w.cfg);
      // Boss candidates: pinned, rank 3, or a single always-up elite near the top, all with a loot table.
      const why = (s: (typeof elites)[number]): string | null => {
        if (enc) return enc.order.has(s.entry) ? 'encounter' : null;
        if (pinned.includes(s.entry)) return 'pinned';
        if (not.has(s.entry) || !s.c.boss || !s.c.lootId) return null;
        if (s.c.rank === 3) return 'rank 3';
        return count.get(s.entry) === 1 && s.share >= 0.9 && s.c.maxLevel >= top - 3 ? 'single' : null;
      };
      const seen = new Set<number>();
      let cands = elites.flatMap((s) => {
        const reason = why(s);
        if (!reason || seen.has(s.entry)) return [];
        seen.add(s.entry);
        return [{ s, reason, at: s as P3 }];
      });
      // Pins with no spawn in the instance (a boss a script summons) belong to the wing that pins them, or to the last wing.
      const spawned = new Set(spawns.map((s) => s.entry));
      const unspawned = enc
        ? [...encWing].filter(([, at]) => at === k).map(([e]) => e).sort((a, b) => enc.order.get(a)! - enc.order.get(b)!)
        : [...(w.cfg.bosses ?? []), ...(k === wings.length - 1 ? (d.bosses ?? []) : [])].filter((e) => !spawned.has(e) && !seen.has(e) && input.creature(e));
      const order = (e: number) => (pinned.includes(e) ? pinned.indexOf(e) : 1e6);
      cands.sort((a, b) => order(a.s.entry) - order(b.s.entry) || Number(b.s.c.rank === 3) - Number(a.s.c.rank === 3) || b.s.c.maxLevel - a.s.c.maxLevel || dist(b.at, w.entrance) - dist(a.at, w.entrance) || a.s.entry - b.s.entry);
      // The client's encounters are all kept; the level rule keeps `maxBosses` (`raidBosses`).
      const cap = enc ? Infinity : raid ? O.raidBosses : O.maxBosses;
      const dropped = cands.slice(Math.max(0, cap - unspawned.length)).map((x) => `${x.s.entry} ${x.s.c.name}`);
      cands = cands.slice(0, Math.max(0, cap - unspawned.length));
      const bossEntries = new Set([...cands.map((x) => x.s.entry), ...unspawned]);
      // Packs: the other elites fit to fight, rare spawn points aside.
      const trash = elites.filter((s) => !bossEntries.has(s.entry) && s.c.trash && s.c.rank !== 3 && s.share > 0);
      // What an authored route's steps may pull (issue #231): the packs' trash, and the normal creatures fit to fight too (a Defias Miner),
      // not the ones that talk (npc flags); a critter (type 8) or a friendly is no fighter already (`trash`).
      const normal = mine.flatMap((s) => {
        const c = input.creature(s.entry);
        return c && !bossEntries.has(s.entry) && c.trash && !c.talks && s.share > 0 && (c.rank === 0 || c.rank === 4) ? [{ ...s, c }] : [];
      });
      const fighters = [...trash, ...normal].sort((a, b) => a.guid - b.guid);
      const { packs: clusters, before } = clusterPacks(trash, O.radius, raid ? O.raidPacks : O.packs);
      if (!cands.length && !unspawned.length) return void out.skipped.push(`${d.map}#${k + 1}: no boss`);
      // The last boss: the config's, else the highest level, farthest from the entrance.
      const lastEntry = w.cfg.last ?? d.last ?? [...cands].sort((a, b) => b.s.c.maxLevel - a.s.c.maxLevel || dist(b.at, w.entrance) - dist(a.at, w.entrance) || a.s.entry - b.s.entry)[0]?.s.entry ?? unspawned[unspawned.length - 1];
      // The route: the nearest stop not met yet, from the entrance; the unspawned pins, then the last boss, at the end.
      type Raw = { kind: 'pack' | 'boss'; at: P3; pts: P3[]; boss?: (typeof cands)[number]; pack?: Cluster; entry?: number; floor?: number };
      const raw: Raw[] = [...clusters.map((c): Raw => ({ kind: 'pack', at: c.at, pts: c.pts, pack: c })), ...cands.map((b): Raw => ({ kind: 'boss', at: b.at, pts: [b.at], boss: b, entry: b.s.entry }))];
      const lastRaw = raw.find((x) => x.entry === lastEntry);
      const left = raw.filter((x) => x !== lastRaw);
      const path: Raw[] = [];
      let here: P3 = w.entrance;
      while (left.length) {
        let bi = 0;
        for (let i = 1; i < left.length; i++) if (dist(here, left[i].at) < dist(here, left[bi].at)) bi = i;
        const [next] = left.splice(bi, 1);
        path.push(next);
        here = next.at;
      }
      // The unspawned pins (a boss a script summons has no place in the dump): before the last boss, the last one at the end;
      // each where the client's Encounter Journal prints it, else where the config pins its summon.
      const summoned = (e: number): Raw => {
        const name = input.creature(e)!.name;
        const j = journalOf(e);
        if (j) {
          const at = { x: j.x, y: j.y, z: w.entrance.z };
          return { kind: 'boss', at, pts: [at], entry: e, floor: j.floor };
        }
        const pin = d.summoned?.[String(e)];
        if (!pin) throw new Error(`${d.map}: boss ${e} ${name} has no spawn, no place in the Encounter Journal (npm run dungeon-maps -- export --retail) and no pin in the config's \`summoned\` (its summon's [x, y, z] in CMaNGOS's script)`);
        const at = { x: pin[0], y: pin[1], z: pin[2] };
        return { kind: 'boss', at, pts: [at], entry: e };
      };
      for (const e of unspawned.filter((e) => e !== lastEntry)) path.push(summoned(e));
      if (lastRaw) path.push(lastRaw);
      else if (unspawned.includes(lastEntry)) path.push(summoned(lastEntry));
      // A raid's bosses, and a dungeon's from the client's encounters, are in Classic's order (the client's OrderIndex; a
      // dungeon's last boss stays last): the packs go back between them where the walk lengthens least, from the entrance.
      if (enc || (raid && input.encounters)) {
        const rank = enc ? enc.order : classicOrder(d, input.encounters!.rows, path.filter((x) => x.kind === 'boss').map((x) => ({ entry: x.entry!, name: input.creature(x.entry!)!.name })));
        const isLast = (x: Raw) => (enc && x.entry === lastEntry ? 1 : 0);
        const seq = path.filter((x) => x.kind === 'boss').sort((a, b) => isLast(a) - isLast(b) || rank.get(a.entry!)! - rank.get(b.entry!)!);
        for (const pk of path.filter((x) => x.kind === 'pack')) {
          let bi = 0;
          let bc = Infinity;
          for (let i = 0; i <= seq.length; i++) {
            const prev = i ? seq[i - 1].at : w.entrance;
            const cost = dist(prev, pk.at) + (i < seq.length ? dist(pk.at, seq[i].at) - dist(prev, seq[i].at) : 0);
            if (cost < bc) [bc, bi] = [cost, i];
          }
          seq.splice(bi, 0, pk);
        }
        path.splice(0, path.length, ...seq);
      }
      // The route ends on a boss (a `last` the config names wrongly can leave a pack there).
      if (path[path.length - 1].kind !== 'boss') {
        const b = path.map((x) => x.kind).lastIndexOf('boss');
        path.push(...path.splice(b, 1));
      }
      // Defs in route order: the route's refs are their indexes.
      const bosses: BossDef[] = [];
      const packs: PackDef[] = [];
      const packPts: Array<ReadonlyArray<InstSpawn>> = [];
      const bossLines: FoeLine[] = [];
      const packLines: FoeLine[] = [];
      const stops: Stop[] = path.map((x) => {
        if (x.kind === 'pack') {
          const { def, line } = packDef(x.pack!);
          for (const m of def.mobs) out.lootIds.add(Number(m.loot.split(':')[1]));
          packs.push(def);
          packPts.push(x.pack!.pts);
          packLines.push(line);
          // The stop stands on one of the pack's own monsters (a kind of its def), the nearest its centre.
          const own = x.pts.filter((p) => def.mobs.some((m) => m.id === `npc:${(p as InstSpawn).entry}`));
          return { kind: 'pack', ref: packs.length - 1, at: x.at, pts: own.length ? own : x.pts };
        }
        const c = input.creature(x.entry!)!;
        const loot = c.lootId ? `creature:${c.lootId}` : 'empty';
        if (c.lootId) out.lootIds.add(c.lootId);
        bosses.push({ id: `npc:${c.entry}`, name: c.name, loot, look: c.look, level: c.maxLevel });
        bossLines.push({ entry: c.entry, name: c.name, level: c.maxLevel, loot, why: x.boss?.reason ?? 'pinned, not spawned' });
        return { kind: 'boss', ref: bosses.length - 1, at: x.at, pts: x.pts, ...(x.floor !== undefined ? { floor: x.floor } : {}) };
      });
      const multi = wings.length > 1;
      const id = raid ? `raid:${d.map}` : multi ? `dungeon:${d.map}:${k + 1}` : `dungeon:${d.map}`;
      const placed = placeLayout(maps, O, w.entrance, stops, spawns, spawns.flatMap((_, i) => (wingOf[i] === k ? [i] : [])), elites.map((s) => ({ x: s.x, y: s.y, z: s.z, boss: bossEntries.has(s.entry) ? 1 : 0 })), wingFloorBy(maps, d.map, w.cfg));
      const dots = placed.dots;
      const label = multi ? names[k].slice(common.length).trim() || names[k] || `${k + 1}` : '';
      const base = d.name?.trim() || (multi ? common.trim() : names[k]) || `Instance ${d.map}`;
      const wingName = w.cfg.name?.trim() || label;
      const name = multi ? (d.name?.trim() ? `${base} – ${wingName}` : names[k] || `${base} ${k + 1}`) : base;
      const band: [number, number] = [
        w.cfg.minLevel ?? (multi ? percentile(trash.map((s) => s.c.minLevel), 0.05) ?? d.minLevel : d.minLevel),
        w.cfg.maxLevel ?? (multi ? Math.max(...elites.map((s) => s.c.maxLevel)) : d.maxLevel),
      ];
      const ghost = inst?.ghost;
      const zoneId = w.cfg.zone ?? d.zone ?? (ghost ? input.zoneAt(ghost.map, ghost.x, ghost.y) : null);
      const theme = themeOf(elites);
      const size = w.cfg.size ?? d.size ?? (raid ? (inst?.maxPlayers ?? 40) : 5);
      const zone = zoneId !== null ? `zone:${zoneId}` : undefined;
      built.add(id);
      // The fighters the steps of an authored route may pull, each on its floor of the layout (the floors the import placed).
      const floorBy = wingFloorBy(maps, d.map, w.cfg);
      const floorOf = floorBy === undefined ? assignFloors(mine, maps) : mine.map(floorBy);
      const onLayout = new Map(mine.map((s, i) => [s.guid, placed.layout.floors.findIndex((fl) => fl.map === maps.floors[floorOf[i]]?.uiMap)] as const));
      const trashF = fighters.map((s) => onLayout.get(s.guid) ?? -1);
      const regions = placed.layout.floors.map((fl) => maps.floors.find((x) => x.uiMap === fl.map)!.region as Region);
      packs.forEach((def, k) => {
        const node = placed.layout.route.find((n) => n.t === 'pack' && n.ref === k);
        placeMobs(def.mobs, packPts[k], spotOn(regions, (p) => onLayout.get(p.guid) ?? -1, node?.f ?? 0));
      });
      // The linked spawns of each boss: slaves of its spawn by guid, and the spawns of a slave entry whose template names the boss, within its search range
      // (range 0: the whole map). A group of more than MAX_LINKED_ADDS (one link source) is a lair's trash, no add of its boss.
      const fighterByGuid = new Map(fighters.map((s) => [s.guid, s] as const));
      const bossAdds: Record<number, number[]> = {};
      for (const e of bossEntries) {
        const bossSpawns = mine.filter((s) => s.entry === e);
        const linked = new Set<number>();
        const masters = new Set(bossSpawns.map((s) => s.guid));
        // Each link source is a group of its own: slaves by guid, then each slave entry of a template (within its search range of the boss, 0: anywhere in the map).
        // Only a slave that stands within linkedAddRange yards of the boss (3D, its nearest spawn) fights beside it: CMaNGOS pulls a linked slave only if it is still alive, and groups clear the far ones first.
        const near = (s: { x: number; y: number; z: number }) => bossSpawns.some((b) => Math.hypot(b.x - s.x, b.y - s.y, b.z - s.z) <= (cfg.linkedAddRange ?? Infinity));
        const guidGroup = (input.links ?? []).filter((l) => l.flag & AGGRO_LINK && masters.has(l.master) && fighterByGuid.has(l.guid) && near(fighterByGuid.get(l.guid)!)).map((l) => l.guid);
        const groups: number[][] = [guidGroup];
        for (const t of input.linkTemplates ?? []) {
          if (t.master !== e || t.map !== d.map || !(t.flag & AGGRO_LINK)) continue;
          groups.push(fighters.filter((s) => s.entry === t.entry && near(s) && (t.range <= 0 || bossSpawns.some((b) => Math.hypot(b.x - s.x, b.y - s.y) <= t.range))).map((s) => s.guid));
        }
        for (const gr of groups) if (gr.length && gr.length <= MAX_LINKED_ADDS) for (const x of gr) linked.add(x);
        if (linked.size) bossAdds[e] = [...linked].sort((a, b) => a - b);
      }
      // The real patrols (issue #37): the walkers' groups, left out of every step, each placed on the layout's floors.
      const placedPatrols = placePatrols(
        patrolGroups(fighters, input, { entries: bossEntries, guids: new Set(Object.values(bossAdds).flat()) }),
        fighters,
        { maps, layout: placed.layout, floorBy },
      );
      const patrolGuids = new Set(placedPatrols.flatMap((x) => x.group.guids));
      let layout = placed.layout;
      let bosses2 = bosses;
      let packs2 = packs;
      let packLines2 = packLines;
      let lostPatrollers: Array<{ point: number; guid: number }> = [];
      const authored = input.routes?.[id];
      if (authored) {
        const a = authoredWing(id, authored, { bosses, layout, trash: fighters, trashF, regions, assist: O.assist ?? 10, groups: enc?.groups, patrol: patrolGuids });
        ({ layout, bosses: bosses2, packs: packs2, packLines: packLines2 } = { layout: a.layout, bosses: a.bosses, packs: a.packs, packLines: a.packLines });
        lostPatrollers = a.lostPatrollers;
        for (const p of packs2) for (const m of p.mobs) out.lootIds.add(Number(m.loot.split(':')[1]));
        // A boss's script summons (config `summonedAdds`): creatures with no spawn to link, its adds beside the authored ones.
        for (const b of bosses2) {
          const e = Number(b.id.slice('npc:'.length));
          const mobs: PackDef['mobs'] = [];
          for (const [se, n] of cfg.summonedAdds?.[String(e)] ?? []) {
            const c = input.creature(se);
            if (!c) throw new Error(`${id}: summonedAdds ${e}: creature ${se} has no template or no model in the dump`);
            mobs.push(...mobsOf([{ guid: 0, map: d.map, x: 0, y: 0, z: 0, entry: se, share: 1, c }], [{ entry: se, n }], true));
          }
          if (mobs.length) b.adds = [...(b.adds ?? []), ...mobs];
        }
        for (const b of bosses2) for (const m of b.adds ?? []) if (m.loot !== 'empty') out.lootIds.add(Number(m.loot.split(':')[1]));
      }
      // The drawn groups by index in the bosses (sim/draws.ts picks one per run).
      const draws = (enc?.groups ?? []).map((gr) => gr.map((e) => bosses2.findIndex((b) => b.id === `npc:${e}`))).filter((gr) => gr.every((i) => i >= 0));
      if (draws.length !== (enc?.groups.length ?? 0)) throw new Error(`${id}: a drawn group's bosses are not all in the instance`);
      const trashOut: TrashSpawn[] = fighters.flatMap((s, i) => (trashF[i] >= 0 ? [{ guid: s.guid, entry: s.entry, share: s.share, wx: s.x, wy: s.y, f: trashF[i], ...(patrolGuids.has(s.guid) ? { patrol: true as const } : {}) }] : []));
      // Each patrol's fights within the scan, on the final layout (authored or not).
      const patrols = placedPatrols.map((x) => ({ ...x, def: { ...x.def, near: patrolNear(x.world, layout, regions, O.patrolScan ?? 30) } }));
      for (const x of patrols) for (const m of x.def.mobs) if (m.loot !== 'empty') out.lootIds.add(Number(m.loot.split(':')[1]));
      if (raid) {
        const r: RaidDef = { id, name, minLevel: band[0], maxLevel: band[1], size, lockout: 'week', bosses: bosses2, packs: packs2, layout, theme };
        if (draws.length) r.draws = draws;
        if (patrols.length) r.patrols = patrols.map((x) => x.def);
        if (zone) r.zone = zone;
        out.raids.push(r);
      } else {
        const dj: DungeonDef = { id, name, minLevel: band[0], maxLevel: band[1], theme, bosses: bosses2, packs: packs2, layout };
        if (draws.length) dj.draws = draws;
        if (patrols.length) dj.patrols = patrols.map((x) => x.def);
        if (zone) dj.zone = zone;
        if (multi) dj.wing = wingName;
        if (size !== 5) dj.size = size;
        out.dungeons.push(dj);
      }
      out.wings.push({
        id, name, map: d.map, raid, band, size, zone: zoneId, theme, triggers: w.triggers.map((t) => t.id), elites: elites.length, clusters: before,
        bosses: bossLines, packs: packLines2, dropped, layout,
        dots, trash: trashOut, bossAdds,
        patrols: patrols.map((x) => ({ leader: x.group.leader, guids: x.group.guids, name: x.name, level: x.level, points: x.def.path.length, near: x.def.near.length })),
        lostPatrollers,
      });
    });
  }
  const stale = Object.keys(input.routes ?? {}).filter((id) => !built.has(id));
  if (stale.length) throw new Error(`routes.json holds routes for ${stale.join(', ')}, which the import doesn't build: delete the entries`);
  // The finder lists them by level.
  out.dungeons.sort((a, b) => a.minLevel - b.minLevel || a.maxLevel - b.maxLevel || (a.id < b.id ? -1 : 1));
  return out;
}

/** The words every name starts with (the instance's, before each wing's), or '' for one name. */
function commonPrefix(names: readonly string[]): string {
  if (names.length < 2) return '';
  const words = names.map((n) => n.split(/\s+/));
  const out: string[] = [];
  for (let i = 0; words.every((w) => i < w.length - 1 && w[i] === words[0][i]); i++) out.push(words[0][i]);
  return out.join(' ');
}

const percentile = (xs: number[], p: number): number | undefined => {
  if (!xs.length) return undefined;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(p * s.length))];
};

/* ---------- the check picture ---------- */

/**
 * A wing's map over the client's floor pictures, to check by eye: each floor it uses at 3 pixels per unit (two floors
 * across), the route in gold with a small mark at each corner, the packs orange, the bosses red (the last white), the
 * start blue, the chest yellow, the graveyard green, a floor change (a stair) cyan at both of its
 * ends, and every elite spawn projected (white, a boss's red) over it. `pictures` holds each floor's picture by UiMap
 * id; one that is missing is an error.
 */
export function checkDungeon(layout: DungeonLayout, dots: ReadonlyArray<Dot>, pictures: ReadonlyMap<number, Rgba>): Rgba {
  const K = 3;
  const cols = layout.floors.length > 1 ? 2 : 1;
  const rows = Math.ceil(layout.floors.length / cols);
  const CW = LAYOUT_W * K;
  const CH = LAYOUT_H * K;
  const W = CW * cols;
  const H = CH * rows;
  const data = new Uint8Array(W * H * 4);
  const put = (f: number, x: number, y: number, [r, g, b]: readonly number[]) => {
    x = Math.round(x * K);
    y = Math.round(y * K);
    if (x < 0 || y < 0 || x >= CW || y >= CH) return;
    data.set([r, g, b, 255], (((f / cols) | 0) * CH + y) * W * 4 + ((f % cols) * CW + x) * 4);
  };
  const box = (f: number, x: number, y: number, s: number, col: readonly number[]) => {
    for (let j = -s; j <= s; j++) for (let i = -s; i <= s; i++) put(f, x + i / K, y + j / K, col);
  };
  const line = (f: number, a: { x: number; y: number }, b: { x: number; y: number }, col: readonly number[]) => {
    const n = Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y)) * K;
    for (let k = 0; k <= n; k++) put(f, a.x + ((b.x - a.x) * k) / Math.max(1, n), a.y + ((b.y - a.y) * k) / Math.max(1, n), col);
  };
  layout.floors.forEach((fl, f) => {
    const pic = pictures.get(fl.map);
    if (!pic) throw new Error(`the picture of floor ${fl.map} (${fl.name}) is missing: npm run dungeon-maps -- export`);
    for (let y = 0; y < CH; y++) {
      for (let x = 0; x < CW; x++) {
        const s = (Math.min(pic.height - 1, Math.floor((y * pic.height) / CH)) * pic.width + Math.min(pic.width - 1, Math.floor((x * pic.width) / CW))) * 4;
        const o = (((f / cols) | 0) * CH + y) * W * 4 + ((f % cols) * CW + x) * 4;
        // Dimmed, so the marks read over it.
        data.set([pic.data[s] * 0.7, pic.data[s + 1] * 0.7, pic.data[s + 2] * 0.7, 255], o);
      }
    }
  });
  const stair = [60, 230, 230];
  for (let i = 1; i < layout.route.length; i++) {
    const a = layout.route[i - 1];
    const b = layout.route[i];
    if (a.f === b.f) line(a.f, a, b, [200, 160, 60]);
    else [box(a.f, a.x, a.y, 3, stair), box(b.f, b.x, b.y, 3, stair)];
  }
  for (const [x, y, f, boss] of dots) box(f, x, y, 1, boss ? [255, 70, 60] : [235, 235, 235]);
  for (const n of layout.route) {
    if (n.t === 'pack') box(n.f, n.x, n.y, 4, [240, 150, 40]);
    else if (n.t === 'boss') box(n.f, n.x, n.y, 5, n.last ? [255, 255, 255] : [220, 40, 40]);
    else if (n.t === 'start') box(n.f, n.x, n.y, 4, [90, 200, 255]);
    else if (n.t === 'chest') box(n.f, n.x, n.y, 3, [255, 220, 90]);
    else box(n.f, n.x, n.y, 1, [200, 160, 60]);
  }
  box(layout.graveyard.f, layout.graveyard.x, layout.graveyard.y, 4, [70, 170, 70]);
  return { width: W, height: H, data };
}
