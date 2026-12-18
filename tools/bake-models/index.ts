import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { PNG } from 'pngjs';
import { createServer } from 'vite';
import { creatureLooks } from '../../src/content/displays.ts';
import { loadContent } from '../lib/content.ts';
import { encodeIndexed, quantize } from '../lib/png-indexed.ts';
import { pixelize } from '../lib/pixelize.ts';
import {
  findClip, gltfIn, heldOf, heroModel, HERO_ROWS, isHeld, itemDir, itemsOf, listModels, lookCounts, modelByName, modelFile, modelPoints, MONSTER_ROWS, NODE_ROWS, NPC_ROWS, OBJECT_ROWS, PICK, pointsOf, POSES,
  readGltf, seatOf, SHEETS_DIR, steedRows, type Gltf, type Model, type Row,
} from './models.ts';
import type { GlueJob, HeldJob, RiderJob, StillJob, StillShot } from './page.ts';
import { downscaleTile, floorColorsOf, floraEntries, floraSetNames, floraTextureDir, floraTextures, packAtlas, reduceColors, variantsOf, writeFloraInfo, type FloraEntry, type FloraFloor, type FloraTilePart, type FloraVariantDef } from './flora.ts';
import { GLUE_H, GLUE_W, glueEntries, glueInfoOf, writeGlueInfo, type GlueEntry } from './glues.ts';
import { scaleMarks, townEntries, writeTownInfo, type TownEntry } from './town.ts';
import { scaleTransportMarks, transportEntries, writeTransportsInfo, type TransportEntry } from './transports.ts';

/*
 * `npm run bake:models`: bakes the WoW client's 3D models (the glTF wow.export wrote in local/client/, see export.ts) into
 * the pixel sheets the game draws (src/assets/sheets/, committed, indexed PNGs): `heroes/<race>.<Class>.<g>.png` for the
 * 80 heroes of heroes.json and `monsters/<displayId>.png` for every creature display of src/content/world.json (its
 * size times the display's CreatureModelScale). A sheet is 4 columns wide, a row per pose (15 for a hero, 5 for a
 * monster); its cell (48 to 192 px) is the smallest that holds every frame, the feet at (cell / 2, cell - 3). three.js
 * lives in page.ts, run by a headless Chromium on a local Vite server; the game never sees it. The render is 8× the
 * frame, and one pixelize() of the whole sheet averages each 8×8 block into a pixel with one palette for all the frames.
 * `Baker` is the reusable part (the workshop's API keeps one up).
 *
 * Steeds and riders (`steeds/<displayId>.png`, `riders/<hero>.<displayId>.png`): a race's mount or a flight master's
 * flyer alone, standing and moving, and each hero on them, posed in its `Mount` clip at the mount's seat (page.ts).
 *
 * Game objects (`objects/<displayId>.png`, base.json's `objectDisplays`: the road chest): the client's model of a
 * GameObjectDisplayInfo, a row per state (`closed`, `open` over four frames, `opened`), standing on its origin.
 *
 * Game people (`npcs/<role>.<race>.<g>.png`, `npcs/questGiver.<n>.<race>.<g>.png`: src/assets/npc-sheets.ts, the looks of
 * npcs.json): the heroes' layout and clips, their timing under `npcs/<key>`.
 *
 * Town pieces (`town/<style>.<piece>.png` and town.json beside the sheets, `--town [--only <style>.<piece>]`): a building of the
 * client (a WMO with its doodads) or a prop, exported by `bake:export -- --town`, as one still at true scale (page.ts bakeStill).
 *
 * Glue scenes (`glues/<scene>.png` and glues.json, `--glues [--marks] [--only <scene>]`, `--marks`: only glues.json's marks and hero point from the config, no render): the login screen's and the character select's 3D backdrops (M2s of the
 * client), exported by `bake:export -- --glues`, each as a 320x200 still through a hand-set perspective camera (page.ts bakeGlue).
 *
 * Flora (`flora/<set>.png` and flora.json, `--flora [--only <set>]`): the zones' trees, bushes, rocks and grass (M2 doodads of the
 * client), exported by `bake:export -- --flora`, each at several yaws and sizes as a side-on still fitted to its height (page.ts bakeStill `fit`),
 * a set's stills packed in one atlas; an outdoor instance's `far` landmark is a WMO with its doodads, one still, like a Town building.
 *
 * Flags: `--only <name>` (a hero, `monster.<key>`, a look key `<display>[.<mh>.<oh>]` or a display id, `steed.<id>`, `rider.<hero>.<id>`, `object.<id>`, `node.<id>`, `npc.<key>`), `--heroes` /
 * `--monsters` / `--steeds` / `--riders` / `--objects` / `--nodes` / `--npcs` (one kind), `--count` (the looks the world names against the sheets on disk, then exit), `--prune` (delete the monster sheets no look names, and their timing), `--timing` (only the rows' timing of the sheets there, from the
 * bake logs' fit, no render), `--missing`
 * (only the sheets not written yet), `--list`
 * (what each glTF holds), and the look: `--yaw`, `--pitch`, `--light flat|lit`, `--colors`, `--dither none|bayer2`,
 * `--scale`, `--no-weapons`, `--raw`.
 */

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const RAW_DIR = join(ROOT, 'local/bake');

/* ---------- the sheets' layout ---------- */

const COLS = 4;
/** The cells a sheet can have; the feet sit `FEET` pixels above the bottom edge, in the middle. */
const CELLS = [48, 64, 96, 128, 192];
const FEET = 3;
const SS = 8;
const OUTLINE = [16, 12, 18] as const;

/* ---------- options ---------- */

export interface BakeOptions {
  // A three-quarter view (the camera 35° toward the model's face) reads better than the bare profile.
  yaw: number;
  pitch: number;
  light: 'flat' | 'lit';
  colors: number;
  dither: 'none' | 'bayer2';
  /** Pixels per world unit (12 makes a human male ≈ 25 px tall). */
  scale: number;
  /** The items in hand (each hung at its attachment bone by page.ts); false bakes the body alone. */
  weapons: boolean;
  /** Writes the 8× atlas before the pixelizer, to look at a pose in full (local/bake/<out>.raw.png). */
  raw: boolean;
}
export const DEFAULTS: BakeOptions = { yaw: 35, pitch: 10, light: 'flat', colors: 24, dither: 'none', scale: 12, weapons: true, raw: false };

function cliOptions(argv: string[]): BakeOptions {
  const opt = (name: string, def: string) => {
    const i = argv.indexOf(`--${name}`);
    return i >= 0 && argv[i + 1] !== undefined ? argv[i + 1] : def;
  };
  const num = (name: string, def: number) => {
    const v = Number(opt(name, String(def)));
    if (!Number.isFinite(v)) throw new Error(`--${name} must be a number`);
    return v;
  };
  const o: BakeOptions = {
    yaw: num('yaw', DEFAULTS.yaw),
    pitch: num('pitch', DEFAULTS.pitch),
    light: opt('light', DEFAULTS.light) as BakeOptions['light'],
    colors: num('colors', DEFAULTS.colors),
    dither: opt('dither', DEFAULTS.dither) as BakeOptions['dither'],
    scale: num('scale', DEFAULTS.scale),
    weapons: !argv.includes('--no-weapons'),
    raw: argv.includes('--raw'),
  };
  if (o.light !== 'flat' && o.light !== 'lit') throw new Error('--light is flat or lit');
  if (o.dither !== 'none' && o.dither !== 'bayer2') throw new Error('--dither is none or bayer2');
  return o;
}

/** The image's file (wow.export writes Windows separators in the URIs). */
const imagePath = (gltfPath: string, uri: string) => resolve(dirname(gltfPath), decodeURIComponent(uri).replaceAll('\\', '/'));

/** The images the shown meshes use (the hidden item nodes aside). */
function visibleImages(g: Gltf, withItems: boolean): string[] {
  const out = new Set<string>();
  for (const n of g.nodes) {
    if (n.mesh === undefined || (!withItems && isHeld(n.name ?? ''))) continue;
    for (const p of g.meshes[n.mesh].primitives) {
      const tex = g.materials?.[p.material ?? -1]?.pbrMetallicRoughness?.baseColorTexture?.index;
      const uri = tex === undefined ? undefined : g.images?.[g.textures![tex].source]?.uri;
      if (uri) out.add(uri);
    }
  }
  return [...out];
}

function bounds(g: Gltf): string {
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (const m of g.meshes) {
    for (const p of m.primitives) {
      const a = g.accessors[p.attributes.POSITION];
      for (let k = 0; k < 3; k++) {
        lo[k] = Math.min(lo[k], a.min?.[k] ?? Infinity);
        hi[k] = Math.max(hi[k], a.max?.[k] ?? -Infinity);
      }
    }
  }
  return ['x', 'y', 'z'].map((c, k) => `${c}[${lo[k].toFixed(2)}, ${hi[k].toFixed(2)}]`).join(' ');
}

function list(models: Model[], weapons: boolean): void {
  for (const m of models) {
    const path = gltfIn(m.dir);
    console.log(`\n${m.out}  (${m.dir})`);
    if (!path) {
      console.log('  missing file');
      continue;
    }
    const g = readGltf(path);
    console.log(`  bounds ${bounds(g)}`);
    console.log('  images (* = used by a shown mesh):');
    const shown = new Set(visibleImages(g, weapons));
    for (const im of g.images ?? []) {
      if (im.uri) console.log(`    ${shown.has(im.uri) ? '*' : ' '} ${im.uri}  ${existsSync(imagePath(path, im.uri)) ? 'ok' : 'MISSING'}`);
    }
    console.log(`  ${g.animations.length} clips: ${g.animations.map((a) => a.name).join(', ')}`);
  }
}

/* ---------- baking ---------- */

type Frame = { clip: string; t: number; lift?: number; pick?: boolean; away?: boolean };
function framesOf(g: Gltf, rows: Row[]): Frame[] {
  const frames: Frame[] = [];
  for (const r of rows) {
    const clip = r.clips.map((c) => findClip(g, c)).find((c) => c !== undefined);
    if (!clip) throw new Error(`pose ${r.label}: no clip ${r.clips.join(' / ')}`);
    for (const t of r.ts) frames.push(r.pick ? { clip, t, pick: true } : r.away ? { clip, t, away: true } : { clip, t });
  }
  return frames;
}

/** Every transparent pixel 4-adjacent to an opaque one, cell by cell (never across a border), becomes the outline. */
function outline(px: Uint8Array, w: number, h: number, cell: number, cellH = cell): void {
  const opaque = (x: number, y: number) => px[(y * w + x) * 4 + 3] > 0;
  const mark: number[] = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (opaque(x, y)) continue;
      const cx = x % cell;
      const cy = y % cellH;
      if ((cx > 0 && opaque(x - 1, y)) || (cx < cell - 1 && opaque(x + 1, y)) || (cy > 0 && opaque(x, y - 1)) || (cy < cellH - 1 && opaque(x, y + 1))) mark.push((y * w + x) * 4);
    }
  }
  for (const i of mark) px.set([...OUTLINE, 255], i);
}

/** The game's ghost tint (`tinted` in src/render/sheet.ts), applied to the ghost row. */
function tintGhost(px: Uint8Array, w: number, row: number, cell: number): void {
  for (let y = row * cell; y < (row + 1) * cell; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (!px[i + 3]) continue;
      if (px[i] === OUTLINE[0] && px[i + 1] === OUTLINE[1] && px[i + 2] === OUTLINE[2]) {
        px.set([28, 42, 72], i);
        continue;
      }
      const l = (0.3 * px[i] + 0.59 * px[i + 1] + 0.11 * px[i + 2]) / 255;
      px.set([110 + l * 130, 140 + l * 105, 190 + l * 65].map(Math.round), i);
    }
  }
}

type BakePage = { evaluate: (f: (j: unknown) => unknown, j: unknown) => Promise<unknown> };
const runPage = async (page: BakePage, job: unknown) =>
  (await page.evaluate((j) => (window as unknown as { bake: (j: unknown) => Promise<unknown[]> }).bake(j), job)) as Array<string | number[]>;

/**
 * The smallest cell that holds every frame with the feet at (cell / 2, cell - FEET), an outline pixel around included:
 * the frames rendered once in the largest cell and their opaque bounds read, so it takes nothing from the look. A model
 * too big even for the largest cell (a dragon) is scaled down to fit it exactly: its extent around the feet grows with
 * the scale, so it is measured once more at a scale where nothing is clipped and the fitting scale computed from it.
 */
async function pickCell(base: { scale: number }, page: BakePage): Promise<{ cell: number; scale: number }> {
  const big = CELLS[CELLS.length - 1];
  const fx = (big / 2) * SS;
  const fy = (big - FEET) * SS;
  /** The half width and the height above the feet every frame needs, in px, and whether the largest cell clipped it. */
  const extent = async (scale: number) => {
    const bounds = (await runPage(page, { ...base, scale, size: big, ax: big / 2, ay: big - FEET, ss: SS, measure: true })) as number[][];
    let half = 0;
    let up = 0;
    let clipped = false;
    for (const [x0, y0, x1] of bounds) {
      if (x1 < 0) continue;
      clipped ||= x0 <= 0 || y0 <= 0 || x1 >= big * SS - 1;
      half = Math.max(half, (fx - x0) / SS + 1, (x1 + 1 - fx) / SS + 1);
      up = Math.max(up, (fy - y0) / SS + 1);
    }
    return { half, up, clipped };
  };
  const fits = (half: number, up: number) => CELLS.find((c) => c / 2 >= Math.ceil(half) && c - FEET >= Math.ceil(up));
  let e = await extent(base.scale);
  const cell = !e.clipped && fits(e.half, e.up);
  if (cell) return { cell, scale: base.scale };
  // Too big: shrink until nothing clips, then scale back up to just fill the largest cell.
  let probe = base.scale;
  for (let tries = 0; e.clipped && tries < 12; tries++) e = await extent((probe /= 2));
  if (e.clipped) throw new Error(`the model does not fit even a ${big} px cell at a tiny scale`);
  const scale = probe * Math.min((big / 2 - 1) / e.half, (big - FEET - 1) / e.up);
  return { cell: big, scale: Math.min(scale, base.scale) };
}

/**
 * A flyer's flight hangs below its origin (WoW's Fly clip carries the body around it, wings and legs under the feet
 * line): the `move` row's frames are raised together by their lowest point under that line, so the cell keeps them,
 * while the perched ones stand on their feet. The game sees the beast hop up as it takes off.
 */
async function liftFlight(job: { frames: Frame[]; scale: number }, rows: Row[], page: BakePage): Promise<void> {
  // Measured with the feet in the middle of the largest cell, so what hangs below them is seen.
  const big = CELLS[CELLS.length - 1];
  const fy = (big / 2) * SS;
  const bounds = (await runPage(page, { ...job, size: big, ax: big / 2, ay: big / 2, ss: SS, measure: true })) as number[][];
  let first = 0;
  for (const r of rows) {
    if (r.label === 'move') {
      const dip = Math.max(0, ...bounds.slice(first, first + r.ts.length).map(([, , , y1]) => (y1 + 1 - fy) / SS));
      for (let i = first; i < first + r.ts.length; i++) job.frames[i].lift = dip / job.scale;
    }
    first += r.ts.length;
  }
}

/* ---------- the fall ---------- */

/** Each model's drop, from and to, as fractions of its Death clip (`landFall`): what `--timing` needs to time its row again. */
const FALLS_FILE = join(RAW_DIR, 'falls.json');
/** How many points of the Death clip are measured, and the shortest drop taken (a topple over in a flash still shows). */
const FALL_PROBES = 20;
const MIN_DROP = 0.15;
const isFall = (r: Row, clip: string) => (r.label === 'dead' || r.label === 'lying') && /^Death \(/.test(clip);

/** A fall's row over its drop [from, to]: three evenly spaced frames of it (its timing is the clip's pace at that step), then the clip's end. */
const fallTs = ([from, to]: readonly number[]): number[] => [1, 2, 3].map((i) => from + ((to - from) * i) / 4).concat(1);

/** The rows with the fall's taken where the model `out` was measured to land (falls.json); null when it was never measured. */
function landedRows(out: string, rows: Row[], frames: Frame[]): Row[] | null {
  const falls: Record<string, number[]> = existsSync(FALLS_FILE) ? JSON.parse(readFileSync(FALLS_FILE, 'utf8')) : {};
  let first = 0;
  let missing = false;
  const res = rows.map((r) => {
    const clip = frames[first].clip;
    first += r.ts.length;
    if (!isFall(r, clip)) return r;
    if (falls[out] === undefined) missing = true;
    return { ...r, ts: fallTs(falls[out] ?? [0, 1]) };
  });
  return missing ? null : res;
}

/**
 * WoW's Death clips stagger a while, then drop anywhere from a quarter to three quarters of their length, and lie still:
 * a fixed sampling shows one creature already down and another still standing. The fall's row (`dead`, a character's
 * `lying`) is measured instead: the clip rendered at FALL_PROBES points and the body's height over its feet read at each.
 * It lands at the first point from which it stays within a fifth of the drop above its final height, and the drop starts
 * at the last point before that where it stood within a fifth of the drop below its highest (at least MIN_DROP of the
 * clip). The row's frames are `fallTs` of the drop (`job.frames` set in place), kept in local/bake/falls.json. Returns the
 * rows with that row's ts.
 */
async function landFall(out: string, job: { frames: Frame[] }, rows: Row[], page: BakePage): Promise<Row[]> {
  const big = CELLS[CELLS.length - 1];
  const fy = (big - FEET) * SS;
  let first = 0;
  const res: Row[] = [];
  for (const r of rows) {
    const clip = job.frames[first].clip;
    if (!isFall(r, clip)) {
      res.push(r);
      first += r.ts.length;
      continue;
    }
    if (r.ts.length !== 4) throw new Error(`${out}: the ${r.label} row has ${r.ts.length} frames, the fall takes 4`);
    const probes = Array.from({ length: FALL_PROBES }, (_, i) => (i + 1) / FALL_PROBES);
    const bounds = (await runPage(page, { ...job, frames: probes.map((t) => ({ clip, t })), size: big, ax: big / 2, ay: big - FEET, ss: SS, measure: true })) as number[][];
    const h = bounds.map(([, y0, x1]) => (x1 < 0 ? 0 : fy - y0));
    const end = h[h.length - 1];
    const top = Math.max(...h);
    let k = h.length - 1;
    while (k > 0 && h[k - 1] <= end + (top - end) / 5) k--;
    let s = k;
    while (s > 0 && h[s] < top - (top - end) / 5) s--;
    const to = probes[k];
    const from = Math.max(0, Math.min(h[s] < top - (top - end) / 5 ? 0 : probes[s], to - MIN_DROP));
    const ts = fallTs([from, to]);
    ts.forEach((t, i) => (job.frames[first + i] = { ...job.frames[first + i], t }));
    res.push({ ...r, ts });
    first += r.ts.length;
    const falls: Record<string, number[]> = existsSync(FALLS_FILE) ? JSON.parse(readFileSync(FALLS_FILE, 'utf8')) : {};
    falls[out] = [from, to];
    writeFileSync(FALLS_FILE, JSON.stringify(falls));
  }
  return res;
}

/** A sheet's rows and the frames they take from the glTF (a hero with a bow stands « en garde » in WoW's own stance). */
function rowsAndFrames(m: Model, g: Gltf, weapons: boolean): { rows: Row[]; frames: Frame[]; items: ReturnType<typeof itemsOf> } {
  const rows = m.kind === 'hero' ? HERO_ROWS : m.kind === 'npc' ? NPC_ROWS : m.kind === 'monster' ? MONSTER_ROWS : m.kind === 'object' ? OBJECT_ROWS : m.kind === 'node' ? NODE_ROWS : steedRows(!!m.flyer);
  const items = Object.fromEntries(Object.entries(itemsOf(m, g)).filter(([prefix]) => weapons || !isHeld(prefix)));
  const bow = Object.values(items).some((i) => i.turn);
  const frames = framesOf(g, bow ? rows.map((r) => (r.label === 'ready' ? { ...r, clips: ['ReadyBow', ...r.clips] } : r)) : rows);
  return { rows, frames, items };
}

/* ---------- timing ---------- */

const TIMING_FILE = join(SHEETS_DIR, 'timing.json');
const SEQUENCES_FILE = join(ROOT, 'local/bake/sequences.json');
type Sequence = { id: number; variation: number; duration: number; movespeed: number };
let sequencesNow: Record<string, Sequence[]> | undefined;

/**
 * Each row's `[ms a frame, px of ground a frame]`: the clip's own duration and speed in the client (its M2 sequence,
 * which the glTF drops: local/bake/sequences.json, read through wow.export by `bake:export -- --sequences`) at the
 * sheet's pixels per model unit. The game plays a row at that pace, and a moving one by the ground covered.
 */
function timingOf(m: Model, rows: Row[], frames: Frame[], pxPerUnit: number): Array<[number, number]> {
  sequencesNow ??= existsSync(SEQUENCES_FILE) ? JSON.parse(readFileSync(SEQUENCES_FILE, 'utf8')) : {};
  const seqs = sequencesNow![modelFile(m)];
  if (!seqs) throw new Error(`${m.out}: model ${modelFile(m)} has no sequences in local/bake/sequences.json (npm run bake:export -- --sequences)`);
  let i = 0;
  return rows.map((r) => {
    const clip = frames[i].clip;
    i += r.ts.length;
    const id = Number(/\(ID (\d+) variation/.exec(clip)?.[1]);
    const s = seqs.find((q) => q.id === id && q.variation === 0);
    if (!s) throw new Error(`${m.out}: no sequence ${id} (${clip}) in its model`);
    const step = r.ts.length > 1 ? r.ts[1] - r.ts[0] : 1;
    return [Math.round(s.duration * step), Math.round(s.movespeed * (s.duration / 1000) * step * pxPerUnit * 100) / 100];
  });
}

/** Writes a sheet's timing into the committed src/assets/sheets/timing.json, an entry a line by sheet. */
function writeTiming(entries: Record<string, Array<[number, number]>>): void {
  const all: Record<string, Array<[number, number]>> = existsSync(TIMING_FILE) ? JSON.parse(readFileSync(TIMING_FILE, 'utf8')) : {};
  Object.assign(all, entries);
  const keys = Object.keys(all).sort();
  writeFileSync(TIMING_FILE, `{\n${keys.map((k) => `${JSON.stringify(k)}:${JSON.stringify(all[k])}`).join(',\n')}\n}\n`);
}

/**
 * The timing of sheets already baked, without baking them again: their pixels per unit are the bake's scale, times the
 * fit a too-big model got (« scaled to N% » in the bake's logs, local/bake/*.log).
 */
function timingFromLogs(models: Model[], o: BakeOptions): void {
  const fit = new Map<string, number>();
  if (existsSync(RAW_DIR)) {
    for (const f of readdirSync(RAW_DIR).filter((n) => n.endsWith('.log'))) {
      for (const [, out, pct] of readFileSync(join(RAW_DIR, f), 'utf8').matchAll(/^(\S+): \d+ frames, \d+x\d+ \(cell \d+(?:, scaled to (\d+)%)?\)/gm)) fit.set(out, pct ? Number(pct) / 100 : 1);
    }
  }
  const entries: Record<string, Array<[number, number]>> = {};
  for (const m of models) {
    const path = gltfIn(m.dir);
    if (!path || !existsSync(join(SHEETS_DIR, m.sheet))) continue;
    const { rows: fixed, frames } = rowsAndFrames(m, readGltf(path), o.weapons);
    // A fall's row is timed at the step of its landing (landFall): a model never measured is baked again first.
    const rows = landedRows(m.out, fixed, frames);
    if (!rows) throw new Error(`${m.out}: its fall was never measured (local/bake/falls.json): npm run bake:models -- --only ${m.out}`);
    entries[m.sheet.replace(/\.png$/, '')] = timingOf(m, rows, frames, o.scale * m.scale * (fit.get(m.out) ?? 1) * (m.modelScale ?? 1));
  }
  writeTiming(entries);
  console.log(`timing of ${Object.keys(entries).length} sheets written to src/assets/sheets/timing.json`);
}

async function bakeModel(m: Model, o: BakeOptions, page: BakePage, base: string): Promise<boolean> {
  const { yaw, pitch, light, colors, dither, weapons, raw } = o;
  const scale = o.scale * m.scale;
  const path = gltfIn(m.dir);
  if (!path) {
    console.log(`${m.out}: no export in ${m.dir}, npm run bake:export`);
    return false;
  }
  const g = readGltf(path);
  for (const uri of visibleImages(g, weapons)) {
    if (!existsSync(imagePath(path, uri))) {
      console.log(`${m.out}: missing texture ${uri}, re-export it from wow.export with textures`);
      return false;
    }
  }
  const { rows: fixed, frames, items } = rowsAndFrames(m, g, weapons);
  let rider: RiderJob | undefined;
  if (m.kind === 'rider') {
    const hero = heroModel(m.rider!);
    const rpath = gltfIn(hero.dir);
    if (!rpath) {
      console.log(`${m.out}: no export of ${m.rider} in ${hero.dir}, npm run bake:export -- --only ${m.rider}`);
      return false;
    }
    const rg = readGltf(rpath);
    const clip = findClip(rg, 'Mount');
    if (!clip) throw new Error(`${m.rider}: no Mount clip to ride with`);
    // On a mount the hero's weapons are sheathed: the held items are left out, the rest worn.
    const ritems = Object.fromEntries(Object.entries(itemsOf(hero, rg)).filter(([prefix]) => !isHeld(prefix)));
    rider = { url: `${base}/@fs/${rpath.replaceAll('\\', '/')}`, clip, items: ritems, seat: seatOf(m.dir), scale: m.riderScale };
  }
  // A plain creature's weapons (models.ts heldOf), each at its attachment point: one the client has no model for, or the
  // creature's model no attachment for, shows nothing, as in the client.
  const held: HeldJob[] = [];
  for (const w of weapons ? await heldOf(m) : []) {
    const file = join(itemDir(w.item), 'item.json');
    if (!existsSync(file)) {
      console.log(`${m.out}: item ${w.item} not exported, npm run bake:export -- --only ${m.display}`);
      return false;
    }
    const { gltf } = JSON.parse(readFileSync(file, 'utf8')) as { gltf: string | null };
    if (!gltf) continue;
    const point = pointsOf(m.dir)[w.attachment];
    if (!point) {
      console.log(`${m.out}: the model has no attachment ${w.attachment}, item ${w.item} left out`);
      continue;
    }
    const ipath = join(itemDir(w.item), gltf);
    for (const uri of visibleImages(readGltf(ipath), true)) {
      if (!existsSync(imagePath(ipath, uri))) {
        console.log(`${m.out}: item ${w.item} misses texture ${uri}, npm run bake:export -- --only ${m.display} --force`);
        return false;
      }
    }
    held.push({ url: `${base}/@fs/${ipath.replaceAll('\\', '/')}`, point, hand: w.attachment === 2 ? 'L' : 'R' });
  }
  // The mining pick (the `mine` row's frames), at the model's SpellRightHand, else its right hand.
  let pick: { url: string; point: RiderJob['seat'] } | undefined;
  if (frames.some((f) => f.pick)) {
    const ppath = gltfIn(PICK.dir);
    if (!ppath) {
      console.log(`${m.out}: no export of the mining pick in ${PICK.dir}, npm run bake:export -- --pick`);
      return false;
    }
    for (const uri of visibleImages(readGltf(ppath), true)) {
      if (!existsSync(imagePath(ppath, uri))) {
        console.log(`${m.out}: the mining pick misses texture ${uri}, npm run bake:export -- --pick`);
        return false;
      }
    }
    const points = modelPoints(modelFile(m));
    const point = points[String(PICK.attachment)] ?? points['1'];
    if (!point) throw new Error(`${m.out}: the model has neither attachment ${PICK.attachment} nor 1 for the pick`);
    pick = { url: `${base}/@fs/${ppath.replaceAll('\\', '/')}`, point };
  }
  const job = { url: `${base}/@fs/${path.replaceAll('\\', '/')}`, frames, yaw, pitch, light, scale, weapons, items, held, modelScale: m.modelScale, rider, pick };
  if (m.flyer) await liftFlight(job, fixed, page);
  const rows = await landFall(m.out, job, fixed, page);
  const { cell: CELL, scale: fitted } = await pickCell(job, page);
  const shots = (await runPage(page, { ...job, scale: fitted, size: CELL, ax: CELL / 2, ay: CELL - FEET, ss: SS })) as string[];
  writeTiming({ [m.sheet.replace(/\.png$/, '')]: timingOf(m, rows, frames, fitted * (m.modelScale ?? 1)) });

  // The atlas at 8×: a row per pose, a column per frame, the unused cells left empty.
  const cell = CELL * SS;
  const aw = COLS * cell;
  const ah = rows.length * cell;
  const atlas = new Uint8Array(aw * ah * 4);
  let n = 0;
  rows.forEach((r, ry) => {
    r.ts.forEach((_, cx) => {
      const rgba = Buffer.from(shots[n++], 'base64');
      for (let y = 0; y < cell; y++) atlas.set(rgba.subarray(y * cell * 4, (y + 1) * cell * 4), ((ry * cell + y) * aw + cx * cell) * 4);
    });
  });
  if (raw) {
    const full = new PNG({ width: aw, height: ah });
    full.data.set(atlas);
    mkdirSync(RAW_DIR, { recursive: true });
    writeFileSync(join(RAW_DIR, `${m.out}.raw.png`), PNG.sync.write(full));
  }
  const w = COLS * CELL;
  const h = rows.length * CELL;
  const icon = pixelize({ width: aw, height: ah, data: atlas }, { size: w, height: h, crop: 0, transparent: true, colors, dither, saturation: 1.1, brightness: 1 });

  const px = new Uint8Array(w * h * 4);
  icon.bitmap.forEach((line, y) => {
    for (let x = 0; x < w; x++) {
      const c = line[x];
      if (c === '.') continue;
      const hex = icon.palette[c];
      px.set([parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16), 255], (y * w + x) * 4);
    }
  });
  outline(px, w, h, CELL);
  if (m.kind === 'hero' || m.kind === 'npc') tintGhost(px, w, POSES.indexOf('ghost'), CELL);

  const indexed = quantize(px, w, h);
  const file = join(SHEETS_DIR, m.sheet);
  mkdirSync(dirname(file), { recursive: true });
  const bytes = encodeIndexed(indexed);
  writeFileSync(file, bytes);

  // The report: the idle frame's height, the frames that touch their cell's edge, the colours.
  const bbox = (cx: number, ry: number) => {
    let [x0, y0, x1, y1] = [CELL, CELL, -1, -1];
    for (let y = 0; y < CELL; y++) {
      for (let x = 0; x < CELL; x++) {
        if (px[((ry * CELL + y) * w + cx * CELL + x) * 4 + 3]) [x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x), Math.max(y1, y)];
      }
    }
    return { x0, y0, x1, y1 };
  };
  const idle = bbox(0, 0);
  const over: string[] = [];
  rows.forEach((r, ry) =>
    r.ts.forEach((_, cx) => {
      const b = bbox(cx, ry);
      if (b.x1 < 0) over.push(`${r.label} ${cx + 1} (empty)`);
      else if (b.x0 === 0 || b.y0 === 0 || b.x1 === CELL - 1 || b.y1 === CELL - 1) over.push(`${r.label} ${cx + 1}`);
    }),
  );
  console.log(`${m.out}: ${frames.length} frames, ${w}x${h} (cell ${CELL}${fitted < scale ? `, scaled to ${((fitted / scale) * 100).toFixed(0)}%` : ''}), ${(bytes.length / 1024).toFixed(1)} KB; idle ${idle.y1 - idle.y0 + 1} px tall (x ${idle.x0}-${idle.x1}, y ${idle.y0}-${idle.y1}); ${indexed.palette.length} colours; overflow: ${over.length ? over.join(', ') : 'none'}`);
  return true;
}

/**
 * `--swim` (#301): the `swim` row of a hero's sheet baked alone and appended under the sheet's existing rows, which are kept to the pixel
 * (the sheet's pixels read back, its rows copied, the palette of the file only extended: `quantize` numbers colours in order of first
 * appearance, and the new row is last). The frames are rendered at the cell and the scale of the existing sheet, as a hero's sheet is
 * (the `away` frames put the hero's own weapons away), a model that does not fit the sheet's cell is an error. The timing of the new
 * row is added to the sheet's entry of timing.json, the others untouched. False when the sheet or its export is missing.
 */
async function bakeSwim(m: Model, o: BakeOptions, page: BakePage, base: string): Promise<boolean> {
  const file = join(SHEETS_DIR, m.sheet);
  const path = gltfIn(m.dir);
  if (!existsSync(file) || !path) {
    console.log(`${m.out}: no ${existsSync(file) ? 'export in ' + m.dir : 'sheet ' + m.sheet}, bake it first`);
    return false;
  }
  const old = PNG.sync.read(readFileSync(file));
  const oldCell = old.width / COLS;
  const kept = POSES.length - 1;
  if (!CELLS.includes(oldCell) || (old.height !== kept * oldCell && old.height !== (kept + 1) * oldCell)) throw new Error(`${m.out}: the sheet is ${old.width}x${old.height}, not ${kept} or ${kept + 1} rows of a cell`);
  const g = readGltf(path);
  const { weapons } = o;
  for (const uri of visibleImages(g, weapons)) if (!existsSync(imagePath(path, uri))) throw new Error(`${m.out}: missing texture ${uri}`);
  const row = HERO_ROWS.find((r) => r.label === 'swim')!;
  const { items } = rowsAndFrames(m, g, weapons);
  const frames = framesOf(g, [row]);
  const scale = o.scale * m.scale;
  const job = { url: `${base}/@fs/${path.replaceAll('\\', '/')}`, frames, yaw: o.yaw, pitch: o.pitch, light: o.light, scale, weapons, items, held: [] as HeldJob[], modelScale: m.modelScale };
  const fit = await pickCell(job, page);
  if (fit.scale < scale) throw new Error(`${m.out}: the swim only fits a ${fit.cell} px cell at ${((fit.scale / scale) * 100).toFixed(0)}% of the sheet's scale`);
  // A swimmer wider than the sheet's cell (a tauren) takes the next one: the rows kept are set into the bigger cells as they are, the feet's
  // middle on the same spot (cell / 2, cell - FEET), so each frame's box and anchor (sheet.ts anchorOf) come out the same.
  const cell = Math.max(oldCell, fit.cell);
  const shots = (await runPage(page, { ...job, size: cell, ax: cell / 2, ay: cell - FEET, ss: SS })) as string[];
  const w = COLS * cell;
  const big = cell * SS;
  const atlas = new Uint8Array(w * SS * big * 4);
  shots.forEach((b64, cx) => {
    const rgba = Buffer.from(b64, 'base64');
    for (let y = 0; y < big; y++) atlas.set(rgba.subarray(y * big * 4, (y + 1) * big * 4), (y * w * SS + cx * big) * 4);
  });
  const icon = pixelize({ width: w * SS, height: big, data: atlas }, { size: w, height: cell, crop: 0, transparent: true, colors: o.colors, dither: o.dither, saturation: 1.1, brightness: 1 });
  const px = new Uint8Array(w * (kept + 1) * cell * 4);
  if (cell === oldCell) px.set(old.data.subarray(0, w * kept * cell * 4));
  else {
    const dx = (cell - oldCell) / 2;
    const dy = cell - oldCell;
    for (let ry = 0; ry < kept; ry++) {
      for (let cx = 0; cx < COLS; cx++) {
        for (let y = 0; y < oldCell; y++) {
          const from = ((ry * oldCell + y) * old.width + cx * oldCell) * 4;
          px.set(old.data.subarray(from, from + oldCell * 4), ((ry * cell + y + dy) * w + cx * cell + dx) * 4);
        }
      }
    }
  }
  const swim = new Uint8Array(w * cell * 4);
  icon.bitmap.forEach((line, y) => {
    for (let x = 0; x < w; x++) {
      const c = line[x];
      if (c === '.') continue;
      const hex = icon.palette[c];
      swim.set([parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16), 255], (y * w + x) * 4);
    }
  });
  outline(swim, w, cell, cell);
  px.set(swim, w * kept * cell * 4);
  const indexed = quantize(px, w, (kept + 1) * cell);
  const bytes = encodeIndexed(indexed);
  writeFileSync(file, bytes);
  // The timing: the sheet's own rows kept, the swim's clip pace added.
  const key = m.sheet.replace(/\.png$/, '');
  const all: Record<string, Array<[number, number]>> = JSON.parse(readFileSync(TIMING_FILE, 'utf8'));
  if (!all[key] || all[key].length < kept) throw new Error(`${m.out}: no timing of its ${kept} rows in timing.json`);
  writeTiming({ [key]: [...all[key].slice(0, kept), ...timingOf(m, [row], frames, scale * (m.modelScale ?? 1))] });
  let [x0, y0, x1, y1, over] = [cell, cell, -1, -1, 0];
  for (let cx = 0; cx < COLS; cx++) {
    let [a, b, c, d] = [cell, cell, -1, -1];
    for (let y = 0; y < cell; y++) for (let x = 0; x < cell; x++) if (swim[(y * w + cx * cell + x) * 4 + 3]) [a, b, c, d] = [Math.min(a, x), Math.min(b, y), Math.max(c, x), Math.max(d, y)];
    if (c < 0 || a === 0 || b === 0 || c === cell - 1 || d === cell - 1) over++;
    [x0, y0, x1, y1] = [Math.min(x0, a), Math.min(y0, b), Math.max(x1, c), Math.max(y1, d)];
  }
  console.log(`${m.out}: swim row added to ${m.sheet}: ${w}x${(kept + 1) * cell} (cell ${cell}${cell > oldCell ? `, was ${oldCell}` : ''}), ${(bytes.length / 1024).toFixed(1)} KB; the frames span x ${x0}-${x1}, y ${y0}-${y1}; ${indexed.palette.length} colours; overflow: ${over || 'none'}`);
  return true;
}

/* ---------- the Town's pieces ---------- */

/** The shades a Town piece keeps (a building has more to tell apart than a creature's 24). */
const TOWN_COLORS = 32;
/** A building is hundreds of pixels a side: 4 times supersampled keeps its render within the GPU's limits. */
const STILL_SS = 4;

/** A rendered still: its RGBA pixels with an outline pixel around them, its size (outline included) and the model's origin x in them. */
interface Still {
  w: number;
  h: number;
  ax: number;
  px: Uint8Array;
}

/**
 * Renders a still job (page.ts bakeStill) and pixelizes it into `colors` shades with an outline pixel around it, the
 * ground line on its lowest model row (the outline's row under it). `name` names its `--raw` dump in local/bake/.
 */
async function renderStill(job: StillJob, name: string, colors: number, o: BakeOptions, page: BakePage): Promise<Still> {
  const shot = (await page.evaluate((j) => (window as unknown as { bakeStill: (j: unknown) => Promise<unknown> }).bakeStill(j), job)) as StillShot;
  const rgba = Buffer.from(shot.rgba, 'base64');
  const { w, h } = shot;
  mkdirSync(RAW_DIR, { recursive: true });
  if (o.raw) {
    const full = new PNG({ width: w * STILL_SS, height: h * STILL_SS });
    full.data.set(rgba);
    writeFileSync(join(RAW_DIR, `${name}.raw.png`), PNG.sync.write(full));
  }
  const icon = pixelize({ width: w * STILL_SS, height: h * STILL_SS, data: rgba }, { size: w, height: h, crop: 0, transparent: true, colors, dither: o.dither, saturation: 1.2, brightness: 1.1 });
  // One transparent pixel around the picture, which the outline takes.
  const W = w + 2;
  const H = h + 2;
  const px = new Uint8Array(W * H * 4);
  icon.bitmap.forEach((line, y) => {
    for (let x = 0; x < w; x++) {
      const c = line[x];
      if (c === '.') continue;
      const hex = icon.palette[c];
      px.set([parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16), 255], ((y + 1) * W + x + 1) * 4);
    }
  });
  outline(px, W, H, W, H);
  return { w: W, h: H, ax: Math.round((shot.ax + 1) * 10) / 10, px };
}

/** A still into `src/assets/sheets/<sheet>` as an indexed PNG. Returns its size, origin x, bytes and colours. */
async function bakeStillPiece(job: StillJob, sheet: string, colors: number, o: BakeOptions, page: BakePage): Promise<{ w: number; h: number; ax: number; bytes: number; colors: number }> {
  const still = await renderStill(job, sheet.replace('/', '.').replace(/\.png$/, ''), colors, o, page);
  const indexed = quantize(still.px, still.w, still.h);
  const file = join(SHEETS_DIR, sheet);
  mkdirSync(dirname(file), { recursive: true });
  const bytes = encodeIndexed(indexed);
  writeFileSync(file, bytes);
  return { w: still.w, h: still.h, ax: still.ax, bytes: bytes.length, colors: indexed.palette.length };
}

/**
 * An exported model ready for a still: an M2's glTF under `dir`, or a WMO's (named in its wmo.json) with its doodads placed
 * where the WMO says (doodads.json; the particle emitters left out: the scenes play their own). Null when the export or one
 * of its textures is missing (reported, with `hint`, the command that exports it).
 */
function stillModel(key: string, dir: string, def: { wmo?: string; m2?: string; hide?: string[] }, base: string, hint: string): { url: string; doodads: StillJob['doodads'] } | null {
  const url = (path: string) => `${base}/@fs/${path.replaceAll('\\', '/')}`;
  const wmoFile = join(dir, 'wmo.json');
  const root = def.wmo ? (existsSync(wmoFile) ? join(dir, (JSON.parse(readFileSync(wmoFile, 'utf8')) as { gltf: string }).gltf) : undefined) : gltfIn(dir, `${basename(def.m2 ?? '', '.m2').toLowerCase()}.gltf`);
  if (!root || !existsSync(root)) {
    console.log(`${key}: no export in ${dir}, ${hint}`);
    return null;
  }
  const missing = new Set<string>();
  for (const uri of visibleImages(readGltf(root), true)) if (!existsSync(imagePath(root, uri))) missing.add(uri);
  if (missing.size) {
    console.log(`${key}: missing texture ${[...missing].join(', ')}, re-export it from wow.export`);
    return null;
  }
  const doodadsFile = join(dir, 'doodads.json');
  const placed: Array<{ file: string; position: number[]; rotation: number[]; scale: number }> = def.wmo && existsSync(doodadsFile) ? JSON.parse(readFileSync(doodadsFile, 'utf8')) : [];
  const doodads: StillJob['doodads'] = [];
  for (const d of placed) {
    // The client draws these as particles (the chimney's smoke is a flat sheet of mesh); the street plays its own.
    if (/particleemitters/.test(d.file)) continue;
    // A doodad the piece's `hide` names is left out too (the zeppelin's propeller: the scene spins its own picture).
    if (def.hide?.some((h) => d.file.includes(h))) continue;
    const path = join(dir, d.file);
    if (!existsSync(path)) {
      console.log(`${key}: doodad ${d.file} is not exported, left out`);
      continue;
    }
    doodads.push({ url: url(path), position: d.position as [number, number, number], rotation: d.rotation as [number, number, number, number], scale: d.scale });
  }
  return { url: url(root), doodads };
}

/**
 * A Town piece (town.json) into `src/assets/sheets/town/<style>.<piece>.png`: one still at the heroes' scale (times its `scale`: the config's building scale for a building and its signs) with an
 * outline pixel around it, the ground line on its lowest model row (the outline's row under it), and its size, origin x,
 * ground y and marks into src/assets/sheets/town.json. False when its export is missing (reported, not thrown).
 */
async function bakeTown(e: TownEntry, o: BakeOptions, page: BakePage, base: string): Promise<boolean> {
  const model = stillModel(e.key, e.dir, e.def, base, `npm run bake:export -- --town --only ${e.key}`);
  if (!model) return false;
  const { url, doodads } = model;
  const job: StillJob = { url, opaque: !!e.def.wmo, cut: e.def.wmo ? (e.def.cut ?? 0) : undefined, hide: e.def.hide, doodads, yaw: e.def.yaw, pitch: e.def.pitch, scale: o.scale * e.scale, ss: STILL_SS };
  const still = await bakeStillPiece(job, e.sheet, TOWN_COLORS, o, page);
  writeTownInfo({ [e.key]: { w: still.w, h: still.h, ax: still.ax, ground: still.h - 2, marks: scaleMarks(e.def.marks, e.def.scale ?? 1) } });
  console.log(`${e.key}: ${still.w}x${still.h} ${doodads.length} doodads, ${(still.bytes / 1024).toFixed(1)} KB; ${still.colors} colours -> ${e.sheet}`);
  return true;
}

/**
 * A transport's model (transports.json) into `src/assets/sheets/transports/<displayId>.png`: one side-on still at the heroes' scale (times its `scale`,
 * 1 when left out: a boat is as long as its crossing's 504-px scene, see docs/content/baked-sheets.md), an outline pixel around it, the ground
 * line on its lowest model row; its size, origin x, ground y, length in yards and marks into src/assets/sheets/transports.json.
 */
async function bakeTransport(e: TransportEntry, o: BakeOptions, page: BakePage, base: string): Promise<boolean> {
  const model = stillModel(e.key, e.dir, e.def, base, `npm run bake:export -- --transports --only ${e.display}`);
  if (!model) return false;
  const { url, doodads } = model;
  const scale = o.scale * (e.def.scale ?? 1);
  const job: StillJob = { url, opaque: !!e.def.wmo, cut: e.def.wmo ? (e.def.cut ?? 0) : undefined, top: e.def.top, near: e.def.near, hide: e.def.hide, keyed: e.def.keyed, doodads, yaw: e.def.yaw, pitch: e.def.pitch, scale, ss: STILL_SS };
  const still = await bakeStillPiece(job, e.sheet, TOWN_COLORS, o, page);
  const yards = Math.round(((still.w - 2) / scale) * 10) / 10;
  writeTransportsInfo({ [e.display]: { w: still.w, h: still.h, ax: still.ax, ground: still.h - 2, yards, marks: scaleTransportMarks(e.def.marks, e.def.scale ?? 1) } });
  console.log(`${e.key}: ${still.w}x${still.h} (${yards} yards long at ${Math.round(scale * 100) / 100} px a yard) ${doodads.length} doodads, ${(still.bytes / 1024).toFixed(1)} KB; ${still.colors} colours -> ${e.sheet}`);
  return true;
}

/* ---------- the glue scenes ---------- */

/** The supersampling of a glue scene: the render is 4 times the 320x200 picture, whose 4x4 blocks pixelize() averages. */
const GLUE_SS = 4;
/** The shades a glue scene keeps (the palette holds 62). */
const GLUE_COLORS = 56;

/**
 * A glue scene (glues.json) into `src/assets/sheets/glues/<scene>.png`: its M2 seen through the scene's hand-set perspective camera as a
 * 320x200 still (no outline, a backdrop), indexed through pixelize(), and its size, marks and hero's foot point into
 * src/assets/sheets/glues.json. False when its export is missing (reported, not thrown).
 */
async function bakeGlue(e: GlueEntry, o: BakeOptions, page: BakePage, base: string): Promise<boolean> {
  const root = gltfIn(e.dir, `${basename(e.def.m2, '.m2').toLowerCase()}.gltf`);
  if (!root || !existsSync(root)) {
    console.log(`${e.scene}: no export in ${e.dir}, npm run bake:export -- --glues --only ${e.scene}`);
    return false;
  }
  const missing = visibleImages(readGltf(root), true).filter((uri) => !existsSync(imagePath(root, uri)));
  if (missing.length) {
    console.log(`${e.scene}: missing texture ${missing.join(', ')}, re-export it from wow.export`);
    return false;
  }
  // How the client blends each material (the export's batches.json: a submesh's texture, its material's blending mode and flags).
  const blends: GlueJob['blends'] = {};
  const batchFile = join(e.dir, 'batches.json');
  if (existsSync(batchFile)) {
    (JSON.parse(readFileSync(batchFile, 'utf8')) as Array<{ blend: number; flags: number; texture: string | null } | null>).forEach((b, order) => {
      if (b?.texture) blends[basename(b.texture).replace(/\.[^.]+$/, '').toLowerCase()] ??= { blend: b.blend, flags: b.flags, order };
    });
  } else console.log(`${e.scene}: no batches.json, re-export it (npm run bake:export -- --glues --only ${e.scene}): every material is drawn opaque`);
  const job: GlueJob = { blends, url: `${base}/@fs/${root.replaceAll('\\', '/')}`, camera: e.def.camera, w: GLUE_W, h: GLUE_H, ss: GLUE_SS, clip: e.def.clip, time: e.def.time, hide: e.def.hide, back: e.def.back, background: e.def.background };
  const shot = (await page.evaluate((j) => (window as unknown as { bakeGlue: (j: unknown) => Promise<{ rgba: string }> }).bakeGlue(j), job)) as { rgba: string };
  const rgba = Buffer.from(shot.rgba, 'base64');
  mkdirSync(RAW_DIR, { recursive: true });
  if (o.raw) {
    const full = new PNG({ width: GLUE_W * GLUE_SS, height: GLUE_H * GLUE_SS });
    full.data.set(rgba);
    writeFileSync(join(RAW_DIR, `glues.${e.scene}.raw.png`), PNG.sync.write(full));
  }
  const img = pixelize({ width: GLUE_W * GLUE_SS, height: GLUE_H * GLUE_SS, data: rgba }, { size: GLUE_W, height: GLUE_H, crop: 0, transparent: !e.def.background, colors: e.def.colors ?? GLUE_COLORS, dither: o.dither, saturation: 1.15, brightness: 1.05, opaque: 0.5 });
  const px = new Uint8Array(GLUE_W * GLUE_H * 4);
  img.bitmap.forEach((line, y) => {
    for (let x = 0; x < GLUE_W; x++) {
      const c = line[x];
      if (c === '.') continue;
      const hex = img.palette[c];
      px.set([parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16), 255], (y * GLUE_W + x) * 4);
    }
  });
  const indexed = quantize(px, GLUE_W, GLUE_H);
  const file = join(SHEETS_DIR, e.sheet);
  mkdirSync(dirname(file), { recursive: true });
  const bytes = encodeIndexed(indexed);
  writeFileSync(file, bytes);
  writeGlueInfo({ [e.scene]: glueInfoOf(e.def) });
  console.log(`${e.scene}: ${GLUE_W}x${GLUE_H}, ${(bytes.length / 1024).toFixed(1)} KB; ${indexed.palette.length} colours -> ${e.sheet}`);
  return true;
}

/* ---------- the zones' vegetation ---------- */

/** The shades a flora variant keeps before its set's atlas is reduced to 255. */
const FLORA_COLORS = 24;
/** A landmark's (a WMO, much larger than a tree): as many as a Town building's. */
const FAR_COLORS = 32;
/** The shades an interior's wall tile keeps, likewise. */
const TILE_COLORS = 48;

/**
 * A flora set (flora.json) into its atlas `src/assets/sheets/flora/<set>.png`: each piece side-on at each of its yaws and
 * sizes (flora.ts `variantsOf`) as a still fitted to its height, outlined, all shelf-packed into one picture of at most 255
 * colours (flora.ts `reduceColors`), and the variants' rects, origins and ground rows into src/assets/sheets/flora.json.
 * False when a piece's export is missing (reported, not thrown).
 */
async function bakeFlora(set: string, o: BakeOptions, page: BakePage, base: string): Promise<boolean> {
  const t = Date.now();
  const entries = floraEntries(set);
  const stills: Array<{ entry: FloraEntry; variant: FloraVariantDef; still: Still }> = [];
  for (const e of entries) {
    // A landmark is a WMO with its doodads, baked like the Town's buildings (opaque, what is under its ground cut away); the others are M2s.
    const model = stillModel(e.key, e.dir, e.def, base, `npm run bake:export -- --flora --only ${e.key}`);
    if (!model) return false;
    const { url, doodads } = model;
    const own: typeof stills = [];
    for (const v of variantsOf(e.def)) {
      const job: StillJob = { url, opaque: !!e.def.wmo, cut: e.def.wmo ? (e.def.base ?? 0) : undefined, doodads, yaw: v.yaw, pitch: e.def.pitch ?? 0, scale: o.scale, fit: v.height, cutFrac: e.def.cut, ss: STILL_SS };
      own.push({ entry: e, variant: v, still: await renderStill(job, `flora.${e.key}.${v.yaw}.${v.size}`, e.def.kind === 'far' ? FAR_COLORS : FLORA_COLORS, o, page) });
    }
    // A flat card seen edge-on (a tuft's quads at 90 degrees) comes out as a sliver: the variants with far fewer pixels than the piece's best are left out.
    const fill = (st: Still): number => {
      let n = 0;
      for (let i = 0; i < st.px.length; i += 4) if (st.px[i + 3] && !(st.px[i] === OUTLINE[0] && st.px[i + 1] === OUTLINE[1] && st.px[i + 2] === OUTLINE[2])) n++;
      return n;
    };
    const filled = own.map((x) => fill(x.still) / (x.variant.height * x.variant.height));
    const best = Math.max(...filled);
    own.forEach((x, i) => {
      if (filled[i] >= best * 0.4 && fill(x.still) >= 6) stills.push(x);
      else console.log(`${e.key}: yaw ${x.variant.yaw} size ${x.variant.size} left out (${fill(x.still)} px)`);
    });
    if (!own.some((x) => stills.includes(x))) {
      console.log(`${e.key}: no variant left, drop the piece from flora.json`);
      return false;
    }
  }
  // An interior's wall, the client's texture brought down to its tile, kept to a share of the atlas's colours so that the pieces keep theirs, and its floor's colours.
  const tiles: Array<{ part: FloraTilePart; w: number; h: number; px: Uint8Array }> = [];
  let floor: FloraFloor | undefined;
  for (const tex of floraTextures(set)) {
    const file = join(floraTextureDir(set), `${basename(tex.path, '.blp').toLowerCase()}.png`);
    if (!existsSync(file)) {
      console.log(`${set}.${tex.part}: no export of ${tex.path}, npm run bake:export -- --flora --only ${set}`);
      return false;
    }
    const png = PNG.sync.read(readFileSync(file));
    if (!tex.tile) {
      floor = floorColorsOf(png.data);
      continue;
    }
    const [w, h] = tex.tile;
    const px = downscaleTile(png.data, png.width, png.height, w, h);
    reduceColors(px, TILE_COLORS);
    tiles.push({ part: tex.part, w, h, px });
  }
  const rects = [...stills.map((s) => ({ w: s.still.w, h: s.still.h })), ...tiles];
  const atlas = packAtlas(rects);
  const px = new Uint8Array(atlas.w * atlas.h * 4);
  const lay = (from: Uint8Array, w: number, h: number, i: number): void => {
    const { x, y } = atlas.at[i];
    for (let row = 0; row < h; row++) px.set(from.subarray(row * w * 4, (row + 1) * w * 4), ((y + row) * atlas.w + x) * 4);
  };
  stills.forEach((s, i) => lay(s.still.px, s.still.w, s.still.h, i));
  tiles.forEach((tile, i) => lay(tile.px, tile.w, tile.h, stills.length + i));
  const before = reduceColors(px, 255);
  const indexed = quantize(px, atlas.w, atlas.h);
  const bytes = encodeIndexed(indexed);
  const file = join(SHEETS_DIR, 'flora', `${set}.png`);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, bytes);
  writeFloraInfo(
    set,
    [atlas.w, atlas.h],
    stills.map((s, i) => ({ key: s.entry.key, kind: s.entry.def.kind, weight: s.entry.def.weight ?? 1, variant: s.variant, x: atlas.at[i].x, y: atlas.at[i].y, w: s.still.w, h: s.still.h, ax: s.still.ax, ground: s.still.h - 2 })),
    { ...Object.fromEntries(tiles.map((tile, i) => [tile.part, { ...atlas.at[stills.length + i], w: tile.w, h: tile.h }])), ...(floor ? { floor } : {}) },
  );
  console.log(`${set}: ${stills.length} variants of ${entries.length} pieces, atlas ${atlas.w}x${atlas.h}, ${(bytes.length / 1024).toFixed(1)} KB; ${before} colours -> ${indexed.palette.length}; ${((Date.now() - t) / 1000).toFixed(1)} s`);
  return true;
}

/* ---------- the service ---------- */

type Browser = Awaited<ReturnType<typeof chromium.launch>>;

/** A Vite server and a headless Chromium, started once, that bake models one after the other. */
export class Baker {
  private server?: Awaited<ReturnType<typeof createServer>>;
  private browser?: Browser;
  private page?: Awaited<ReturnType<Browser['newPage']>>;
  private base = '';
  private opening?: Promise<void>;

  readonly options: BakeOptions;

  constructor(options: BakeOptions = DEFAULTS) {
    this.options = options;
  }

  start(): Promise<void> {
    return (this.opening ??= this.open().catch(async (e) => {
      await this.close();
      throw e;
    }));
  }

  private async open(): Promise<void> {
    this.server = await createServer({
      configFile: false,
      root: dirname(fileURLToPath(import.meta.url)),
      logLevel: 'warn',
      clearScreen: false,
      server: { port: 5190, strictPort: false, fs: { allow: [ROOT] }, watch: { ignored: ['**/local/**'] } },
    });
    await this.server.listen();
    this.base = this.server.resolvedUrls!.local[0].replace(/\/$/, '');
    this.browser = await chromium.launch({ headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
    this.page = await this.browser.newPage();
    this.page.on('console', (msg) => {
      if (msg.type() === 'error') console.log(`[page] ${msg.text()}`);
    });
    this.page.on('pageerror', (e) => console.log(`[pageerror] ${e.message}`));
    await this.page.goto(`${this.base}/page.html`);
    await this.page.waitForFunction(() => 'bake' in window);
  }

  /** Bakes a model into its sheet; false when it has no export (reported, not thrown). A failure in the page throws. */
  async bake(m: Model, options: BakeOptions = this.options): Promise<boolean> {
    await this.start();
    return bakeModel(m, options, this.page as unknown as BakePage, this.base);
  }

  /** Appends the `swim` row to a hero's sheet, its other rows kept to the pixel; false when it has no sheet or export (reported, not thrown). */
  async bakeSwim(m: Model, options: BakeOptions = this.options): Promise<boolean> {
    await this.start();
    return bakeSwim(m, options, this.page as unknown as BakePage, this.base);
  }

  /** Bakes a Town piece into its picture; false when it has no export (reported, not thrown). */
  async bakeTown(e: TownEntry, options: BakeOptions = this.options): Promise<boolean> {
    await this.start();
    return bakeTown(e, options, this.page as unknown as BakePage, this.base);
  }

  /** Bakes a transport's model into its picture; false when it has no export (reported, not thrown). */
  async bakeTransport(e: TransportEntry, options: BakeOptions = this.options): Promise<boolean> {
    await this.start();
    return bakeTransport(e, options, this.page as unknown as BakePage, this.base);
  }

  /** Bakes a glue scene into its backdrop; false when it has no export (reported, not thrown). */
  async bakeGlue(e: GlueEntry, options: BakeOptions = this.options): Promise<boolean> {
    await this.start();
    return bakeGlue(e, options, this.page as unknown as BakePage, this.base);
  }

  /** Bakes a flora set into its atlas; false when a piece has no export (reported, not thrown). */
  async bakeFlora(set: string, options: BakeOptions = this.options): Promise<boolean> {
    await this.start();
    return bakeFlora(set, options, this.page as unknown as BakePage, this.base);
  }

  async close(): Promise<void> {
    this.opening = undefined;
    const { browser, server } = this;
    this.browser = this.server = this.page = undefined;
    await browser?.close().catch(() => undefined);
    await server?.close().catch(() => undefined);
  }
}

/* ---------- main ---------- */

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const argv = process.argv.slice(2);
  const i = argv.indexOf('--only');
  const only = i >= 0 ? argv[i + 1] : '';
  const options = cliOptions(argv);
  if (argv.includes('--town')) {
    // The Town's pieces of town.json (`--only <style>.<piece>|<style>`): their own yaw, pitch and scale, not the sheets' options.
    const baker = new Baker(options);
    let skipped = 0;
    try {
      for (const e of townEntries(only || undefined)) {
        // A look tried from the command line (--yaw, --pitch), not written back to town.json.
        if (argv.includes('--yaw')) e.def.yaw = options.yaw;
        if (argv.includes('--pitch')) e.def.pitch = options.pitch;
        try {
          if (!(await baker.bakeTown(e))) skipped++;
        } catch (err) {
          console.log(`${e.key}: ${(err as Error).message}`);
          skipped++;
        }
      }
    } finally {
      await baker.close();
    }
    process.exit(skipped ? 1 : 0);
  }
  if (argv.includes('--transports')) {
    // The boats' and zeppelins' models of transports.json (`--only <displayId>`): their own yaw, pitch and scale, not the sheets' options.
    const baker = new Baker(options);
    let skipped = 0;
    try {
      for (const e of transportEntries(only || undefined)) {
        if (argv.includes('--yaw')) e.def.yaw = options.yaw;
        if (argv.includes('--pitch')) e.def.pitch = options.pitch;
        try {
          if (!(await baker.bakeTransport(e))) skipped++;
        } catch (err) {
          console.log(`${e.key}: ${(err as Error).message}`);
          skipped++;
        }
      }
    } finally {
      await baker.close();
    }
    process.exit(skipped ? 1 : 0);
  }
  if (argv.includes('--glues') && argv.includes('--marks')) {
    // Marks only: rewrites glues.json from the config, no render, no Chromium, the pictures untouched.
    const entries = glueEntries(only || undefined);
    writeGlueInfo(Object.fromEntries(entries.map((e) => [e.scene, glueInfoOf(e.def)])));
    for (const e of entries) console.log(`${e.scene}: marks and hero point written`);
    process.exit(0);
  }
  if (argv.includes('--glues')) {
    // The glue scenes of glues.json (`--only <scene>[,<scene>]`): each through its own camera, not the sheets' options.
    const baker = new Baker(options);
    let skipped = 0;
    try {
      for (const e of glueEntries(only || undefined)) {
        try {
          if (!(await baker.bakeGlue(e))) skipped++;
        } catch (err) {
          console.log(`${e.scene}: ${(err as Error).message}`);
          skipped++;
        }
      }
    } finally {
      await baker.close();
    }
    process.exit(skipped ? 1 : 0);
  }
  if (argv.includes('--flora')) {
    // The vegetation of flora.json (`--only <set>|<set>.<piece>`: a set is baked whole, its atlas is one picture): each piece at its yaws and sizes.
    const baker = new Baker(options);
    let skipped = 0;
    try {
      for (const set of floraSetNames(only || undefined)) {
        try {
          if (!(await baker.bakeFlora(set))) skipped++;
        } catch (err) {
          console.log(`${set}: ${(err as Error).message}`);
          skipped++;
        }
      }
    } finally {
      await baker.close();
    }
    process.exit(skipped ? 1 : 0);
  }
  if (argv.includes('--count') || argv.includes('--prune')) {
    // The monster sheets against the looks the world names (docs/content/baked-sheets.md): a count before a bake, a prune after it.
    const dir = join(SHEETS_DIR, 'monsters');
    const looks = creatureLooks(loadContent());
    const c = lookCounts(looks, existsSync(dir) ? readdirSync(dir) : []);
    if (argv.includes('--count')) {
      console.log(`looks the world names: ${c.looks} (${c.armed} hold weapons), over ${c.displays} distinct displays (x${c.ratio.toFixed(2)})`);
      console.log(`sheets on disk: ${c.sheets}; looks with no sheet yet: ${c.missing.length}; sheets no look names: ${c.orphans.length}`);
      if (c.missing.length) console.log(`  missing: ${c.missing.slice(0, 40).join(' ')}${c.missing.length > 40 ? ' …' : ''}`);
      if (c.orphans.length) console.log(`  orphans: ${c.orphans.slice(0, 40).join(' ')}${c.orphans.length > 40 ? ' …' : ''}`);
      process.exit(0);
    }
    for (const k of c.orphans) rmSync(join(dir, `${k}.png`));
    const timing: Record<string, unknown> = existsSync(TIMING_FILE) ? JSON.parse(readFileSync(TIMING_FILE, 'utf8')) : {};
    const stale = Object.keys(timing).filter((k) => k.startsWith('monsters/') && !looks.includes(k.slice('monsters/'.length)));
    if (stale.length) {
      for (const k of stale) delete timing[k];
      writeFileSync(TIMING_FILE, `{\n${Object.keys(timing).map((k) => `${JSON.stringify(k)}:${JSON.stringify(timing[k])}`).join(',\n')}\n}\n`);
    }
    console.log(`pruned ${c.orphans.length} sheets and ${stale.length} timing entries`);
    process.exit(0);
  }
  let models = listModels();

  if (argv.includes('--heroes')) models = models.filter((m) => m.kind === 'hero');
  if (argv.includes('--monsters')) models = models.filter((m) => m.kind === 'monster');
  if (argv.includes('--steeds')) models = models.filter((m) => m.kind === 'steed');
  if (argv.includes('--riders')) models = models.filter((m) => m.kind === 'rider');
  if (argv.includes('--objects')) models = models.filter((m) => m.kind === 'object');
  if (argv.includes('--nodes')) models = models.filter((m) => m.kind === 'node');
  if (argv.includes('--npcs')) models = models.filter((m) => m.kind === 'npc');
  if (argv.includes('--missing')) models = models.filter((m) => !existsSync(join(SHEETS_DIR, m.sheet)));
  if (only) {
    models = only.split(',').map((name) => {
      const m = modelByName(name);
      if (!m) throw new Error(`--only ${name}: no such model (a name of heroes.json, npc.<key> of npcs.json, or monster.<id> / a display id of world.json)`);
      return m;
    });
  }
  if (argv.includes('--timing')) {
    timingFromLogs(models, options);
    process.exit(0);
  }
  if (argv.includes('--list')) {
    list(models, options.weapons);
    process.exit(0);
  }
  // `--swim`: only the heroes' `swim` row, appended to their baked sheets (bakeSwim).
  const swimOnly = argv.includes('--swim');
  if (swimOnly) models = models.filter((m) => m.kind === 'hero');
  const baker = new Baker(options);
  let skipped = 0;
  try {
    for (const m of models) {
      // Without an export, quietly left out, unless it was asked for by name.
      if (!only && !gltfIn(m.dir)) continue;
      try {
        if (!(await (swimOnly ? baker.bakeSwim(m) : baker.bake(m)))) skipped++;
      } catch (e) {
        console.log(`${m.out}: ${(e as Error).message}`);
        skipped++;
      }
    }
  } finally {
    await baker.close();
  }
  process.exit(skipped ? 1 : 0);
}
