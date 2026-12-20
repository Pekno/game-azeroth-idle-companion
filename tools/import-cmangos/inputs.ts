import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { MapsFile } from '../dungeon-maps/floors.ts';
import type { RouteEntries } from '../../src/content/route-steps.ts';
import { readTable } from '../lib/item-icons.ts';
import { stitchWorld } from '../lib/world-art.ts';
import type { BuildOptions, ImportClient } from './build.ts';
import { TABLES } from './build.ts';
import { loadConfig, type ImportConfig } from './config.ts';
import type { Rgba } from '../lib/pixelize.ts';
import { readDump, type Table } from './sql.ts';
import type { HandTable } from './talents.ts';

/*
 * What `buildWorld` is given, read from the dump (--dir), the config and the committed inputs: shared by the import's own
 * run (index.ts) and the workshop's dungeon-packs preview (tools/dungeon-routes/packs.ts), which builds one dungeon of it.
 */

export interface ImportPaths {
  dir: string;
  config?: string;
  bosses: string;
  routes: string;
  talents: string;
  lenientBosses?: boolean;
  /** `--write-pending`'s hear: the hand-table entries the unclassified talents need. */
  onUnclassified?: BuildOptions['onUnclassified'];
}

export interface ImportInputs {
  config: ImportConfig;
  from: string;
  tables: Map<string, Table>;
  art: Rgba | null;
  /** The world map picture's message when there is none (the import prints it). */
  artNote?: string;
  client: ImportClient;
  options: BuildOptions;
}

/** The dump's SQL files, the table structure first so its INSERTs know their columns. */
export function dumpFiles(dir: string): string[] {
  const sql = existsSync(dir) ? readdirSync(dir).filter((f) => /\.sql(\.gz)?$/i.test(f)).sort() : [];
  const schema = sql.filter((f) => /^mangos\.sql$/i.test(f));
  return [...schema, ...sql.filter((f) => !schema.includes(f))].map((f) => join(dir, f));
}

/** Reads everything `buildWorld` takes; throws with the reason when the config, the dump or a client table is missing. */
export async function prepareImport(o: ImportPaths, onRead?: (seconds: number) => void): Promise<ImportInputs> {
  const t0 = Date.now();
  let loaded: ReturnType<typeof loadConfig>;
  try {
    loaded = loadConfig(o.config);
  } catch (e) {
    throw new Error(`The config doesn’t load: ${(e as Error).message}`);
  }
  const { config, from } = loaded;
  const dump = await readDump(dumpFiles(o.dir), new Set(TABLES));
  if (dump.problems.length) throw new Error(['Problems reading the dump:', ...dump.problems.map((p) => `  ${p}`)].join('\n'));
  onRead?.((Date.now() - t0) / 1000);
  // The world map picture exported from the client, to lay the zones out on it.
  const picture = config.worldMapArt ? stitchWorld(config.worldMapArt.root) : null;
  const art = typeof picture === 'string' ? null : picture;
  // The random suffixes' and the flight nodes' client tables (wow.export CSVs in the client root): a missing one is an error.
  const root = config.worldMapArt?.root ?? 'local/client';
  const csv = (name: string) => {
    const path = join(root, name);
    if (!existsSync(path)) throw new Error(`${path} is missing: export the client's ${name.replace(/\.csv$/, '')} table with wow.export.`);
    return readTable(readFileSync(path, 'utf8').replace(/^﻿/, ''));
  };
  // The client's terrain tiles (`npm run walk-grids -- export`): the area a spawn point stands in, to check the `positions.strays` entries (places.ts).
  const terrainRoot = join(root, 'terrain');
  if (!existsSync(join(terrainRoot, 'kalimdor')) || !existsSync(join(terrainRoot, 'azeroth'))) throw new Error(`${terrainRoot} has no azeroth and kalimdor tiles: npm run walk-grids -- export`);
  // The instances' real floors: what `npm run dungeon-maps -- export` wrote (a missing file stops the import).
  const mapsPath = join(root, 'dungeon-maps', 'maps.json');
  if (!existsSync(mapsPath)) throw new Error(`${mapsPath} is missing: npm run dungeon-maps -- export`);
  const dungeonMaps = JSON.parse(readFileSync(mapsPath, 'utf8')) as MapsFile;
  const enchantments = csv('SpellItemEnchantment.csv');
  // The spells' tables: the indexes of spell_template (cast time, duration, range, radius), the icons (SpellMisc → ManifestInterfaceData → <root>/icons), the coefficients.
  const spells = {
    castTimes: csv('SpellCastTimes.csv'),
    durations: csv('SpellDuration.csv'),
    ranges: csv('SpellRange.csv'),
    radii: csv('SpellRadius.csv'),
    misc: csv('SpellMisc.csv'),
    manifest: csv('ManifestInterfaceData.csv'),
    enchantments,
    effects: csv('SpellEffect.csv'),
    hasIcon: (name: string) => existsSync(join(root, 'icons', `${name}.png`)),
  };
  const json = (folder: string) => (existsSync(folder) ? readdirSync(folder).filter((f) => f.endsWith('.json')).sort().map((f) => ({ file: f, data: JSON.parse(readFileSync(join(folder, f), 'utf8')) as unknown })) : []);
  const client: ImportClient = {
    properties: csv('ItemRandomProperties.csv'),
    enchantments,
    taxi: csv('TaxiNodes.csv'),
    factions: csv('FactionTemplate.csv'),
    reputations: csv('Faction.csv'),
    displays: csv('CreatureDisplayInfo.csv'),
    displayExtras: csv('CreatureDisplayInfoExtra.csv'),
    locks: csv('Lock.csv'),
    encounters: csv('DungeonEncounter.csv'),
    dungeonMaps,
    durabilityCosts: csv('DurabilityCosts.csv'),
    durabilityQuality: csv('DurabilityQuality.csv'),
    startOutfit: csv('CharStartOutfit.csv'),
    skillAbilities: csv('SkillLineAbility.csv'),
    creatureFamilies: csv('CreatureFamily.csv'),
    creatureSpellData: csv('CreatureSpellData.csv'),
    spellFocus: csv('SpellFocusObject.csv'),
    spellMisc: spells.misc,
    castTimes: spells.castTimes,
    manifest: spells.manifest,
    hasIcon: spells.hasIcon,
    spells,
    // The talent trees: the client's three tables.
    talentTables: { talents: csv('Talent.csv'), tabs: csv('TalentTab.csv'), numTalents: csv('NumTalentsAtLevel.csv') },
    // The battlegrounds' names, maps and picture boxes (pvp.ts).
    pvp: { factions: csv('FactionTemplate.csv'), battlemasters: csv('BattlemasterList.csv'), battlemasterMaps: csv('BattlemasterListXMap.csv'), uiMapAssignments: csv('UiMapAssignment.csv') },
    // Where things are (places.ts): the zones' picture boxes and the area triggers' positions.
    places: { uiMapAssignments: csv('UiMapAssignment.csv'), areaTriggers: csv('AreaTrigger.csv'), areas: csv('AreaTable.csv'), terrain: terrainRoot },
    // The transports' paths (transports.ts).
    transportPaths: csv('TaxiPathNode.csv'),
    // The flight lines (flights.ts).
    taxiPaths: csv('TaxiPath.csv'),
  };
  const options: BuildOptions = {
    // The written boss lists, one JSON file per instance; --lenient-bosses reports what fails instead of stopping.
    bossFiles: json(o.bosses),
    // The routes edited by hand in the workshop's Dungeons tab (a missing file: none).
    routes: existsSync(o.routes) ? (JSON.parse(readFileSync(o.routes, 'utf8')) as RouteEntries) : undefined,
    lenientBosses: o.lenientBosses,
    // The classes' hand tables for the talents the gate cannot classify; --write-pending adds a `pending` entry for each one it cannot place.
    talentFiles: json(o.talents),
    // The racials' hand table (next to the talents' folder; a missing file: none).
    racialHand: existsSync(join(dirname(o.talents), 'racials.json')) ? (JSON.parse(readFileSync(join(dirname(o.talents), 'racials.json'), 'utf8')) as BuildOptions['racialHand']) : undefined,
    onUnclassified: o.onUnclassified,
  };
  return { config, from, tables: dump.tables, art, ...(typeof picture === 'string' ? { artNote: picture } : {}), client, options };
}

export type { HandTable };
