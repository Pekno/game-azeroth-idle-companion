import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import type { RouteEntries, RouteEntry } from '../../src/content/route-steps.ts';
import type { BossDef, DungeonDef, PackDef, RaidDef } from '../../src/content/types.ts';
import { buildDungeons, type DungeonInput, type WingReport } from '../import-cmangos/dungeons.ts';

/*
 * The workshop's route authoring on disk (issue #231): tools/import-cmangos/routes.json holds an entry per instance, and a
 * save rebuilds that one instance with the importer's own `buildDungeons` on the captured dungeon-pass input (input.ts), then
 * patches its layout, its bosses' order, its packs and the achievements that name its bosses by index into
 * src/content/world.json. `JSON.stringify` of the parsed world gives back the importer's own bytes, so only those change.
 * What the import derives from the packs elsewhere (the set pieces' drop places, the crafting sources) is exact after the next
 * full import; a pack that needs a loot table the world lacks is not patched (routes.json is still saved).
 */

export class RouteError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export interface RoutePaths {
  world: string;
  routes: string;
  /** The drafts: entries saved unchecked between passes (gitignored, local/dungeon-routes/drafts.json); the import never reads them. */
  drafts?: string;
}

type Inst = DungeonDef | RaidDef;
export interface World {
  dungeons: DungeonDef[];
  raids: RaidDef[];
  lootTables: Record<string, unknown>;
  achievements: Array<{ crit?: { t?: string; of?: Array<{ inst: string; boss: number }> } }>;
}

export function readRoutes(file: string): RouteEntries {
  return existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as RouteEntries) : {};
}

/** routes.json as the importer's committed input: ids sorted, pretty-printed. */
export function writeRoutes(file: string, routes: RouteEntries): void {
  const sorted: RouteEntries = {};
  for (const id of Object.keys(routes).sort()) sorted[id] = routes[id];
  writeFileSync(file, `${JSON.stringify(sorted, null, 2)}\n`);
}

/** What the importer builds for one instance: with its authored entry, or (none) its automatic layout and packs. */
export function buildInstance(input: DungeonInput, id: string, entry?: RouteEntry): { def: Inst; wing: WingReport } {
  const map = /^(?:dungeon|raid):(\d+)/.exec(id)?.[1];
  const d = map === undefined ? undefined : input.cfg.dungeons.find((x) => x.map === Number(map));
  if (!d) throw new RouteError(404, `${id}: no such instance in the importer's config`);
  let out: ReturnType<typeof buildDungeons>;
  try {
    out = buildDungeons({ ...input, cfg: { ...input.cfg, dungeons: [d] }, routes: entry ? { [id]: entry } : undefined });
  } catch (e) {
    throw new RouteError(400, (e as Error).message);
  }
  const def = [...out.dungeons, ...out.raids].find((x) => x.id === id);
  const wing = out.wings.find((w) => w.id === id);
  if (!def || !wing) throw new RouteError(404, `${id}: the importer builds no such wing`);
  return { def, wing };
}

/** The world with `id`'s layout, bosses' order, packs and achievements' boss indexes as the import builds them; throws why it can't. */
export function patchInstance(world: World, id: string, built: Inst, skinOf?: (entry: number) => number): void {
  const all: Inst[] = [...world.dungeons, ...world.raids];
  const inst = all.find((x) => x.id === id);
  if (!inst) throw new RouteError(404, `${id}: no such dungeon or raid in the world`);
  // A kind's skinning table (the import adds it after the dungeon pass): from the dump's input, else read off the world's own instance defs.
  const skin = new Map<string, string | undefined>();
  for (const d of all) {
    for (const b of d.bosses) {
      skin.set(b.id, b.skin);
      for (const m of b.adds ?? []) skin.set(m.id, m.skin);
    }
    for (const p of d.packs) for (const m of p.mobs) skin.set(m.id, m.skin);
  }
  const mobOf = (m: PackDef['mobs'][number]): PackDef['mobs'][number] => {
    if (!(m.loot in world.lootTables)) throw new RouteError(409, `${m.loot} (${m.id}) has no loot table in the world yet: saved to routes.json, but world.json needs the full import (npm run import:cmangos -- build) before it plays this pack`);
    if (skinOf) {
      const t = skinOf(Number(m.id.slice('npc:'.length)));
      if (t > 0 && !(`skin:${t}` in world.lootTables)) throw new RouteError(409, `skin:${t} (${m.id}) has no skinning table in the world yet: saved to routes.json, but world.json needs the full import before it plays this pack`);
      return t > 0 ? { ...m, skin: `skin:${t}` } : m;
    }
    if (!skin.has(m.id)) throw new RouteError(409, `${m.id} is new to the instances' packs: saved to routes.json, but world.json needs the full import before it plays this pack`);
    const s = skin.get(m.id);
    return s ? { ...m, skin: s } : m;
  };
  const bosses: BossDef[] = built.bosses.map((b) => {
    const old = inst.bosses.find((o) => o.id === b.id);
    if (!old) throw new RouteError(409, `${b.id} is not a boss of ${id} in the world: run the full import`);
    const { adds: _drop, ...rest } = old;
    return b.adds?.length ? { ...rest, adds: b.adds.map(mobOf) } : rest;
  });
  const packs: PackDef[] = built.packs.map((p) => ({ ...p, mobs: p.mobs.map(mobOf) }));
  const index = new Map(inst.bosses.map((b, i) => [i, bosses.findIndex((x) => x.id === b.id)] as const));
  for (const a of world.achievements) {
    for (const o of a.crit?.t === 'boss' ? (a.crit.of ?? []) : []) if (o.inst === id && o.boss >= 0) o.boss = index.get(o.boss) ?? o.boss;
  }
  inst.layout = built.layout;
  inst.bosses = bosses;
  inst.packs = packs;
}

export interface SaveResult {
  entry: RouteEntry | null;
  /** Whether world.json was patched (else why not). */
  patched: boolean;
  reason?: string;
  /** How long the rebuild and the patch took (ms). */
  ms: number;
}

/** A save (an entry) or a reset (none: the automatic layout and packs): validates by building, writes routes.json, then patches the world. */
export function saveEntry(paths: RoutePaths, input: DungeonInput, id: string, entry: RouteEntry | null): SaveResult {
  const t0 = Date.now();
  const built = buildInstance(input, id, entry ?? undefined);
  const routes = readRoutes(paths.routes);
  if (entry) routes[id] = entry;
  else if (routes[id]) delete routes[id];
  else throw new RouteError(404, `${id}: no authored route to drop`);
  writeRoutes(paths.routes, routes);
  dropDraft(paths.drafts, id);
  try {
    const world = JSON.parse(readFileSync(paths.world, 'utf8')) as World;
    patchInstance(world, id, built.def, input.skinOf);
    writeFileSync(paths.world, JSON.stringify(world));
  } catch (e) {
    if (e instanceof RouteError && e.status === 409) return { entry, patched: false, reason: e.message, ms: Date.now() - t0 };
    throw e;
  }
  return { entry, patched: true, ms: Date.now() - t0 };
}

/**
 * A draft (an entry) or its removal (none): written as is, with no check and no world patch, so a route can be drawn over
 * several passes. Only its shape is asked for (a route of points), so the tab can open it again.
 */
export function saveDraft(file: string, id: string, entry: RouteEntry | null): RouteEntries {
  const drafts = readRoutes(file);
  if (entry) {
    const ok = Array.isArray(entry.route) && entry.route.every((p) => !!p && typeof p === 'object' && typeof p.k === 'string' && Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.f));
    if (!ok) throw new RouteError(400, 'a draft is { route: points, graveyard }');
    drafts[id] = entry;
  } else delete drafts[id];
  mkdirSync(dirname(file), { recursive: true });
  writeRoutes(file, drafts);
  return drafts;
}

/** Drops `id`'s draft if there is one (a checked save or a reset supersedes it). */
export function dropDraft(file: string | undefined, id: string): void {
  if (file && existsSync(file) && id in readRoutes(file)) saveDraft(file, id, null);
}

/** Which instances of the world are authored (an entry in routes.json) and which are still automatic. */
export function routeStatus(world: { dungeons: Array<{ id: string }>; raids: Array<{ id: string }> }, routes: RouteEntries): { authored: string[]; automatic: string[] } {
  const ids = [...world.dungeons, ...world.raids].map((d) => d.id);
  return { authored: ids.filter((i) => i in routes), automatic: ids.filter((i) => !(i in routes)) };
}
