import type { Gender } from '../sim/types.ts';
import { NPC_KEY_RE } from './npc-sheets.ts';

/*
 * The baked sheets (src/assets/sheets/, tools/bake-models): a hero per race × class × gender (`race.Class.g`, all 80
 * loaded at boot), a creature per client display id (`<display>`, the ones the current scene draws, loaded as the
 * scene changes: the druids' forms are creatures too), a steed per display id (`<display>`: each race's two mounts and
 * the world's flyers, alone, all loaded at boot) and a rider (`<hero key>.<display>`: a hero on a steed, loaded as the
 * scene changes), and a game object per GameObjectDisplayInfo id (`<display>`: the road chest, loaded at boot with the
 * steeds), and a game person per role × race × gender (`<role>.<race>.<g>`, npc-sheets.ts: the Town's people, the
 * quest giver, the escortee, loaded at boot like the heroes) and a Town piece per style x piece (`<style>.<piece>`: a
 * building or a prop of the street, one still, loaded at boot, its size and marks in town.json) and a transport per display id (`<display>`: the
 * boat's and the zeppelin's side-on pictures, loaded at boot, kind → display, size and marks in transports.json) and a glue scene per name (`mainmenu`,
 * `ui_<race>`: the login's and the character select's 320x200 backdrops, their marks and the race map in glues.json). main.ts and the workshop hand the registry their URLs (sheet-urls.ts); render/sheet.ts slices them.
 * Strict like the client's pictures: an unknown key, a name that is not a key or a load that failed is an error. A
 * creature's or a rider's sheet still loading is not: `monsterSheet` and `riderSheet` answer null and the scene waits a frame.
 */

/** The key of a Town piece's picture: `<style>.<piece>` (tools/bake-models/town.json). */
export const TOWN_KEY_RE = /^[a-zA-Z]+\.[a-z][a-zA-Z]*$/;

/** The name of a glue scene's picture (tools/bake-models/glues.json): `mainmenu` or `ui_<race>`. */
export const GLUE_KEY_RE = /^(mainmenu|ui_[a-z]+)$/;

/** The key of a flora piece: `<set>.<piece>`, and of a set's atlas: `<set>` (tools/bake-models/flora.json). */
export const FLORA_KEY_RE = /^[a-z]+\.[a-z][a-z0-9_]*$/;
export const FLORA_SET_RE = /^[a-z]+$/;

export type SheetKind = 'hero' | 'monster' | 'steed' | 'rider' | 'object' | 'node' | 'npc' | 'town' | 'transport';

interface Entry {
  url: string;
  img: HTMLImageElement | null;
  state: 'idle' | 'loading' | 'ready' | 'failed';
  done: Promise<void> | null;
  /** Identifies the load under way: a load let go of finishes into nothing. */
  tok: object | null;
}

const heroes = new Map<string, Entry>();
/** A creature sheet's key: its display, or `<display>.<mainhand>.<offhand>` (a look, content/displays.ts). */
export type MonsterKey = number | string;
const monsters = new Map<string, Entry>();
const steeds = new Map<number, Entry>();
const riders = new Map<string, Entry>();
const objects = new Map<number, Entry>();
const nodes = new Map<number, Entry>();
const npcs = new Map<string, Entry>();
const towns = new Map<string, Entry>();
const transports = new Map<number, Entry>();
const floras = new Map<string, Entry>();
const glues = new Map<string, Entry>();
/** The displays and rider keys the scene wants now: what a finished load keeps. */
let wanted = new Set<string>();
let wantedRiders = new Set<string>();
/** The boot's progress bar (ui/boot.ts): the sheets asked for since it began watching, and how many of them loaded. */
let watch: { fn: (loaded: number, asked: number) => void; loaded: number; asked: number } | null = null;

const stem = (path: string): string => path.slice(path.lastIndexOf('/') + 1).replace(/\.png$/, '').normalize('NFC');
const entry = (url: string): Entry => ({ url, img: null, state: 'idle', done: null, tok: null });

/** The key of a hero's sheet. */
export const heroSheetKey = (race: string, cls: string, gender: Gender): string => `${race}.${cls}.${gender}`.normalize('NFC');

/** The key of a rider's sheet: a hero's key and the display of the steed they ride. */
export const riderSheetKey = (heroKey: string, display: number): string => `${heroKey}.${display}`;

/** Registers the files (path → URL, as the globs of sheet-urls.ts give them). Throws on a name that is no key. */
export function initSheets(urls: { heroes: Record<string, string>; monsters: Record<string, string>; steeds?: Record<string, string>; riders?: Record<string, string>; objects?: Record<string, string>; nodes?: Record<string, string>; npcs?: Record<string, string>; town?: Record<string, string>; transports?: Record<string, string>; flora?: Record<string, string>; glues?: Record<string, string> }): void {
  objects.clear();
  glues.clear();
  towns.clear();
  transports.clear();
  floras.clear();
  nodes.clear();
  npcs.clear();
  heroes.clear();
  monsters.clear();
  steeds.clear();
  riders.clear();
  wanted = new Set();
  wantedRiders = new Set();
  for (const [path, url] of Object.entries(urls.heroes)) {
    const key = stem(path);
    if (!/^[^.]+\.[^.]+\.[mf]$/.test(key)) throw new Error(`hero sheet ${path}: the name is not <race>.<Class>.<m|f>`);
    heroes.set(key, entry(url));
  }
  for (const [path, url] of Object.entries(urls.monsters)) {
    const key = stem(path);
    if (!/^\d+(\.\d+\.\d+)?$/.test(key)) throw new Error(`monster sheet ${path}: the name is not <display>[.<mh>.<oh>]`);
    monsters.set(key, entry(url));
  }
  for (const [path, url] of Object.entries(urls.steeds ?? {})) {
    const key = stem(path);
    if (!/^\d+$/.test(key)) throw new Error(`steed sheet ${path}: the name is not a display id`);
    steeds.set(Number(key), entry(url));
  }
  for (const [path, url] of Object.entries(urls.objects ?? {})) {
    const key = stem(path);
    if (!/^\d+$/.test(key)) throw new Error(`object sheet ${path}: the name is not a display id`);
    objects.set(Number(key), entry(url));
  }
  for (const [path, url] of Object.entries(urls.nodes ?? {})) {
    const key = stem(path);
    if (!/^\d+$/.test(key)) throw new Error(`node sheet ${path}: the name is not a display id`);
    nodes.set(Number(key), entry(url));
  }
  for (const [path, url] of Object.entries(urls.npcs ?? {})) {
    const key = stem(path);
    if (!NPC_KEY_RE.test(key)) throw new Error(`npc sheet ${path}: the name is not <role>[.<n>].<race>.<m|f>`);
    npcs.set(key, entry(url));
  }
  for (const [path, url] of Object.entries(urls.town ?? {})) {
    const key = stem(path);
    if (!TOWN_KEY_RE.test(key)) throw new Error(`town sheet ${path}: the name is not <style>.<piece>`);
    towns.set(key, entry(url));
  }
  for (const [path, url] of Object.entries(urls.transports ?? {})) {
    const key = stem(path);
    if (!/^\d+$/.test(key)) throw new Error(`transport sheet ${path}: the name is not a display id`);
    transports.set(Number(key), entry(url));
  }
  for (const [path, url] of Object.entries(urls.glues ?? {})) {
    const key = stem(path);
    if (!GLUE_KEY_RE.test(key)) throw new Error(`glue sheet ${path}: the name is not mainmenu or ui_<race>`);
    glues.set(key, entry(url));
  }
  for (const [path, url] of Object.entries(urls.flora ?? {})) {
    const key = stem(path);
    if (!FLORA_SET_RE.test(key)) throw new Error(`flora sheet ${path}: the name is not a <set>`);
    floras.set(key, entry(url));
  }
  for (const [path, url] of Object.entries(urls.riders ?? {})) {
    const key = stem(path);
    if (!/^[^.]+\.[^.]+\.[mf]\.\d+$/.test(key)) throw new Error(`rider sheet ${path}: the name is not <race>.<Class>.<m|f>.<display>`);
    riders.set(key, entry(url));
  }
}

/** Calls `fn` each time a sheet asked for from now on loads, with the counts since this call; null stops. */
export function watchSheets(fn: ((loaded: number, asked: number) => void) | null): void {
  watch = fn ? { fn, loaded: 0, asked: 0 } : null;
}

function fetchImage(e: Entry, what: string): Promise<void> {
  if (e.done) return e.done;
  e.state = 'loading';
  const tok = (e.tok = {});
  const w = watch;
  if (w) w.asked++;
  e.done = new Promise<void>((ok, ko) => {
    const im = new Image();
    im.onload = () => {
      if (w && w === watch) w.fn(++w.loaded, w.asked);
      if (e.tok !== tok) return ok();
      e.img = im;
      e.state = 'ready';
      ok();
    };
    im.onerror = () => {
      if (e.tok !== tok) return ok();
      const err = new Error(`${what} (${e.url}) did not load`);
      e.state = 'failed';
      reportError(err);
      ko(err);
    };
    im.src = e.url;
  });
  return e.done;
}

/** Loads every hero sheet (the 80 playable). */
export async function loadHeroSheets(): Promise<void> {
  if (!heroes.size) throw new Error('no hero sheet registered (initSheets)');
  await Promise.all([...heroes].map(([key, e]) => fetchImage(e, `hero sheet ${key}`)));
}

function monsterEntry(key: MonsterKey): Entry {
  const e = monsters.get(String(key));
  if (!e) throw new Error(`no baked sheet for creature display ${key} (npm run bake:models)`);
  return e;
}

/** Loads the sheets of these displays that are not loaded yet, and lets go of every other one. Resolves once all are in. */
export async function loadMonsterSheets(keys: Iterable<MonsterKey>): Promise<void> {
  wanted = new Set([...keys].map(String));
  const todo: Promise<void>[] = [];
  for (const d of wanted) todo.push(fetchImage(monsterEntry(d), `monster sheet ${d}`));
  for (const [d, e] of monsters) {
    if (wanted.has(d) || e.state === 'idle' || e.state === 'failed') continue;
    // A load under way finishes into an entry nobody wants any more: forgotten at once, loaded again if asked again.
    e.img = null;
    e.state = 'idle';
    e.done = null;
    e.tok = null;
  }
  await Promise.all(todo);
}

/** Loads every steed sheet (each race's two mounts and the world's flyers). */
export async function loadSteedSheets(): Promise<void> {
  if (!steeds.size) throw new Error('no steed sheet registered (initSheets)');
  await Promise.all([...steeds].map(([d, e]) => fetchImage(e, `steed sheet ${d}`)));
}

/** Loads every resource node sheet (the veins and herb bushes; none is an error only when the world has nodes, which a test checks). */
export async function loadNodeSheets(): Promise<void> {
  await Promise.all([...nodes].map(([d, e]) => fetchImage(e, `node sheet ${d}`)));
}

/** Loads every game object sheet (the road chest). */
export async function loadObjectSheets(): Promise<void> {
  if (!objects.size) throw new Error('no object sheet registered (initSheets)');
  await Promise.all([...objects].map(([d, e]) => fetchImage(e, `object sheet ${d}`)));
}

/** Loads every NPC sheet (the Town's people, the quest giver, the escortee). */
export async function loadNpcSheets(): Promise<void> {
  if (!npcs.size) throw new Error('no npc sheet registered (initSheets)');
  await Promise.all([...npcs].map(([k, e]) => fetchImage(e, `npc sheet ${k}`)));
}

/** Loads every flora atlas (the zones' trees, bushes, rocks and grass, one picture a set). */
export async function loadFloraSheets(): Promise<void> {
  if (!floras.size) throw new Error('no flora sheet registered (initSheets)');
  await Promise.all([...floras].map(([k, e]) => fetchImage(e, `flora sheet ${k}`)));
}

/** Loads every glue scene's picture (the login's and the character select's backdrops: 7 pictures of 320x200, about 130 KB). */
export async function loadGlueSheets(): Promise<void> {
  if (!glues.size) throw new Error('no glue sheet registered (initSheets)');
  await Promise.all([...glues].map(([k, e]) => fetchImage(e, `glue sheet ${k}`)));
}

/** Loads every Town piece (the street's buildings and props, whatever the style). */
export async function loadTownSheets(): Promise<void> {
  if (!towns.size) throw new Error('no town sheet registered (initSheets)');
  await Promise.all([...towns].map(([k, e]) => fetchImage(e, `town sheet ${k}`)));
}

/** Loads every transport picture (the boats' and the zeppelins'). */
export async function loadTransportSheets(): Promise<void> {
  if (!transports.size) throw new Error('no transport sheet registered (initSheets)');
  await Promise.all([...transports].map(([d, e]) => fetchImage(e, `transport sheet ${d}`)));
}

function riderEntry(key: string): Entry {
  const e = riders.get(key);
  if (!e) throw new Error(`no baked sheet for the rider ${key} (npm run bake:export)`);
  return e;
}

/** Loads the rider sheets of these keys that are not loaded yet, and lets go of every other one. Resolves once all are in. */
export async function loadRiderSheets(keys: Iterable<string>): Promise<void> {
  wantedRiders = new Set(keys);
  const todo: Promise<void>[] = [];
  for (const k of wantedRiders) todo.push(fetchImage(riderEntry(k), `rider sheet ${k}`));
  for (const [k, e] of riders) {
    if (wantedRiders.has(k) || e.state === 'idle' || e.state === 'failed') continue;
    e.img = null;
    e.state = 'idle';
    e.done = null;
    e.tok = null;
  }
  await Promise.all(todo);
}

/** A hero's sheet. Throws when the key is unknown, its load failed or it was not loaded. */
export function heroSheet(key: string): HTMLImageElement {
  const e = heroes.get(key);
  if (!e) throw new Error(`no baked sheet for the hero ${key}`);
  if (e.state === 'failed') throw new Error(`hero sheet ${key} failed to load`);
  if (!e.img) throw new Error(`hero sheet ${key} is not loaded (loadHeroSheets)`);
  return e.img;
}

/** A creature's sheet; null while it loads (this starts the load when nobody asked). Throws when unknown or failed. */
export function monsterSheet(key: MonsterKey): HTMLImageElement | null {
  const e = monsterEntry(key);
  if (e.state === 'failed') throw new Error(`monster sheet ${key} failed to load`);
  if (e.img) return e.img;
  if (e.state === 'idle') {
    wanted.add(String(key));
    fetchImage(e, `monster sheet ${key}`).catch(() => {});
  }
  return null;
}

/** A steed's sheet (loaded at boot). Throws when the display is unknown, its load failed or it was not loaded. */
export function steedSheet(display: number): HTMLImageElement {
  const e = steeds.get(display);
  if (!e) throw new Error(`no baked sheet for the steed ${display} (npm run bake:export)`);
  if (e.state === 'failed') throw new Error(`steed sheet ${display} failed to load`);
  if (!e.img) throw new Error(`steed sheet ${display} is not loaded (loadSteedSheets)`);
  return e.img;
}

/** A game object's sheet (loaded at boot). Throws when the display is unknown, its load failed or it was not loaded. */
export function objectSheet(display: number): HTMLImageElement {
  const e = objects.get(display);
  if (!e) throw new Error(`no baked sheet for the game object ${display} (npm run bake:export -- --only object.${display})`);
  if (e.state === 'failed') throw new Error(`object sheet ${display} failed to load`);
  if (!e.img) throw new Error(`object sheet ${display} is not loaded (loadObjectSheets)`);
  return e.img;
}

/** A resource node's sheet (loaded at boot). Throws when the display is unknown, its load failed or it was not loaded. */
export function nodeSheet(display: number): HTMLImageElement {
  const e = nodes.get(display);
  if (!e) throw new Error(`no baked sheet for the node ${display} (npm run bake:export -- --only node.${display})`);
  if (e.state === 'failed') throw new Error(`node sheet ${display} failed to load`);
  if (!e.img) throw new Error(`node sheet ${display} is not loaded (loadNodeSheets)`);
  return e.img;
}

/** A game person's sheet (loaded at boot). Throws when the key is unknown, its load failed or it was not loaded. */
export function npcSheet(key: string): HTMLImageElement {
  const e = npcs.get(key);
  if (!e) throw new Error(`no baked sheet for the npc ${key} (npm run bake:export -- --only npc.${key})`);
  if (e.state === 'failed') throw new Error(`npc sheet ${key} failed to load`);
  if (!e.img) throw new Error(`npc sheet ${key} is not loaded (loadNpcSheets)`);
  return e.img;
}

/** A Town piece's picture (loaded at boot). Throws when the key is unknown, its load failed or it was not loaded. */
export function townSheet(key: string): HTMLImageElement {
  const e = towns.get(key);
  if (!e) throw new Error(`no baked picture for the town piece ${key} (npm run bake:export -- --town --only ${key})`);
  if (e.state === 'failed') throw new Error(`town sheet ${key} failed to load`);
  if (!e.img) throw new Error(`town sheet ${key} is not loaded (loadTownSheets)`);
  return e.img;
}

/** A transport's picture (loaded at boot), by the display its entries wear (`transportDisplay(kind)`). Throws when the display is unknown, its load failed or it was not loaded. */
export function transportSheet(display: number): HTMLImageElement {
  const e = transports.get(display);
  if (!e) throw new Error(`no baked picture for the transport ${display} (npm run bake:export -- --transports && npm run bake:models -- --transports)`);
  if (e.state === 'failed') throw new Error(`transport sheet ${display} failed to load`);
  if (!e.img) throw new Error(`transport sheet ${display} is not loaded (loadTransportSheets)`);
  return e.img;
}

/** A glue scene's backdrop, 320x200 (loaded at boot). Throws when the scene is unknown, its load failed or it was not loaded. */
export function glueSheet(scene: string): HTMLImageElement {
  const e = glues.get(scene);
  if (!e) throw new Error(`no baked backdrop for the glue scene ${scene} (npm run bake:export -- --glues && npm run bake:models -- --glues --only ${scene})`);
  if (e.state === 'failed') throw new Error(`glue sheet ${scene} failed to load`);
  if (!e.img) throw new Error(`glue sheet ${scene} is not loaded (loadGlueSheets)`);
  return e.img;
}

/** A rider's sheet; null while it loads (this starts the load when nobody asked). Throws when unknown or failed. */
export function riderSheet(key: string): HTMLImageElement | null {
  const e = riderEntry(key);
  if (e.state === 'failed') throw new Error(`rider sheet ${key} failed to load`);
  if (e.img) return e.img;
  if (e.state === 'idle') {
    wantedRiders.add(key);
    fetchImage(e, `rider sheet ${key}`).catch(() => {});
  }
  return null;
}

/** A set's flora atlas (loaded at boot). Throws when the set is unknown, its load failed or it was not loaded. */
export function floraSheet(key: string): HTMLImageElement {
  const e = floras.get(key);
  if (!e) throw new Error(`no baked atlas for the flora set ${key} (npm run bake:models -- --flora --only ${key})`);
  if (e.state === 'failed') throw new Error(`flora sheet ${key} failed to load`);
  if (!e.img) throw new Error(`flora sheet ${key} is not loaded (loadFloraSheets)`);
  return e.img;
}

/** How many sheets are loading (the e2e waits for 0). */
export const sheetsLoading = (): number =>
  [...heroes.values(), ...monsters.values(), ...steeds.values(), ...riders.values(), ...objects.values(), ...nodes.values(), ...npcs.values(), ...towns.values(), ...transports.values(), ...floras.values(), ...glues.values()].filter((e) => e.state === 'loading').length;

/** The workshop's reload: the sheet read again from the disk, in place of the one held. */
export function replaceSheet(kind: SheetKind, key: string | number, img: HTMLImageElement): void {
  if (kind === 'hero') {
    const k = String(key).normalize('NFC');
    const e = heroes.get(k) ?? entry(img.src);
    Object.assign(e, { img, state: 'ready', done: Promise.resolve(), url: img.src, tok: null });
    heroes.set(k, e);
  } else if (kind === 'npc') {
    const k = String(key).normalize('NFC');
    const e = npcs.get(k) ?? entry(img.src);
    Object.assign(e, { img, state: 'ready', done: Promise.resolve(), url: img.src, tok: null });
    npcs.set(k, e);
  } else if (kind === 'town') {
    const k = String(key).normalize('NFC');
    const e = towns.get(k) ?? entry(img.src);
    Object.assign(e, { img, state: 'ready', done: Promise.resolve(), url: img.src, tok: null });
    towns.set(k, e);
  } else if (kind === 'rider') {
    const k = String(key).normalize('NFC');
    const e = riders.get(k) ?? entry(img.src);
    Object.assign(e, { img, state: 'ready', done: Promise.resolve(), url: img.src, tok: null });
    riders.set(k, e);
  } else {
    if (kind === 'monster') {
      const k = String(key);
      const e = monsters.get(k) ?? entry(img.src);
      Object.assign(e, { img, state: 'ready', done: Promise.resolve(), url: img.src, tok: null });
      monsters.set(k, e);
      return;
    }
    const d = Number(key);
    const map = kind === 'steed' ? steeds : kind === 'object' ? objects : kind === 'transport' ? transports : nodes;
    const e = map.get(d) ?? entry(img.src);
    Object.assign(e, { img, state: 'ready', done: Promise.resolve(), url: img.src, tok: null });
    map.set(d, e);
  }
}

/** Every display and hero key registered (the workshop's pickers, the tests). */
export const registeredHeroSheets = (): string[] => [...heroes.keys()];
/** The distinct displays with a sheet (a look's first number). */
export const registeredMonsterSheets = (): number[] => [...new Set([...monsters.keys()].map((k) => Number(k.split('.')[0])))].sort((a, b) => a - b);
/** Every monster sheet's key (a display, or `<display>.<mh>.<oh>`), by display then key. */
export const registeredMonsterLooks = (): string[] => [...monsters.keys()].sort((a, b) => Number(a.split('.')[0]) - Number(b.split('.')[0]) || (a < b ? -1 : a > b ? 1 : 0));
export const registeredSteedSheets = (): number[] => [...steeds.keys()].sort((a, b) => a - b);
export const registeredRiderSheets = (): string[] => [...riders.keys()];
export const registeredObjectSheets = (): number[] => [...objects.keys()].sort((a, b) => a - b);
export const registeredNodeSheets = (): number[] => [...nodes.keys()].sort((a, b) => a - b);
export const registeredNpcSheets = (): string[] => [...npcs.keys()].sort();
export const registeredTownSheets = (): string[] => [...towns.keys()].sort();
export const registeredTransportSheets = (): number[] => [...transports.keys()].sort((a, b) => a - b);
export const registeredFloraSheets = (): string[] => [...floras.keys()].sort();
export const registeredGlueSheets = (): string[] => [...glues.keys()].sort();

/*
 * The sheets' timing (src/assets/sheets/timing.json, written by the bake: docs/content.md): for each sheet, keyed by its
 * path under sheets/ without `.png` (`heroes/<key>`, `monsters/<display>`, `steeds/<display>`, `riders/<key>`, `objects/<display>`, `nodes/<display>`, `npcs/<key>`), one
 * [ms, px] per row in row order: how long a frame of that row lasts at the client's own pace, and how many px of ground
 * a frame covers while the row moves (0 for rows that don't). main.ts and the workshop hand it over, fetched like the
 * world; a sheet without an entry, or with another row count, is an error.
 */
export type SheetTiming = readonly (readonly [ms: number, px: number])[];

/** How many rows each kind of sheet has (render/sheet.ts: POSES, MONSTER_POSES, STEED_POSES, OBJECT_POSES; a unit test keeps them equal). */
export const SHEET_ROWS: Readonly<Record<'heroes' | 'monsters' | 'steeds' | 'riders' | 'objects' | 'nodes' | 'npcs', number>> = { heroes: 19, monsters: 7, steeds: 2, riders: 2, objects: 3, nodes: 1, npcs: 18 };

let timings = new Map<string, SheetTiming>();

/** Registers the timing file's content. Throws on a malformed entry. */
export function initSheetTiming(json: unknown): void {
  if (!json || typeof json !== 'object' || Array.isArray(json)) throw new Error('sheet timing: not an object of path → rows');
  const out = new Map<string, SheetTiming>();
  for (const [path, rows] of Object.entries(json)) {
    const kind = path.slice(0, path.indexOf('/'));
    if (!(kind in SHEET_ROWS)) throw new Error(`sheet timing ${path}: the path does not start with heroes/, monsters/, steeds/, riders/, objects/, nodes/ or npcs/`);
    if (!Array.isArray(rows) || rows.length !== SHEET_ROWS[kind as keyof typeof SHEET_ROWS]) throw new Error(`sheet timing ${path}: ${SHEET_ROWS[kind as keyof typeof SHEET_ROWS]} rows expected`);
    for (const r of rows) if (!Array.isArray(r) || r.length !== 2 || !(r[0] > 0) || !(r[1] >= 0)) throw new Error(`sheet timing ${path}: a row is not [ms > 0, px >= 0]`);
    out.set(path.normalize('NFC'), rows as SheetTiming);
  }
  timings = out;
}

/** The rows of a sheet's timing (`heroes/<key>`…). Throws when the timing was not loaded or has nothing for that sheet. */
export function sheetTiming(path: string): SheetTiming {
  if (!timings.size) throw new Error('no sheet timing registered (initSheetTiming)');
  const t = timings.get(path.normalize('NFC'));
  if (!t) throw new Error(`no timing for the sheet ${path} (npm run bake:models -- --timing)`);
  return t;
}

/*
 * The Town pieces' sizes and marks (src/assets/sheets/town.json, written by the bake from tools/bake-models/town.json): for each
 * `<style>.<piece>`, the picture's size, the x of the model's origin, the y of its ground row (the lowest model row: the street
 * stands it on its ground line) and its marks, in the picture's own px: a `door` or `furnace` is a rect [x, y, w, h], `windows` a
 * list of them, a `chimney`, `banner`, `perch`, `light`, `sign` or `strike` a point [x, y]. main.ts and the workshop hand it over, fetched like the timing.
 */
export type TownRect = readonly [x: number, y: number, w: number, h: number];
export type TownPoint = readonly [x: number, y: number];
export interface TownMarks {
  door?: TownRect;
  windows?: readonly TownRect[];
  furnace?: TownRect;
  chimney?: TownPoint;
  banner?: TownPoint;
  perch?: TownPoint;
  light?: TownPoint;
  /** Where a hanging shop sign's top-left corner (its bracket) goes on the facade: the street draws the service's sign picture (or the class's, at the trainer's) there. */
  sign?: TownPoint;
  /** An anvil's face, where the hammer's head comes down and the sparks fly from. */
  strike?: TownPoint;
}
export interface TownInfo {
  w: number;
  h: number;
  ax: number;
  ground: number;
  marks: TownMarks;
}

const RECT_MARKS = ['door', 'furnace'] as const;
const POINT_MARKS = ['chimney', 'banner', 'perch', 'light', 'sign', 'strike'] as const;
const isNums = (v: unknown, n: number): boolean => Array.isArray(v) && v.length === n && v.every((x) => typeof x === 'number' && Number.isFinite(x));

let townInfos = new Map<string, TownInfo>();

/** Registers the town file's content. Throws on a malformed entry. */
export function initTownInfo(json: unknown): void {
  if (!json || typeof json !== 'object' || Array.isArray(json)) throw new Error('town info: not an object of key -> info');
  const out = new Map<string, TownInfo>();
  for (const [key, v] of Object.entries(json)) {
    if (!TOWN_KEY_RE.test(key)) throw new Error(`town info ${key}: the key is not <style>.<piece>`);
    const i = v as TownInfo;
    if (!i || typeof i !== 'object' || !(i.w > 0) || !(i.h > 0) || !Number.isFinite(i.ax) || !(i.ground >= 0 && i.ground < i.h) || !i.marks || typeof i.marks !== 'object') throw new Error(`town info ${key}: not { w, h, ax, ground, marks }`);
    for (const m of RECT_MARKS) if (i.marks[m] !== undefined && !isNums(i.marks[m], 4)) throw new Error(`town info ${key}: ${m} is not [x, y, w, h]`);
    for (const m of POINT_MARKS) if (i.marks[m] !== undefined && !isNums(i.marks[m], 2)) throw new Error(`town info ${key}: ${m} is not [x, y]`);
    if (i.marks.windows !== undefined && !(Array.isArray(i.marks.windows) && i.marks.windows.every((w) => isNums(w, 4)))) throw new Error(`town info ${key}: windows is not a list of [x, y, w, h]`);
    out.set(key.normalize('NFC'), i);
  }
  townInfos = out;
}

/** A Town piece's size and marks. Throws when the info was not loaded or has nothing for that piece. */
export function townInfo(key: string): TownInfo {
  if (!townInfos.size) throw new Error('no town info registered (initTownInfo)');
  const i = townInfos.get(key.normalize('NFC'));
  if (!i) throw new Error(`no town info for the piece ${key} (npm run bake:models -- --town --only ${key})`);
  return i;
}

/*
 * The transports' pictures (src/assets/sheets/transports.json, written by `bake:models -- --transports` from tools/bake-models/transports.json,
 * issue #307): `kinds` says which display a world transport's `kind` (`ship`, `zeppelin`) wears, and `sheets` has, for each display, the picture's size,
 * the x of the model's origin (`ax`), the y of its lowest row (`ground`: a ship's keel), the model's length in yards (`yards`) and its marks, in the
 * picture's own px: `deck` [x0, x1, y] is the floor passengers stand on (its span, the y of its line: stand a hero's feet there) and `waterline` the y of
 * the sea's surface on a ship's hull (a zeppelin flies, it has none). Both models face right, the way the heroes run. The lifts' landing (`kinds.landing`, a
 * piece of the Thousand Needles elevator's WMO) adds `foot`, `ramp` and `car`. The zeppelin's propeller (`kinds.propeller`, spun by the scene over the zeppelin's `prop`
 * mark) has its `hub` and no deck.
 */
export interface TransportInfo {
  w: number;
  h: number;
  ax: number;
  ground: number;
  yards: number;
  marks: {
    /** Every display's but the propeller's and the ship's turning views' (`ship:<yaw>`). */
    deck: readonly [x0: number, x1: number, y: number];
    waterline?: number;
    /** A ship's hull's span at its waterline (where the water's wake runs along it). */
    hull?: readonly [x0: number, x1: number];
    /** A lift's landing (`kinds.landing`): where its ramp meets the ground, the x where the ramp reaches the deck, and the x of the car's middle on it. */
    foot?: readonly [x: number, y: number];
    ramp?: number;
    car?: number;
    /** The pier's section (`kinds.pier`): the x where its right post begins, the next section's left one (sections are laid post on post). */
    post?: number;
    /** A zeppelin's gondola's (or a ship's bulwark's) near edge (y), drawn over its passengers' legs, and its propeller's hub. */
    rail?: number;
    prop?: readonly [x: number, y: number];
    /** The propeller's (`kinds.propeller`): its blade's left column (what is left of it, the spinner, does not turn) on its axis. */
    hub?: readonly [x: number, y: number];
    /** A zeppelin tower's doorway on the ground and onto its platform: its span and its top, down to the ground line (`door`) or the platform's (`hatch`). */
    door?: readonly [x0: number, x1: number, top: number];
    hatch?: readonly [x0: number, x1: number, top: number];
  };
}

let transportKinds = new Map<string, number>();
let transportInfos = new Map<number, TransportInfo>();

/** Registers the transports file's content. Throws on a malformed entry. */
export function initTransportInfo(json: unknown): void {
  const j = json as { kinds?: Record<string, number>; sheets?: Record<string, TransportInfo> } | null;
  if (!j || typeof j !== 'object' || !j.kinds || !j.sheets) throw new Error('transport info: not { kinds, sheets }');
  const infos = new Map<number, TransportInfo>();
  for (const [key, i] of Object.entries(j.sheets)) {
    if (!/^\d+$/.test(key)) throw new Error(`transport info ${key}: the key is not a display id`);
    // (The propeller and the ship's turning views, `ship:<yaw>`, carry nobody: no deck.)
    const decked = !Object.entries(j.kinds).some(([kind, d]) => d === Number(key) && (kind === 'propeller' || kind.endsWith(':near') || kind.startsWith('ship:')));
    if (!i || typeof i !== 'object' || !(i.w > 0) || !(i.h > 0) || !Number.isFinite(i.ax) || !(i.ground >= 0 && i.ground < i.h) || !(i.yards > 0) || !i.marks || (decked && !isNums(i.marks.deck, 3))) throw new Error(`transport info ${key}: not { w, h, ax, ground, yards, marks: { deck } }`);
    if (i.marks.waterline !== undefined && !Number.isFinite(i.marks.waterline)) throw new Error(`transport info ${key}: waterline is not a number`);
    if (i.marks.foot !== undefined && !isNums(i.marks.foot, 2)) throw new Error(`transport info ${key}: foot is not [x, y]`);
    for (const m of ['ramp', 'car', 'rail', 'post'] as const) if (i.marks[m] !== undefined && !Number.isFinite(i.marks[m])) throw new Error(`transport info ${key}: ${m} is not a number`);
    for (const m of ['prop', 'hub', 'hull'] as const) if (i.marks[m] !== undefined && !isNums(i.marks[m], 2)) throw new Error(`transport info ${key}: ${m} is not [x, y]`);
    for (const m of ['door', 'hatch'] as const) if (i.marks[m] !== undefined && !isNums(i.marks[m], 3)) throw new Error(`transport info ${key}: ${m} is not [x0, x1, top]`);
    infos.set(Number(key), i);
  }
  const kinds = new Map<string, number>();
  for (const [kind, d] of Object.entries(j.kinds)) {
    if (!infos.has(d)) throw new Error(`transport info: the kind ${kind} wears the display ${d}, which has no entry`);
    kinds.set(kind, d);
  }
  transportInfos = infos;
  transportKinds = kinds;
}

/** The display a world transport of this kind (`TransportDef.kind`) wears. Throws when the kind is unknown. */
export function transportDisplay(kind: string): number {
  if (!transportKinds.size) throw new Error('no transport info registered (initTransportInfo)');
  const d = transportKinds.get(kind);
  if (d === undefined) throw new Error(`no transport display for the kind ${kind} (tools/bake-models/transports.json)`);
  return d;
}

/** A transport picture's size and marks. Throws when the info was not loaded or has nothing for that display. */
export function transportInfo(display: number): TransportInfo {
  if (!transportInfos.size) throw new Error('no transport info registered (initTransportInfo)');
  const i = transportInfos.get(display);
  if (!i) throw new Error(`no transport info for the display ${display} (npm run bake:models -- --transports --only ${display})`);
  return i;
}

/*
 * The glue scenes (src/assets/sheets/glues.json, written by the bake from tools/bake-models/glues.json): `races` maps a race id
 * (base.json) to the scene its character select shows (gnome the dwarf's, troll the orc's, as in 1.12), and `scenes` gives each
 * picture's size, its `marks` (where the ambient effects sit, in the picture's px: a point [x, y] or an area [x, y, w, h], or a list of
 * points: `portal`, `rocks`, `sky`, `ground`, `moonwell`, `canopy`, `snow`, `fires`…) and, for a race's scene, `hero`: the foot point a hero is
 * drawn standing on it at scale 3. main.ts hands it over, fetched like the town's.
 */
export type GlueMark = readonly [number, number] | readonly [number, number, number, number] | ReadonlyArray<readonly [number, number]>;
export interface GlueInfo {
  w: number;
  h: number;
  marks: Record<string, GlueMark>;
  hero?: readonly [x: number, y: number];
}

let glueRaces = new Map<string, string>();
let glueInfos = new Map<string, GlueInfo>();

/** Registers the glues file's content. Throws on a malformed entry, a race whose scene is not baked or a race scene with no hero point. */
export function initGlueInfo(json: unknown): void {
  const j = json as { races?: Record<string, string>; scenes?: Record<string, GlueInfo> };
  if (!j || typeof j !== 'object' || !j.races || !j.scenes) throw new Error('glue info: not { races, scenes }');
  const scenes = new Map<string, GlueInfo>();
  for (const [name, i] of Object.entries(j.scenes)) {
    if (!GLUE_KEY_RE.test(name)) throw new Error(`glue info ${name}: the name is not mainmenu or ui_<race>`);
    if (!i || typeof i !== 'object' || !(i.w > 0) || !(i.h > 0) || !i.marks || typeof i.marks !== 'object') throw new Error(`glue info ${name}: not { w, h, marks }`);
    for (const [m, v] of Object.entries(i.marks)) {
      const point = isNums(v, 2);
      const area = isNums(v, 4);
      const points = Array.isArray(v) && v.length > 0 && v.every((p) => isNums(p, 2));
      if (!point && !area && !points) throw new Error(`glue info ${name}: mark ${m} is not [x, y], [x, y, w, h] or a list of points`);
    }
    if (i.hero !== undefined && !isNums(i.hero, 2)) throw new Error(`glue info ${name}: hero is not [x, y]`);
    scenes.set(name, i);
  }
  const races = new Map(Object.entries(j.races));
  for (const [race, scene] of races) {
    const i = scenes.get(scene);
    if (!i) throw new Error(`glue info: the race ${race} shows ${scene}, which is not baked`);
    if (!i.hero) throw new Error(`glue info: ${scene} (the race ${race}'s) has no hero point`);
  }
  glueRaces = races;
  glueInfos = scenes;
}

/** A glue scene's size, marks and hero point. Throws when the info was not loaded or has nothing for that scene. */
export function glueInfo(scene: string): GlueInfo {
  if (!glueInfos.size) throw new Error('no glue info registered (initGlueInfo)');
  const i = glueInfos.get(scene);
  if (!i) throw new Error(`no glue info for the scene ${scene} (npm run bake:models -- --glues --only ${scene})`);
  return i;
}

/** The glue scene a race's character select shows (its id as in base.json). Throws on a race the map lacks. */
export function glueSceneOf(race: string): string {
  if (!glueRaces.size) throw new Error('no glue info registered (initGlueInfo)');
  const scene = glueRaces.get(race);
  if (!scene) throw new Error(`no glue scene for the race ${race} (tools/bake-models/glues.json races)`);
  return scene;
}

/*
 * The zones' vegetation and the instances' pieces (src/assets/sheets/flora.json, written by the bake from tools/bake-models/flora.json):
 * `zones` maps a scene's key (`zone:12`) to its set and `instances` a dungeon's or a raid's id, `sets` the set's density (the gap in px
 * between two trees, how many bushes and rocks the props layer holds, how many grass tufts each of the verge's and the near ground's
 * layers), its tint if the config sets one, an indoor instance's wall tile and floor colours and its atlas's size, and `pieces` each `<set>.<piece>`'s kind, weight and variants: its angles and sizes, each a rect in the
 * set's atlas (`sheets/flora/<set>.png`), the x of its origin, its ground row (the lowest model row) and its weight in the pick.
 * main.ts and the workshop hand it over, fetched like the town's.
 */
/** `far`: an outdoor instance's landmark (Zul'Gurub's ziggurat), one at most a set, drawn on the far layer behind the trees. */
export type FloraKind = 'tree' | 'bush' | 'rock' | 'grass' | 'fore' | 'far';
export const FLORA_KINDS: readonly FloraKind[] = ['tree', 'bush', 'rock', 'grass', 'fore', 'far'];
export interface FloraVariant {
  /** The rect in the atlas. */
  x: number;
  y: number;
  w: number;
  h: number;
  ax: number;
  ground: number;
  weight: number;
}
export interface FloraPiece {
  /** `<set>.<piece>`. */
  key: string;
  kind: FloraKind;
  weight: number;
  variants: readonly FloraVariant[];
}
export interface FloraSetInfo {
  /** The set's name, which names its atlas (`floraSheet`). */
  name: string;
  trees: readonly [min: number, max: number];
  bushes: number;
  rocks: number;
  grass: number;
  /** How many `fore` props stand over the near layer. */
  fore: number;
  /** `#rrggbb` and 0-1, when the config sets them: the scene's palette gives the rest. */
  tint?: string;
  tintAmount?: number;
  /** An instance fought indoors: its back wall, the client's texture as a tile in the atlas, and its floor's colours, for the road's painter. Both or neither. */
  wall?: FloraRect;
  floor?: FloraFloor;
  atlas: readonly [w: number, h: number];
  pieces: readonly FloraPiece[];
}
/** The colours of an indoor floor, read from the client's texture: as a zone's scene gives its ground, its path and (`bits`) what lies on it. */
export interface FloraFloor {
  ground: readonly [string, string, string];
  path: readonly [string, string];
  bits: readonly [string, string, string, string];
}
/** A rect of a set's atlas. */
export interface FloraRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

let floraZones = new Map<string, string>();
let floraInstances = new Map<string, string>();
let floraSets = new Map<string, FloraSetInfo>();

/** Registers the flora file's content. Throws on a malformed entry. */
export function initFloraInfo(json: unknown): void {
  const j = json as {
    zones?: Record<string, string>;
    instances?: Record<string, string>;
    sets?: Record<string, { trees: number[]; bushes: number; rocks: number; grass: number; fore?: number; tint?: string; tintAmount?: number; wall?: FloraRect; floor?: FloraFloor; atlas: number[] }>;
    pieces?: Record<string, { kind: FloraKind; weight: number; variants: Array<Omit<FloraVariant, never>> }>;
  };
  if (!j || typeof j !== 'object' || !j.zones || !j.instances || !j.sets || !j.pieces) throw new Error('flora info: not { zones, instances, sets, pieces }');
  const sets = new Map<string, FloraSetInfo>();
  for (const [name, s] of Object.entries(j.sets)) {
    if (!FLORA_SET_RE.test(name)) throw new Error(`flora info ${name}: the set's name is not letters`);
    if (!isNums(s.trees, 2) || s.trees[0] <= 0 || s.trees[1] < s.trees[0] || !(s.bushes >= 0) || !(s.rocks >= 0) || !(s.grass >= 0) || !isNums(s.atlas, 2)) throw new Error(`flora info ${name}: not { trees: [min, max], bushes, rocks, grass, atlas: [w, h] }`);
    if (s.tint !== undefined && !/^#[0-9a-f]{6}$/i.test(s.tint)) throw new Error(`flora info ${name}: tint is not #rrggbb`);
    if (s.tintAmount !== undefined && !(s.tintAmount >= 0 && s.tintAmount <= 1)) throw new Error(`flora info ${name}: tintAmount is not 0-1`);
    if (s.fore !== undefined && !(s.fore >= 0)) throw new Error(`flora info ${name}: fore is not a count`);
    if (!s.wall !== !s.floor) throw new Error(`flora info ${name}: a wall without a floor, or a floor without a wall`);
    const isColors = (c: readonly string[] | undefined, n: number) => Array.isArray(c) && c.length === n && c.every((x) => /^#[0-9a-f]{6}$/i.test(x));
    if (s.floor && !(isColors(s.floor.ground, 3) && isColors(s.floor.path, 2) && isColors(s.floor.bits, 4))) throw new Error(`flora info ${name}: a floor is not { ground: 3 colours, path: 2, bits: 4 }`);
    for (const r of [s.wall]) {
      if (r && (!isNums([r.x, r.y, r.w, r.h], 4) || !(r.w > 0) || !(r.h > 0) || r.x < 0 || r.y < 0 || r.x + r.w > s.atlas[0] || r.y + r.h > s.atlas[1])) throw new Error(`flora info ${name}: a wall is not { x, y, w, h } inside the atlas`);
    }
    sets.set(name, { name, trees: [s.trees[0], s.trees[1]], bushes: s.bushes, rocks: s.rocks, grass: s.grass, fore: s.fore ?? 0, tint: s.tint, tintAmount: s.tintAmount, wall: s.wall, floor: s.floor, atlas: [s.atlas[0], s.atlas[1]], pieces: [] });
  }
  const bySet = new Map<string, FloraPiece[]>();
  for (const [key, v] of Object.entries(j.pieces)) {
    if (!FLORA_KEY_RE.test(key)) throw new Error(`flora info ${key}: the key is not <set>.<piece>`);
    const set = key.slice(0, key.indexOf('.'));
    const s = sets.get(set);
    if (!s) throw new Error(`flora info ${key}: no set ${set}`);
    if (!v || !FLORA_KINDS.includes(v.kind) || !(v.weight > 0) || !Array.isArray(v.variants) || !v.variants.length) throw new Error(`flora info ${key}: not { kind, weight, variants }`);
    for (const a of v.variants) {
      if (!a || !isNums([a.x, a.y, a.w, a.h, a.ax, a.ground, a.weight], 7) || !(a.w > 0) || !(a.h > 0) || a.x < 0 || a.y < 0 || a.x + a.w > s.atlas[0] || a.y + a.h > s.atlas[1] || !(a.ground >= 0 && a.ground < a.h) || !(a.weight > 0)) throw new Error(`flora info ${key}: a variant is not { x, y, w, h, ax, ground, weight } inside the atlas`);
    }
    (bySet.get(set) ?? bySet.set(set, []).get(set)!).push({ key: key.normalize('NFC'), kind: v.kind, weight: v.weight, variants: v.variants });
  }
  for (const [name, s] of sets) {
    const pieces = bySet.get(name) ?? [];
    const far = pieces.filter((p) => p.kind === 'far');
    if (far.length > 1) throw new Error(`flora info ${name}: more than one far landmark`);
    if (far.length && s.wall) throw new Error(`flora info ${name}: a far landmark in an indoor set (no sky to stand against)`);
    if (far.some((p) => p.variants.length !== 1)) throw new Error(`flora info ${name}: a far landmark is one picture`);
    sets.set(name, { ...s, pieces });
  }
  for (const [place, set] of [...Object.entries(j.zones), ...Object.entries(j.instances)]) if (!sets.has(set)) throw new Error(`flora info ${place}: no set ${set}`);
  floraZones = new Map(Object.entries(j.zones));
  floraInstances = new Map(Object.entries(j.instances));
  floraSets = sets;
}

/** The pieces of a zone's scene (`zone:12`) or of an instance's fights (`raid:309`). Throws when the info was not loaded or the place has no set. */
export function floraOf(scene: string): FloraSetInfo {
  if (!floraSets.size) throw new Error('no flora info registered (initFloraInfo)');
  const set = floraZones.get(scene) ?? floraInstances.get(scene);
  const s = set && floraSets.get(set);
  if (!s) throw new Error(`no flora set for the scene ${scene} (tools/bake-models/flora.json, then npm run bake:models -- --flora)`);
  return s;
}

/** The zones' sets and every set, by name (the tests). */
export const floraZonesInfo = (): ReadonlyMap<string, string> => floraZones;
export const floraInstancesInfo = (): ReadonlyMap<string, string> => floraInstances;
export const floraSetsInfo = (): ReadonlyMap<string, FloraSetInfo> => floraSets;
