import { execFileSync, spawn } from 'node:child_process';
import { cpSync, createWriteStream, existsSync, mkdirSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';

/*
 * wow.export, run from its own source and driven by the bake tools. The repo is cloned at the tag the control script
 * was written against (its globals, its character tab's methods), on the NW.js SDK its build.json names: wow.export's
 * runtime is the only one with Node and WebGL in one context, which the character's skin and clothes need. The native
 * mmap.node (built with node-gyp and MSVC in wow.export's own build) is taken from the installed wow.export, which
 * runs the same NW.js. Everything lives in the gitignored local/wow.export/:
 *
 *   repo/        the clone (git, npm install)
 *   nw/          the NW.js SDK, mmap.node, and the app as wow.export's debug build lays it out: the manifest, src and
 *                node_modules linked to the clone's, the control stub (wow.export reads src/ beside its executable)
 *   profile/     its own --user-data-dir (config seeded from the owner's)
 *   characters/  the saved characters it loads
 *
 * Inside, wowexport/control.cjs serves 127.0.0.1:PORT: /status, /character, /creature, /quit.
 */

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
export const WX = join(ROOT, 'local/wow.export');
const REPO = join(WX, 'repo');
const NW = join(WX, 'nw');
const PROFILE = join(WX, 'profile');
export const CHARACTERS = join(WX, 'characters');
const CONTROL = join(dirname(fileURLToPath(import.meta.url)), 'wowexport/control.cjs');

/** The wow.export release control.cjs was written against: bumping it means checking the internals it uses. */
const TAG = '0.2.19';
const GIT = 'https://github.com/Kruithne/wow.export';
/** The installed wow.export (its mmap.node, its config and CASC cache to seed the profile). */
const INSTALLED = join(process.env.LOCALAPPDATA ?? join(homedir(), 'AppData/Local'), 'wow.export');
export const PORT = 17760;
const DEBUG_PORT = 9229;

const run = (cmd: string, args: string[], cwd?: string) => execFileSync(cmd, args, { cwd, stdio: 'inherit', shell: process.platform === 'win32' });

/** The NW.js version wow.export's build uses. */
const nwVersion = (): string => JSON.parse(readFileSync(join(REPO, 'build.json'), 'utf8')).webkitVersion;

/** The product version of a Windows DLL. */
const dllVersion = (path: string) =>
  execFileSync('powershell', ['-NoProfile', '-Command', `(Get-Item '${path}').VersionInfo.ProductVersion`], { encoding: 'utf8' }).trim();

/** Builds what is missing in local/wow.export/; a step already done is skipped. */
export async function setup(): Promise<void> {
  mkdirSync(WX, { recursive: true });

  if (!existsSync(join(REPO, 'package.json'))) {
    console.log(`wow.export: cloning ${GIT} at ${TAG}`);
    run('git', ['clone', '--depth', '1', '--branch', TAG, GIT, REPO]);
  }
  const tag = execFileSync('git', ['-C', REPO, 'describe', '--tags'], { encoding: 'utf8' }).trim();
  if (tag !== TAG) throw new Error(`local/wow.export/repo is at ${tag}, not ${TAG}: delete it to clone again`);
  if (!existsSync(join(REPO, 'node_modules/vue'))) {
    console.log('wow.export: npm install');
    run('npm', ['install', '--ignore-scripts', '--no-audit', '--no-fund'], REPO);
  }

  const version = nwVersion();
  if (!existsSync(join(NW, 'nw.exe'))) {
    const name = `nwjs-sdk-v${version}-win-x64`;
    const zip = join(WX, `${name}.zip`);
    if (!existsSync(zip)) {
      console.log(`wow.export: downloading the NW.js SDK ${version}`);
      const res = await fetch(`https://dl.nwjs.io/v${version}/${name}.zip`);
      if (!res.ok || !res.body) throw new Error(`NW.js SDK ${version}: HTTP ${res.status}`);
      await pipeline(Readable.fromWeb(res.body as import('node:stream/web').ReadableStream), createWriteStream(`${zip}.part`));
      renameSync(`${zip}.part`, zip);
    }
    // Windows' own tar (bsdtar) reads zips; a GNU tar first on the PATH (Git Bash's) takes `C:` for a remote host.
    // Straight into nw/: renaming the fresh folder fails while the antivirus scans it.
    mkdirSync(NW, { recursive: true });
    execFileSync(join(process.env.SystemRoot ?? 'C:\\Windows', 'System32/tar.exe'), ['-xf', zip, '-C', NW, '--strip-components', '1']);
    rmSync(zip);
  }
  if (!existsSync(join(NW, 'mmap.node'))) {
    if (!existsSync(join(INSTALLED, 'mmap.node'))) throw new Error(`no mmap.node in ${INSTALLED}: install wow.export ${TAG}`);
    const installed = dllVersion(join(INSTALLED, 'nw.dll'));
    if (installed !== version) throw new Error(`the installed wow.export runs NW.js ${installed}, the clone ${version}: its mmap.node won't load`);
    cpSync(join(INSTALLED, 'mmap.node'), join(NW, 'mmap.node'));
  }

  // The app beside nw.exe, as wow.export's debug build has it: its INSTALL_PATH (shaders, default config) is the
  // executable's folder, and NW.js resolves the page's requires from nw/src/, not through the junction.
  for (const dir of ['src', 'node_modules']) if (!existsSync(join(NW, dir))) symlinkSync(join(REPO, dir), join(NW, dir), 'junction');
  writeFileSync(join(NW, 'control.js'), `require(${JSON.stringify(CONTROL)});\n`);

  if (!existsSync(join(PROFILE, 'Default/config.json'))) {
    console.log('wow.export: seeding its profile from the installed one');
    const theirs = join(INSTALLED, 'User Data/Default');
    if (!existsSync(join(theirs, 'config.json'))) throw new Error(`no ${theirs}/config.json: open wow.export once on the Classic Era install`);
    const config = JSON.parse(readFileSync(join(theirs, 'config.json'), 'utf8'));
    if (!config.recentLocal?.length) throw new Error('the installed wow.export has no recent local install: open the Classic Era one once');
    mkdirSync(join(PROFILE, 'Default'), { recursive: true });
    if (existsSync(join(theirs, 'casc'))) cpSync(join(theirs, 'casc'), join(PROFILE, 'Default/casc'), { recursive: true });
    config.characterExportPath = CHARACTERS;
    writeFileSync(join(PROFILE, 'Default/config.json'), JSON.stringify(config, null, '\t'));
  }
  mkdirSync(CHARACTERS, { recursive: true });
}

/** wow.export's manifest (build.json's, with the repo's name and version), without --disable-devtools, the control injected. */
function writeManifest(show: boolean): void {
  const build = JSON.parse(readFileSync(join(REPO, 'build.json'), 'utf8'));
  const pkg = JSON.parse(readFileSync(join(REPO, 'package.json'), 'utf8'));
  const manifest = { ...build.manifest };
  for (const key of build.manifestInherit as string[]) manifest[key] = pkg[key];
  manifest['chromium-args'] = String(manifest['chromium-args']).replace('--disable-devtools', '').trim();
  manifest['single-instance'] = false;
  manifest.inject_js_end = 'control.js';
  manifest.window = { ...manifest.window, show };
  writeFileSync(join(NW, 'package.json'), JSON.stringify(manifest, null, '\t'));
}

/* ---------- the control server ---------- */

export interface Status {
  ready: boolean;
  busy: boolean;
  version: string;
  error: string | null;
}
/** What an export wrote: the files, relative to its folder. */
export interface Exported {
  files: string[];
}

async function call<T>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(`http://127.0.0.1:${PORT}${path}`, body === undefined ? undefined : { method: 'POST', body: JSON.stringify(body) });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
  return data as T;
}

export const status = () => call<Status>('/status');

/**
 * Starts wow.export (or reuses the one answering) and waits until its control server is ready: the Classic Era install
 * loaded and the character tab open. `show` makes its window visible, `debug` opens DevTools (BUILD_RELEASE unset).
 */
export async function start(o: { show?: boolean; debug?: boolean } = {}): Promise<void> {
  if (await status().catch(() => null)) return waitReady();
  await setup();
  writeManifest(!!o.show || !!o.debug);
  const env = { ...process.env, GA_CONTROL_PORT: String(PORT), BUILD_RELEASE: o.debug ? '' : 'true' };
  // In debug, the page is also open to CDP on DEBUG_PORT (Playwright's connectOverCDP, http://127.0.0.1:9229/json).
  const args = ['--disable-auto-update', `--user-data-dir=${PROFILE}`, ...(o.debug ? [`--remote-debugging-port=${DEBUG_PORT}`] : [])];
  const child = spawn(join(NW, 'nw.exe'), args, { env, stdio: 'ignore', detached: true });
  let exited: number | null = null;
  child.on('exit', (code) => (exited = code ?? -1));
  child.unref();
  await waitReady(() => (exited !== null ? `wow.export exited (${exited}) before it was ready` : null));
}

async function waitReady(failed: () => string | null = () => null): Promise<void> {
  const until = Date.now() + 5 * 60_000;
  for (;;) {
    const why = failed();
    if (why) throw new Error(why);
    const s = await status().catch(() => null);
    if (s?.error) throw new Error(`wow.export: ${s.error}`);
    if (s?.ready) return;
    if (Date.now() > until) throw new Error('wow.export was not ready after 5 minutes');
    await new Promise((r) => setTimeout(r, 500));
  }
}

/** A saved character, as wow.export reads it (its « My Characters » format, version 2). */
export interface CharacterData {
  version: 2;
  race_id: number;
  model_id: number;
  /** ChrCustomizationOption → ChrCustomizationChoice ids; none gives the model's defaults. */
  choices: Array<{ optionID: number; choiceID: number }>;
  equipment: Record<string, number>;
  guild_tabard: Record<string, number>;
}

/** Exports a character into `out` (its folder: character/…, item/…). */
export const exportCharacter = (name: string, data: CharacterData, out: string) => call<Exported>('/character', { name, data, out });

/** Exports a creature model with its skin (texture FileDataIDs) into `out`. */
export const exportCreature = (model: number, textures: number[], out: string) => call<Exported>('/creature', { model, textures, out });

/** Exports an item's model alone (a plain creature's weapon) into `out`, with its `item.json` ({ item, display, gltf }). */
export const exportItem = (item: number, out: string) => call<Exported>('/item', { item, out });

/** Exports an M2 prop by its client path (`world/generic/…/x.m2`) into `out`; `batches` also writes batches.json (how the client blends each submesh). */
export const exportM2 = (path: string, out: string, batches = false) => call<Exported>('/m2', { path, out, batches });

/** A client file's raw bytes by its path (an M2's camera table, which the glTF drops) into `out`. */
export const exportRaw = (path: string, out: string) => call<Exported>('/raw', { path, out });

/** A client texture by its path, as a PNG into `out`: without its alpha (a model's skin), or with it (`alpha`: a UI texture). */
export const exportTexture = (path: string, out: string, alpha = false) => call<Exported>('/texture', { path, out, alpha });

/** A name with how many times it is placed, or how many triangles draw with it. */
export interface Counted {
  name: string;
  count: number;
}
/** What an instance's map really places (control.cjs inspectInstance). */
export interface InstanceInspect {
  map: string;
  tiles: number;
  m2s: Counted[];
  wmos: Array<{ file: string; count: number; groups?: number; doodads?: Counted[]; textures?: Counted[]; error?: string }>;
}
/** A control call with no time limit: a raid's WMOs, or retail's tables from the CDN, take more than the 5 minutes `fetch` waits. */
const callLong = <T>(path: string, body: unknown): Promise<T> =>
  new Promise((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port: PORT, path, method: 'POST' }, (res) => {
      let text = '';
      res.setEncoding('utf8');
      res.on('data', (chunk: string) => (text += chunk));
      res.on('end', () => {
        const data = JSON.parse(text);
        if (res.statusCode === 200) resolve(data);
        else reject(new Error(data.error ?? `HTTP ${res.statusCode}`));
      });
    });
    req.on('error', reject);
    req.end(JSON.stringify(body));
  });

/** Reads what an instance's map places, by its Map.csv Directory. */
export const inspectInstance = (map: string): Promise<InstanceInspect> => callLong('/instance', { map });

/** A WMO group: its MOGP.groupID and bounding box in its WMO's own frame. */
export interface WmoGroup {
  index: number;
  id?: number;
  flags?: number;
  min?: [number, number, number];
  max?: [number, number, number];
  error?: string;
}
/** A WMO an instance places: the WDT's global one or an ADT's, its placement as stored (MODF), its groups. */
export interface PlacedWmo {
  file: string;
  global: boolean;
  uid?: number;
  position: [number, number, number];
  rotation: [number, number, number];
  scale: number;
  groups?: WmoGroup[];
  error?: string;
}
/** Every WMO an instance's map places, by its Map.csv Directory, with its groups (control.cjs wmoGroups); `global` stands for its WDT's WMO. */
export const wmoGroups = (map: string, global?: string): Promise<{ map: string; wmos: PlacedWmo[] }> => callLong('/wmo-groups', { map, global });

/** A WMO an open-world map's tile places, as its object file stores it (control.cjs mapWmos): position (ADT axes), rotation in degrees, scale / 1024. */
export interface MapWmo {
  file: string;
  uid: number;
  position: [number, number, number];
  rotation: [number, number, number];
  scale: number;
  flags: number;
  doodadSet: number;
  lower: [number, number, number];
  upper: [number, number, number];
}
/** The WMOs the tiles [X, Y] of an open-world map (Map.csv's Directory) place, each once. */
export const mapWmos = (map: string, tiles: Array<[number, number]>): Promise<{ map: string; wmos: MapWmo[] }> => callLong('/map-wmos', { map, tiles });
/** A WMO's triangles that could be stood on, by group: nine floats a triangle in the WMO's own frame (control.cjs wmoWalkable). */
export const wmoWalkable = (path: string, maxDeg = 75): Promise<{ file: string; groups: Array<{ index: number; id?: number; tris?: number[]; error?: string }> }> => callLong('/wmo-walkable', { path, maxDeg });

/** The floor-like triangles of a WMO that `wmoWalkable` leaves out, with each one's MOPY flags and material id (control.cjs wmoDropped): evidence for a gap in a deck. */
export const wmoDropped = (path: string, maxDeg = 75): Promise<{ file: string; groups: Array<{ index: number; id?: number; tris?: number[]; flags?: number[]; error?: string }> }> => callLong('/wmo-dropped', { path, maxDeg });

/** An M2 doodad an open-world map's tile places (control.cjs mapDoodads): position (ADT axes), rotation in degrees, scale / 1024. */
export interface MapDoodad {
  file: string;
  uid: number;
  position: [number, number, number];
  rotation: [number, number, number];
  scale: number;
  flags: number;
}
/** The M2s the tiles [X, Y] of an open-world map place, each once, those whose lower-cased path matches `pattern`; `counts` is every model's number of placements. */
export const mapDoodads = (map: string, tiles: Array<[number, number]>, pattern?: string): Promise<{ map: string; counts: Record<string, number>; doodads: MapDoodad[] }> => callLong('/map-doodads', { map, tiles, pattern });
/** An M2's collision triangles within `maxDeg` of the vertical, in its own frame (control.cjs m2Collision). */
export const m2Collision = (path: string, maxDeg = 75): Promise<{ file: string; all: number; box: unknown; tris: number[] }> => callLong('/m2-collision', { path, maxDeg });

/** Retail's rows placing instance maps, each table's columns as wow.export's DB2 reader names them. */
export interface RetailMaps {
  build: string | null;
  UiMapAssignment: Array<Record<string, unknown>>;
  UiMap: Array<Record<string, unknown>>;
  UiMapXMapArt: Array<Record<string, unknown>>;
  UiMapArtTile: Array<Record<string, unknown>>;
  UiMapGroupMember: Array<Record<string, unknown>>;
  /** The Encounter Journal's instances and bosses of those maps (JournalEncounter.Map: the boss's place, 0..1 on its UiMapID). */
  JournalInstance?: Array<Record<string, unknown>>;
  JournalEncounter?: Array<Record<string, unknown>>;
}
/** Retail's UiMap rows for these instance map ids, from Blizzard's CDN: the wow.export instance is spent after it (`stop()`). */
export const retailMaps = (maps: number[]): Promise<RetailMaps> => callLong('/retail-maps', { maps });

/** A product's tables in several languages: the build, then per locale and table each row's `_lang` columns. */
export interface LocaleTables {
  build: string;
  tables: Record<string, Record<string, Array<{ ID: number } & Record<string, string>>>>;
}
/** Those tables from Blizzard's CDN (`wow_classic_era`, `frFR`): the wow.export instance is spent after it (`stop()`). */
export const localeTables = (product: string, locales: string[], tables: string[]): Promise<LocaleTables> => callLong('/locale-tables', { product, locales, tables });

/** What a WMO export wrote: its doodad count and the names of its doodad sets. */
export interface ExportedWmo extends Exported {
  doodads: number;
  sets: string[];
}
/**
 * Exports a WMO building by its client path into `out` with the doodads of set 0 and `doodadSet` (each M2 its own glTF,
 * their transforms in `doodads.json`, in the WMO glTF's space: see control.cjs).
 */
export const exportWmo = (path: string, out: string, doodadSet = 0) => call<ExportedWmo>('/wmo', { path, out, doodadSet });

/** A model's sequence: its AnimationData id, variation, duration (ms) and speed (yards a second at scale 1). */
export interface Sequence {
  id: number;
  variation: number;
  duration: number;
  movespeed: number;
}
/** The sequences of these models (M2 FileDataIDs), read from the client without exporting anything. */
export const readSequences = (models: number[]) => call<Record<string, Sequence[]>>('/sequences', { models });

/** The attachment points of these models (M2 FileDataIDs), `{ "<fdid>": { "<id>": { bone, position } } }`, nothing exported. */
export const readAttachments = (models: number[]) =>
  call<Record<string, Record<string, { bone: number; position: [number, number, number] }>>>('/attachments', { models });

/** What a humanoid NPC export wrote, and the armour displays the client has no item for (left off). */
export interface ExportedNpc extends Exported {
  missing: number[];
}

/**
 * Exports a humanoid creature display (one with CreatureDisplayInfoExtra: a character model, its baked skin and armour)
 * into `out`, holding `weapons` (slot → item id: 16 main hand, 17 off hand).
 */
export const exportNpc = (displayId: number, weapons: Record<string, number>, out: string) => call<ExportedNpc>('/npc', { displayId, weapons, out });

/** Closes wow.export (no error if it isn't running). */
export async function stop(): Promise<void> {
  await call('/quit', {}).catch(() => undefined);
}
