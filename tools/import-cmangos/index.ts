/*
 * CMaNGOS classic-db → the world the game plays (src/content/world.json: the real zones, spawns, loot tables, dungeons
 * and raids). Reads the dump directly, no database needed. The dump and the client's exports stay in local/ (gitignored);
 * the world is committed, its diagnostics (the report, the check pictures) go to local/import.
 *
 *   npm run import:cmangos -- inspect
 *   npm run import:cmangos -- build
 *   npm run import:cmangos -- build --dir D:/cmangos --config my-config.json --out my-world.json --report my-report
 *
 * Inputs, in --dir (default local/cmangos): the classic-db dump (Full_DB/ClassicDB_*.sql.gz, which carries its own
 * CREATE TABLE statements), plus any locales SQL. A mangos.sql (table structure, mangos-classic sql/base/mangos.sql) is only
 * needed for a dump without CREATE TABLE statements. The data is GPL v3. The config is tools/import-cmangos/config.json
 * (--config <file> lays a file's keys over it); the bosses' written cast lists are tools/import-cmangos/bosses/*.json (--bosses <folder>; the routes edited by hand in the workshop's Dungeons tab are tools/import-cmangos/routes.json, --routes <file>;
 * --lenient-bosses reports the bosses with no list and the lists' failures instead of failing, for a scratch build); its worldMapArt.root (local/client) holds the client's world map tiles and the CSV tables
 * of the zones' map areas and the achievements (achievements.ts).
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, posix } from 'node:path';
import { parseArgs } from 'node:util';
import { PNG } from 'pngjs';
import { BASE, buildContent, validateContent } from '../../src/content/index.ts';
import { addClientData } from './achievements.ts';
import { buildWorld, TABLES } from './build.ts';
import { checkDungeon } from './dungeons.ts';
import type { Rgba } from '../lib/pixelize.ts';
import type { ImportConfig } from './config.ts';
import { prepareImport } from './inputs.ts';
import { checkImage } from './map-art.ts';
import { formatChests, formatQuartermasters } from './places.ts';
import { formatReport } from './report.ts';
import { formatTalentReport, type HandTable } from './talents.ts';
import { readDump } from './sql.ts';

/** Adds the entries to the classes' hand tables (never replacing a key already there), one entry a line, ids in order. */
function writePending(folder: string, entries: Record<string, HandTable>, diag: string, text: string): void {
  mkdirSync(folder, { recursive: true });
  let n = 0;
  for (const [cls, add] of Object.entries(entries)) {
    const file = join(folder, `${cls}.json`);
    const table: HandTable = existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as HandTable) : {};
    for (const [k, v] of Object.entries(add)) {
      if (!(k in table)) {
        table[k] = v;
        n++;
      }
    }
    const keys = Object.keys(table).sort((a, b) => (a.startsWith('//') ? -1 : b.startsWith('//') ? 1 : parseFloat(a.replace(':', '.')) - parseFloat(b.replace(':', '.'))));
    const body = keys.map((k) => `  ${JSON.stringify(k)}: ${JSON.stringify(table[k])}`).join(',\n');
    writeFileSync(file, `{\n${body}\n}\n`);
  }
  mkdirSync(diag, { recursive: true });
  writeFileSync(posix.join(diag, 'talents-report.txt'), `${text}\n`);
  console.log(`--write-pending: ${n} pending entries added to ${folder}.`);
}

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    dir: { type: 'string', default: 'local/cmangos' },
    config: { type: 'string' },
    out: { type: 'string', default: 'src/content/world.json' },
    report: { type: 'string', default: 'local/import' },
    bosses: { type: 'string', default: 'tools/import-cmangos/bosses' },
    routes: { type: 'string', default: 'tools/import-cmangos/routes.json' },
    'lenient-bosses': { type: 'boolean', default: false },
    talents: { type: 'string', default: 'tools/import-cmangos/talents' },
    'write-pending': { type: 'boolean', default: false },
  },
});

function fail(lines: string[]): never {
  console.error(lines.join('\n'));
  process.exit(1);
}

const cmd = positionals[0];
if (cmd !== 'inspect' && cmd !== 'build') fail(['Usage: npm run import:cmangos -- inspect|build [--dir <folder>] [--config <file>] [--out <world.json>] [--report <folder>] [--bosses <folder>] [--routes <file>] [--lenient-bosses] [--talents <folder>] [--write-pending]']);

const dir = values.dir;
if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
const sql = readdirSync(dir).filter((f) => /\.sql(\.gz)?$/i.test(f)).sort();
// The table structure first, so the dump's INSERTs know their columns; then the dumps.
const schema = sql.filter((f) => /^mangos\.sql$/i.test(f));
const files = [...schema, ...sql.filter((f) => !schema.includes(f))].map((f) => join(dir, f));
if (!files.length) {
  fail([
    `No SQL file in ${dir}. Download, outside of this repository's history:`,
    '  - https://github.com/cmangos/classic-db : Full_DB/ClassicDB_*.sql.gz (the data, GPL v3, with its own table structure);',
    '  - optionally https://github.com/cmangos/mangos-classic : sql/base/mangos.sql, for a dump without CREATE TABLE statements.',
    `Put them in ${dir} (or pass --dir <folder>), then run this again.`,
  ]);
}
if (!schema.length) console.log(`No mangos.sql in ${dir}: the dump's own CREATE TABLE statements give the columns (the classic-db Full_DB has them).`);

const t0 = Date.now();
console.log(`Reading ${files.map((f) => basename(f)).join(', ')}…`);

if (cmd === 'inspect') {
  const dump = await readDump(files, new Set(), true);
  const rows = [...dump.counts].sort((a, b) => (a[0] < b[0] ? -1 : 1));
  console.log(`\n${rows.length} tables with data (${((Date.now() - t0) / 1000).toFixed(1)} s):`);
  for (const [t, n] of rows) console.log(`  ${t.padEnd(40)} ${String(n).padStart(9)}${(TABLES as readonly string[]).includes(t) ? '  ← used' : ''}`);
  const missing = TABLES.filter((t) => !dump.counts.get(t));
  console.log(`\nUsed tables with no data: ${missing.join(', ') || 'none'}.`);
  console.log(dump.counts.get('creature_zone') ? 'creature_zone has data: zones come straight from it.' : 'creature_zone is empty: zones come from quest anchors and neighbouring spawns.');
  if (dump.problems.length) fail(['', 'Problems:', ...dump.problems.map((p) => `  ${p}`)]);
} else {
  let built: ReturnType<typeof buildWorld>;
  let config: ImportConfig;
  let art: Rgba | null = null;
  let routes: Record<string, unknown> = {};
  try {
    const inp = await prepareImport({ dir, config: values.config, bosses: values.bosses, routes: values.routes, talents: values.talents, lenientBosses: values['lenient-bosses'], onUnclassified: values['write-pending'] ? (entries, text) => writePending(values.talents, entries, values.report, text) : undefined }, (sec) => console.log(`Read in ${sec.toFixed(1)} s. Building the world…`));
    config = inp.config;
    art = inp.art;
    routes = inp.options.routes ?? {};
    if (inp.artNote) console.log(`World map picture: ${inp.artNote}. Without it (or pinned bounds), the world map is drawn side by side.`);
    built = buildWorld(inp.tables, inp.config, inp.from, inp.art, inp.client, inp.options);
  } catch (e) {
    fail(['The dump and the config don’t make a world:', ...(e as Error).message.split(/\r?\n/).map((l) => `  ${l}`)]);
  }
  const { world, report } = built;
  // Every dungeon and raid plays a route drawn by hand (issue #231): the automatic layout and packs are only the editor's starting point.
  const unrouted = [...world.dungeons, ...world.raids].map((d) => d.id).filter((id) => !(id in routes));
  if (unrouted.length) fail([`No route in ${values.routes} for ${unrouted.join(', ')}: draw it in the workshop's Dungeons tab (npm run dungeon-routes lists them).`]);
  if (report.items.procMissing.length) fail(['The world has no item of these kinds to give the procedural items a durability:', ...report.items.procMissing.map((k) => `  ${k}`)]);
  // The client's side: each zone's map areas and the achievements (its retail tables and icons, local/client).
  let clientLines: string[];
  try {
    clientLines = addClientData(world, config);
  } catch (e) {
    fail(['The client’s tables and the config don’t make the areas and achievements:', ...(e as Error).message.split('\n').map((l) => `  ${l}`)]);
  }
  const errors = validateContent(buildContent(BASE, world));
  if (errors.length) fail(['The world doesn’t validate:', ...errors.slice(0, 30).map((e) => `  ${e}`), ...(errors.length > 30 ? [`  … and ${errors.length - 30} more`] : [])]);
  const out = values.out;
  mkdirSync(dirname(out), { recursive: true });
  // Minified: 9 MB as it is.
  writeFileSync(out, JSON.stringify(world));
  const diag = values.report;
  mkdirSync(diag, { recursive: true });
  const text = `${formatReport(report, world)}\n${clientLines.join('\n')}\n`;
  writeFileSync(posix.join(diag, 'data-report.txt'), text);
  console.log(text.split('\n').slice(0, 12).join('\n'));
  const written = [out, posix.join(diag, 'data-report.txt')];
  if (report.combat?.talents) {
    writeFileSync(posix.join(diag, 'talents-report.txt'), `${formatTalentReport(report.combat.talents, world.talentTabs)}\n`);
    written.push(posix.join(diag, 'talents-report.txt'));
  }
  // The recipes the reachability closure left out, one per line with the reason.
  if (report.crafting) {
    writeFileSync(posix.join(diag, 'crafting-excluded.txt'), `${report.crafting.excluded.join('\n')}\n`);
    written.push(posix.join(diag, 'crafting-excluded.txt'));
  }
  // The quests the game cannot play, one per line with the zone, the entry and the reason.
  if (report.quests) {
    const zoneName = (id: number) => config.zones.find((z) => z.id === id)?.name ?? String(id);
    const lines = report.quests.leftOut.map((q) => `${zoneName(q.zone)} | ${q.entry} | L${q.level} ${q.name}: ${q.reason}`);
    writeFileSync(posix.join(diag, 'quests-excluded.txt'), `${lines.join('\n')}\n`);
    written.push(posix.join(diag, 'quests-excluded.txt'));
  }
  // Where the quests happen: the counts, and every quest or objective with no position, with the reason.
  if (report.places) {
    writeFileSync(posix.join(diag, 'quest-places.txt'), `${report.places.summary.join('\n')}\n`);
    writeFileSync(posix.join(diag, 'quest-places-missing.txt'), `${report.places.missing.join('\n')}\n`);
    writeFileSync(posix.join(diag, 'chests.txt'), `${formatChests(report.places).join('\n')}\n`);
    writeFileSync(posix.join(diag, 'quartermasters.txt'), `${formatQuartermasters(report.places).join('\n')}\n`);
    written.push(posix.join(diag, 'quest-places.txt'), posix.join(diag, 'quest-places-missing.txt'), posix.join(diag, 'chests.txt'), posix.join(diag, 'quartermasters.txt'));
    console.log(report.places.summary.join('\n'));
  }
  // The flight network: the nodes and lines kept, what was left out, the components of each side.
  if (report.flights) {
    writeFileSync(posix.join(diag, 'flights.txt'), `${report.flights.join('\n')}\n`);
    written.push(posix.join(diag, 'flights.txt'));
    console.log(report.flights.join('\n'));
  }
  // The boats and zeppelins: what was kept, the docks, the times and what was left out.
  if (report.transports) {
    writeFileSync(posix.join(diag, 'transports.txt'), `${report.transports.join('\n')}\n`);
    written.push(posix.join(diag, 'transports.txt'));
    console.log(report.transports.join('\n'));
  }
  if (art && report.worldMap?.mode === 'art') {
    // The fit, to check by eye: zone borders and spawn points over the picture.
    const img = checkImage(art, world.worldMap.rows, report.worldMap.dots);
    const png = new PNG({ width: img.width, height: img.height });
    png.data = Buffer.from(img.data);
    writeFileSync(posix.join(diag, 'worldmap-check.png'), PNG.sync.write(png));
    written.push(posix.join(diag, 'worldmap-check.png'));
  }
  // Each dungeon's and raid's map over its projected spawns, to check by eye.
  if (report.dungeons.wings.length) {
    const pics = posix.join(diag, 'dungeons');
    mkdirSync(pics, { recursive: true });
    // The floors' pictures (npm run dungeon-maps -- export), read once each.
    const cache = new Map<number, { width: number; height: number; data: Uint8Array }>();
    const floorPictures = (maps: number[]) => {
      for (const m of maps) {
        if (cache.has(m)) continue;
        const file = join(config.worldMapArt?.root ?? 'local/client', 'dungeon-maps', 'floors', `${m}.png`);
        if (!existsSync(file)) throw new Error(`${file} is missing: npm run dungeon-maps -- export`);
        const png = PNG.sync.read(readFileSync(file));
        cache.set(m, { width: png.width, height: png.height, data: png.data });
      }
      return cache;
    };
    for (const w of report.dungeons.wings) {
      const img = checkDungeon(w.layout, w.dots, floorPictures(w.layout.floors.map((f) => f.map)));
      const png = new PNG({ width: img.width, height: img.height });
      png.data = Buffer.from(img.data);
      writeFileSync(posix.join(pics, `${w.id.replace(/:/g, '-')}-check.png`), PNG.sync.write(png));
    }
    written.push(`${report.dungeons.wings.length} pictures in ${pics}`);
  }
  console.log(`\nWrote ${written.join(', ')} (${((Date.now() - t0) / 1000).toFixed(1)} s).`);
  console.log('The game plays it: npm run dev.');
}
