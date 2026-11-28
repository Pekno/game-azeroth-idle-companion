import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';
import { cut, grid } from '../lib/atlas.ts';
import type { Rgba } from '../lib/pixelize.ts';
import { exportTexture, retailMaps, start, status, stop, wmoGroups, type RetailMaps } from '../bake-models/wowexport.ts';
import { FLOOR_FRAME, worldBox, type Floor, type FloorRow, type GroupBox, type JournalBoss, type InstanceMaps, type MapsFile, type Region } from './floors.ts';

/*
 * npm run dungeon-maps -- export [--retail] [--force] [--only 36,230]
 *   1. retail's UiMap rows for the configured instances, from Blizzard's CDN through wow.export's remote mode, into
 *      local/client/dungeon-maps/retail.json (read once; --retail reads them again: the instance is spent after it);
 *   2. from the Classic Era client: each floor's 12 tiles (named by retail's FileDataIDs through the Classic client's
 *      ManifestInterfaceData: a tile the Classic client lacks stops the export), stitched to floors/<uiMap>.png
 *      (1002×668), and the WMO groups of every instance with more than one floor;
 *   3. maps.json, which the importer reads (tools/import-cmangos).
 * npm run dungeon-maps -- webp [--only 279]
 *   The floors the world's routes use (src/content/world.json), as lossy WebP at source resolution into
 *   src/assets/dungeon-maps/<uiMap>.webp (the owner, 2026-11-22: « WebP, used floors »); a picture no route uses is deleted
 *   (not with --only, which writes those floors alone).
 * A floor whose client picture lacks a part takes the committed tools/dungeon-maps/overrides/<uiMap>.png instead, in the
 * same 1002×668 frame (the world's boxes place the spawns on it): both steps read it (the owner, 2026-11-23, Wailing Caverns'
 * 279, whose Classic picture has no Winding Chasm; Scholomance's 306 to 309, Wowpedia's Classic maps, the client's own being
 * another drawing of the school that retail's boxes don't place the spawns on).
 */

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const CLIENT = join(ROOT, 'local/client');
const OUT = join(CLIENT, 'dungeon-maps');
const ASSETS = join(ROOT, 'src/assets/dungeon-maps');
const WEBP_QUALITY = 0.86;
/** The committed floor pictures that replace the client's (a part missing from it). */
const OVERRIDES = join(ROOT, 'tools/dungeon-maps/overrides');
const override = (uiMap: number): string | undefined => {
  const f = join(OVERRIDES, `${uiMap}.png`);
  return existsSync(f) ? f : undefined;
};

const args = process.argv.slice(2);
const flag = (f: string) => args.includes(f);
const opt = (f: string) => {
  const i = args.indexOf(f);
  return i >= 0 ? args[i + 1] : undefined;
};

/** A `;` table of the client's export (no quoted fields in those read here). */
function table(name: string): Array<Record<string, string>> {
  const [head, ...lines] = readFileSync(join(CLIENT, name), 'utf8').split(/\r?\n/).filter(Boolean);
  const cols = head.split(';');
  return lines.map((l) => Object.fromEntries(l.split(';').map((v, i) => [cols[i], v])));
}

/** The configured instances' map ids (tools/import-cmangos/config.json), in its order. */
function instanceMaps(): number[] {
  const cfg = JSON.parse(readFileSync(join(ROOT, 'tools/import-cmangos/config.json'), 'utf8')) as { dungeons: Array<{ map: number }> };
  return [...new Set(cfg.dungeons.map((d) => d.map))];
}

const num = (v: unknown) => Number(v);

/** Quits wow.export and waits until it no longer answers: a start right after would otherwise reuse the instance quitting. */
async function stopped(): Promise<void> {
  await stop();
  const until = Date.now() + 60_000;
  while ((await status().catch(() => null)) && Date.now() < until) await new Promise((r) => setTimeout(r, 500));
}

/** Retail's rows turned into each instance's floors (pictures not yet checked against the Classic client). */
function floorsOf(r: RetailMaps, map: number, pathOf: Map<number, string>): Floor[] {
  const rows = r.UiMapAssignment.filter((a) => num(a.MapID) === map)
    // A row pinning the instance on its parent's map (UiMin/UiMax beyond the picture) is not one of its floors.
    .filter((a) => (a.UiMin as number[]).every((v) => v === 0) && (a.UiMax as number[]).every((v) => v === 1));
  const ids = [...new Set(rows.map((a) => num(a.UiMapID)))];
  const floors: Floor[] = [];
  for (const id of ids) {
    const mine = rows.filter((a) => num(a.UiMapID) === id).sort((a, b) => num(a.OrderIndex) - num(b.OrderIndex));
    const tile = firstTile(r, id, pathOf);
    if (!tile) throw new Error(`map ${map}: the floor UiMap ${id} has no tile the Classic Era client holds`);
    const n = /(\d+)_1\.blp$/i.exec(tile)?.[1];
    const ui = r.UiMap.find((u) => num(u.ID) === id);
    const member = r.UiMapGroupMember.find((g) => num(g.UiMapID) === id);
    const rowsOut: FloorRow[] = mine.map((a) => ({ group: num(a.WMOGroupID), region: (a.Region as number[]).map(Number) as Region }));
    floors.push({ uiMap: id, name: String(member?.Name_lang || ui?.Name_lang || id), n: n ? Number(n) : 0, region: plainRegion(rowsOut), rows: rowsOut });
  }
  return floors.sort((a, b) => a.n - b.n || a.uiMap - b.uiMap);
}

/** The picture's box: the rows' flat box (their heights differ: a floor over another starts at its height). */
function plainRegion(rows: readonly FloorRow[]): Region {
  const r = rows[0].region;
  for (const o of rows) if (o.region[0] !== r[0] || o.region[1] !== r[1] || o.region[3] !== r[3] || o.region[4] !== r[4]) throw new Error(`a floor's rows disagree on its box: ${JSON.stringify(r)} / ${JSON.stringify(o.region)}`);
  return [r[0], r[1], -1e6, r[3], r[4], 1e6];
}

/**
 * Instances whose floors retail saved again under new FileDataIDs, the Classic client holding the same pictures under
 * its own: the folder, its floor k (1-based, the floors in retail's UiMap order) being `<folder><k>_<tile>.blp`.
 * Scholomance: retail's « Legacy of Scholomance » 306-309 are Classic's Scholomance1-4 (The Reliquary first in both).
 */
const SAME_PICTURES: Record<number, string> = { 289: 'scholomance' };

/**
 * Instances whose WDT places a Classic-only build of their WMO, whose groups bear other ids than those retail's rows
 * name: the build retail places instead, read from the Classic client at the same spot. Gnomeregan places
 * kz_gnomeragon_instance_classic.wmo (none of the 73 groups retail names).
 */
const RETAIL_WMO: Record<number, string> = { 90: 'world/wmo/dungeon/kz_gnomeragon/kz_gnomeragon_instance.wmo' };

/**
 * Classic floors retail's tables no longer place, with the Classic client's pictures: added to the instance's floors,
 * after retail's and in this order, on the box of its floor `like`, no WMO rows. Its `uiMap` is a synthetic id no retail
 * UiMap id reaches (they stay under 1000 for these maps); its picture is `<folder><n>_<tile>.blp`, stitched like the rest.
 * The one marked `unplaced` takes the points in a WMO group no retail floor names (`assignFloors`); a wing's config can
 * also name these floors (`floor`, `floors` by height).
 * Blackrock Spire (229): Upper Blackrock Spire, retired from retail's tables when UBRS became map 1358 in WoD, all on the
 * lower floors' frame: the client's UpperBlackrockSpire1 (Dragonspire Hall, past the Seal of Ascension) and 2 (the Hall
 * of Binding and the Rookery; the owner, 2026-11-23: « Here is the missing level »), named by their pictures' first label,
 * then the Classic top level, BlackrockSpire7 (Blackrock Stadium, the Hall of Blackhand, The Furnace, the Spire Throne,
 * titled « Blackrock Spire » by its banner; UpperBlackrockSpire3 is that level with Warlords' Molten Span added).
 */
interface ClassicFloor {
  id: number;
  folder: string;
  n: number;
  name: string;
  like: number;
  unplaced?: boolean;
}
const CLASSIC_FLOORS: Record<number, ClassicFloor[]> = {
  229: [
    { id: 229101, folder: 'upperblackrockspire', n: 1, name: 'Dragonspire Hall', like: 250 },
    { id: 229102, folder: 'upperblackrockspire', n: 2, name: 'Hall of Binding', like: 250 },
    { id: 229007, folder: 'blackrockspire', n: 7, name: 'Blackrock Spire', like: 250, unplaced: true },
  ],
};
const classicTiles = (map: number, c: ClassicFloor, pathOf: Map<number, string>) => {
  const known = new Set(pathOf.values());
  const tiles = Array.from({ length: 12 }, (_, k) => ({ row: Math.floor(k / 4), col: k % 4, path: `interface/worldmap/${c.folder}/${c.folder}${c.n}_${k + 1}.blp` }));
  if (!tiles.every((t) => known.has(t.path))) throw new Error(`map ${map}: the Classic client lacks ${c.folder}${c.n}'s tiles`);
  return tiles;
};

/** A UiMap's art tiles, layer 0, by (row, column): the first of its arts the Classic client has every tile of. */
function tilesOf(r: RetailMaps, uiMap: number, pathOf: Map<number, string>): Array<{ row: number; col: number; path: string }> | null {
  const arts = r.UiMapXMapArt.filter((x) => num(x.UiMapID) === uiMap).map((x) => num(x.UiMapArtID)).sort((a, b) => a - b);
  for (const art of arts) {
    const tiles = r.UiMapArtTile.filter((t) => num(t.UiMapArtID) === art && num(t.LayerIndex) === 0);
    const named = tiles.map((t) => ({ row: num(t.RowIndex), col: num(t.ColIndex), path: pathOf.get(num(t.FileDataID)) ?? '' }));
    if (named.length && named.every((t) => t.path)) return named;
    const map = num(r.UiMapAssignment.find((a) => num(a.UiMapID) === uiMap)?.MapID);
    const folder = SAME_PICTURES[map];
    if (folder && named.length) {
      const ids = [...new Set(r.UiMapAssignment.filter((a) => num(a.MapID) === map).map((a) => num(a.UiMapID)))].sort((a, b) => a - b);
      const k = ids.indexOf(uiMap) + 1;
      const known = new Set(pathOf.values());
      const same = named.map((t) => ({ ...t, path: `interface/worldmap/${folder}/${folder}${k}_${t.row * 4 + t.col + 1}.blp` }));
      if (same.every((t) => known.has(t.path))) return same;
    }
  }
  return null;
}
const firstTile = (r: RetailMaps, uiMap: number, pathOf: Map<number, string>) => tilesOf(r, uiMap, pathOf)?.find((t) => t.row === 0 && t.col === 0)?.path;

/** The Encounter Journal's bosses of the instance that the client's map prints on one of its floors. */
function journalOf(r: RetailMaps, map: number, floors: readonly Floor[]): JournalBoss[] {
  const ji = new Set((r.JournalInstance ?? []).filter((j) => num(j.MapID) === map).map((j) => num(j.ID)));
  const ids = new Set(floors.map((f) => f.uiMap));
  return (r.JournalEncounter ?? [])
    .filter((e) => ji.has(num(e.JournalInstanceID)) && ids.has(num(e.UiMapID)) && Array.isArray(e.Map))
    .map((e) => ({ name: String(e.Name_lang), uiMap: num(e.UiMapID), u: Math.round(num((e.Map as number[])[0]) * 1e4) / 1e4, v: Math.round(num((e.Map as number[])[1]) * 1e4) / 1e4 }));
}

/** The floor's tiles stitched and cut to the frame. */
function stitch(files: Array<{ row: number; col: number; png: string }>): Rgba {
  const rows = Math.max(...files.map((f) => f.row)) + 1;
  const cols = Math.max(...files.map((f) => f.col)) + 1;
  const tiles: Rgba[] = [];
  for (let row = 0; row < rows; row++)
    for (let col = 0; col < cols; col++) {
      const f = files.find((t) => t.row === row && t.col === col);
      if (!f) throw new Error(`no tile at row ${row}, column ${col}`);
      tiles.push(PNG.sync.read(readFileSync(f.png)));
    }
  return cut(grid(tiles, cols, rows, 256), [0, 0, FLOOR_FRAME[0], FLOOR_FRAME[1]]);
}

async function exportAll(): Promise<void> {
  const only = opt('--only')?.split(',').map(Number);
  const maps = instanceMaps().filter((m) => !only || only.includes(m));
  mkdirSync(OUT, { recursive: true });
  const retailFile = join(OUT, 'retail.json');
  if (flag('--retail') || !existsSync(retailFile)) {
    console.log('retail: reading the UiMap tables from the CDN…');
    await start();
    const r = await retailMaps(instanceMaps());
    await stopped();
    writeFileSync(retailFile, JSON.stringify(r));
    console.log(`retail: build ${r.build}, ${r.UiMapAssignment.length} placement rows`);
  }
  const retail = JSON.parse(readFileSync(retailFile, 'utf8')) as RetailMaps;
  const pathOf = new Map(table('ManifestInterfaceData.csv').map((m) => [Number(m.ID), `${m.FilePath}${m.FileName}`.replaceAll('\\', '/').toLowerCase()]));
  const dirOf = new Map(table('Map.csv').map((m) => [Number(m.ID), m.Directory]));
  const mapsFile = join(OUT, 'maps.json');
  const out: MapsFile = existsSync(mapsFile) && only ? JSON.parse(readFileSync(mapsFile, 'utf8')) : { build: retail.build, maps: {} };
  out.build = retail.build;
  await start();
  for (const map of maps) {
    const floors = floorsOf(retail, map, pathOf);
    if (!floors.length) throw new Error(`map ${map}: retail places no floor`);
    const extra = CLASSIC_FLOORS[map] ?? [];
    for (const c of extra) {
      const like = floors.find((f) => f.uiMap === c.like);
      if (!like) throw new Error(`map ${map}: no floor ${c.like} to take the box of`);
      floors.push({ uiMap: c.id, name: c.name, n: c.n, region: like.region, rows: [], ...(c.unplaced ? { unplaced: true } : {}) });
    }
    for (const f of floors) {
      const c = extra.find((x) => x.id === f.uiMap);
      const tiles = (c ? classicTiles(map, c, pathOf) : tilesOf(retail, f.uiMap, pathOf))!;
      const dir = join(OUT, 'tiles', String(f.uiMap));
      const files = [];
      for (const t of tiles) {
        const png = join(dir, t.path.split('/').pop()!.replace(/\.blp$/i, '.png'));
        if (flag('--force') || !existsSync(png)) await exportTexture(t.path, dir, true);
        files.push({ row: t.row, col: t.col, png });
      }
      mkdirSync(join(OUT, 'floors'), { recursive: true });
      const over = override(f.uiMap);
      if (over) writeFileSync(join(OUT, 'floors', `${f.uiMap}.png`), readFileSync(over));
      else writeFileSync(join(OUT, 'floors', `${f.uiMap}.png`), PNG.sync.write(Object.assign(new PNG({ width: FLOOR_FRAME[0], height: FLOOR_FRAME[1] }), { data: Buffer.from(stitch(files).data) })));
    }
    let groups: GroupBox[] = [];
    if (floors.length > 1) {
      const dir = dirOf.get(map);
      if (!dir) throw new Error(`map ${map} is not in Map.csv`);
      const placed = await wmoGroups(dir, RETAIL_WMO[map]);
      groups = placed.wmos.flatMap((w) => (w.groups ?? []).flatMap((g) => (g.min && g.max && g.id !== undefined ? [{ id: g.id, box: worldBox(w.position, w.rotation[1], g.min, g.max, w.global) }] : [])));
      // The floors are told apart by the groups retail names: most of them must be the WMO's, or every spawn falls back.
      const named = [...new Set(floors.flatMap((f) => f.rows.map((r) => r.group)).filter(Boolean))];
      const found = named.filter((id) => groups.some((g) => g.id === id)).length;
      if (found < named.length * 0.9) throw new Error(`map ${map}: ${found} of the ${named.length} WMO groups retail names are in its WMO (${placed.wmos.find((w) => w.global)?.file ?? 'its ADTs'}): name retail's build of it in RETAIL_WMO`);
    }
    const inst: InstanceMaps = { floors, groups, encounters: journalOf(retail, map, floors) };
    out.maps[map] = inst;
    console.log(`map ${map}: ${floors.map((f) => `${f.uiMap} « ${f.name} »`).join(', ')}${groups.length ? `; ${groups.length} WMO groups` : ''}`);
  }
  await stopped();
  writeFileSync(mapsFile, JSON.stringify(out, null, 1));
  console.log(`wrote ${mapsFile}`);
}

/** The floors the world's dungeons and raids draw (their layouts' `floors`). */
function usedFloors(): number[] {
  const world = JSON.parse(readFileSync(join(ROOT, 'src/content/world.json'), 'utf8')) as { dungeons?: unknown[]; raids?: unknown[] };
  const ids = new Set<number>();
  for (const d of [...(world.dungeons ?? []), ...(world.raids ?? [])] as Array<{ layout?: { floors?: Array<{ map: number }> } }>)
    for (const f of d.layout?.floors ?? []) ids.add(f.map);
  return [...ids].sort((a, b) => a - b);
}

async function webp(): Promise<void> {
  const { chromium } = await import('playwright');
  const used = usedFloors();
  if (!used.length) throw new Error('the world uses no floor: import it first (npm run import:cmangos -- build)');
  const only = opt('--only')?.split(',').map(Number);
  const todo = only ? used.filter((id) => only.includes(id)) : used;
  if (only && todo.length !== only.length) throw new Error(`--only ${only.join(',')}: no route uses ${only.filter((id) => !used.includes(id)).join(', ')}`);
  mkdirSync(ASSETS, { recursive: true });
  const browser = await chromium.launch();
  const page = await browser.newPage();
  let bytes = 0;
  for (const id of todo) {
    const src = override(id) ?? join(OUT, 'floors', `${id}.png`);
    if (!existsSync(src)) throw new Error(`${src} is missing: npm run dungeon-maps -- export`);
    const b64 = readFileSync(src).toString('base64');
    const url = await page.evaluate(async ([data, q]) => {
      const img = new Image();
      img.src = `data:image/png;base64,${data}`;
      await img.decode();
      const c = document.createElement('canvas');
      c.width = img.width;
      c.height = img.height;
      c.getContext('2d')!.drawImage(img, 0, 0);
      return c.toDataURL('image/webp', q);
    }, [b64, WEBP_QUALITY] as const);
    const buf = Buffer.from(url.slice(url.indexOf(',') + 1), 'base64');
    writeFileSync(join(ASSETS, `${id}.webp`), buf);
    bytes += buf.length;
  }
  await browser.close();
  if (!only) for (const f of readdirSync(ASSETS)) if (!used.includes(Number(f.replace(/\.webp$/, '')))) rmSync(join(ASSETS, f));
  console.log(`${todo.length} floors, ${(bytes / 1e6).toFixed(1)} MB in ${ASSETS}`);
}

const cmd = args[0];
if (cmd === 'export') await exportAll();
else if (cmd === 'webp') await webp();
else {
  console.error('usage: npm run dungeon-maps -- export [--retail] [--force] [--only 36,230] | webp [--only 279]');
  process.exit(1);
}
