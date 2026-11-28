import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SHEETS_DIR } from './models.ts';

/*
 * The zones' vegetation (tools/bake-models/flora.json): the client's doodads (M2 trees, bushes, rocks, ground clutter) by set (a
 * look several zones can share) and piece, where their exports are (local/client/flora/<set>/<piece>/) and their pictures: each
 * piece is baked side-on at several yaws and sizes (`variantsOf`), and a set's variants are packed in one atlas
 * (`src/assets/sheets/flora/<set>.png`, `packAtlas`, at most 255 colours, `reduceColors`) with their rects, origins, ground rows,
 * and the set's density and tint, in `src/assets/sheets/flora.json`.
 */

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
export const FLORA_DIR = join(ROOT, 'local/client/flora');
export const FLORA_CONFIG = join(dirname(fileURLToPath(import.meta.url)), 'flora.json');
export const FLORA_INFO = join(SHEETS_DIR, 'flora.json');

/**
 * `fore`: a prop close to the viewer, drawn among the bodies at the screen's bottom (a set says how many: `fore`). `far`: an
 * outdoor instance's landmark (a WMO: Zul'Gurub's ziggurat), drawn once on the far layer behind the trees; one at most a set.
 */
export type FloraKind = 'tree' | 'bush' | 'rock' | 'grass' | 'fore' | 'far';

/** The angles (degrees around the vertical axis) a piece is baked at, by kind: each angle reads as another model. */
export const KIND_YAWS: Record<FloraKind, number[]> = { tree: [0, 120, 240], bush: [0, 120, 240], rock: [0, 120, 240], grass: [0, 90], fore: [0, 120, 240], far: [0] };
/** The heights a piece is baked at, as multiples of its `height`, by kind: the trees vary in size. */
export const KIND_SIZES: Record<FloraKind, number[]> = { tree: [0.85, 1, 1.15], bush: [1], rock: [1], grass: [1], fore: [1], far: [1] };

export interface FloraPiece {
  /** The client path of an M2 doodad, or of a WMO building (a `far` landmark, with its doodads): one of the two. */
  m2?: string;
  wmo?: string;
  /** A WMO's doodad set besides set 0 (`$DefaultGlobal`, always included): 0 when left out. */
  doodadSet?: number;
  /** A WMO's ground in its own units (Y up): what is under it is cut away, as for the Town's buildings. 0 when left out. */
  base?: number;
  kind: FloraKind;
  /** The picture's height in game pixels (its lowest model row to its highest), before `sizes`. */
  height: number;
  /** How often the zone's layer picks it among its kind: 1 when left out. */
  weight?: number;
  /** Degrees added to every yaw (0 is the model's front seen from the side); `pitch` is the degrees above the horizon: 0 when left out. */
  yaw?: number;
  pitch?: number;
  /** The share (0-1) of the model's height cut away from its bottom: a cliff rock or a boulder stands sunk in the terrain, and baked whole it comes out as a flat cone. `height` is then the part left. */
  cut?: number;
  /** The yaws it is baked at, in place of its kind's. */
  yaws?: number[];
  /** The multiples of `height` it is baked at, in place of its kind's. */
  sizes?: number[];
}

/**
 * An interior instance's back wall and floor, the client's textures by path: the wall brought down to a tile `[width, height]` px wide,
 * the floor giving its colours to the road's painter (render/scene.ts), for a room's ground to be the adventure's.
 */
export interface FloraInterior {
  wall: string;
  floor: string;
  wallTile: [number, number];
}

export interface FloraSet {
  /** The gap in px between two trees of the back row: [min, max]. */
  trees: [number, number];
  /** How many bushes and rocks are scattered over the 640 px props layer, and how many grass tufts over each of the verge's and the near ground's layers. */
  bushes: number;
  rocks: number;
  grass?: number;
  /** How many `fore` props stand over the 640 px near layer: none when left out. */
  fore?: number;
  /** The colour laid over the set's pictures (`#rrggbb`) and how much (0-1): derived from the zone's scene when left out. */
  tint?: string;
  tintAmount?: number;
  /** An instance fought indoors: the set stands before this wall on this floor instead of the sky and the ground. */
  interior?: FloraInterior;
  pieces: Record<string, FloraPiece>;
}

export interface FloraConfig {
  /** The zone id → its set. */
  zones: Record<string, string>;
  /** A dungeon's or a raid's id (`raid:309`, `dungeon:189:1`) → its set. */
  instances: Record<string, string>;
  sets: Record<string, FloraSet>;
}

export const readFlora = (): FloraConfig => JSON.parse(readFileSync(FLORA_CONFIG, 'utf8'));

export interface FloraVariantDef {
  yaw: number;
  size: number;
  /** The picture's height in px: the piece's times the size. */
  height: number;
  /** The pick's weight among the piece's variants: the true size counts double. */
  weight: number;
}

/** The variants of a piece: each of its yaws at each of its sizes. */
export function variantsOf(def: FloraPiece): FloraVariantDef[] {
  const yaws = def.yaws ?? KIND_YAWS[def.kind];
  const sizes = def.sizes ?? KIND_SIZES[def.kind];
  return yaws.flatMap((yaw) => sizes.map((size) => ({ yaw: (def.yaw ?? 0) + yaw, size, height: Math.max(4, Math.round(def.height * size)), weight: size === 1 && sizes.length > 1 ? 2 : 1 })));
}

export interface FloraEntry {
  set: string;
  piece: string;
  /** `<set>.<piece>`. */
  key: string;
  def: FloraPiece;
  dir: string;
}

/** The client file a piece is exported from (its M2 or its WMO). */
export function floraModel(def: FloraPiece): string {
  const path = def.wmo ?? def.m2;
  if (!path || (def.wmo && def.m2)) throw new Error('a flora piece is { m2 } or { wmo }');
  return path;
}

/** The pieces of the config, or those named (`elwynn.bush04`, or `elwynn` for all its pieces); an unknown name is an error. */
export function floraEntries(only?: string): FloraEntry[] {
  const config = readFlora();
  const all = Object.entries(config.sets).flatMap(([set, s]) =>
    Object.entries(s.pieces).map(([piece, def]) => ({ set, piece, key: `${set}.${piece}`, def, dir: join(FLORA_DIR, set, piece) })),
  );
  if (!only) return all;
  return only.split(',').flatMap((name) => {
    const found = all.filter((e) => e.key === name || e.set === name);
    if (!found.length) throw new Error(`--only ${name}: not a piece (<set>.<piece>) or a set of tools/bake-models/flora.json`);
    return found;
  });
}

/** The sets of the config named by `--only` (a piece names its set: the atlas is baked whole), or all of them. */
export function floraSetNames(only?: string): string[] {
  return only ? [...new Set(floraEntries(only).map((e) => e.set))] : Object.keys(readFlora().sets);
}

/** The folder of an interior set's exported textures. */
export const floraTextureDir = (set: string): string => join(FLORA_DIR, set, '_textures');

export type FloraTilePart = 'wall' | 'floor';
/** An interior set's textures to export and bake: none for an outdoor set. */
export function floraTextures(set: string): Array<{ part: FloraTilePart; path: string; tile?: [number, number] }> {
  const c = readFlora().sets[set]?.interior;
  return c ? [{ part: 'wall', path: c.wall, tile: c.wallTile }, { part: 'floor', path: c.floor }] : [];
}

/** The colours an interior's floor gives the road's painter, as a zone's scene does: its ground, its worn path, the bits scattered on it. */
export interface FloraFloor {
  /** Base, light and dark speckles. */
  ground: [string, string, string];
  path: [string, string];
  /** Darkest first, like a scene's `leaf`. */
  bits: [string, string, string, string];
}

/**
 * The floor colours of an RGBA texture: its median, a darker and a lighter tone for the speckles, and a path of the median's own hue,
 * plainly darker, as distinct as a zone's road is from its verge (the texture's own tones lie too close together to show one).
 */
export function floorColorsOf(px: Uint8Array): FloraFloor {
  const all: Array<[number, number, number]> = [];
  for (let i = 0; i < px.length; i += 4) if (px[i + 3]) all.push([px[i], px[i + 1], px[i + 2]]);
  if (!all.length) throw new Error('a floor texture with no opaque pixel');
  all.sort((a, b) => a[0] + a[1] + a[2] - b[0] - b[1] - b[2]);
  const hex = (c: readonly number[]) => `#${c.map((v) => Math.min(255, Math.round(v)).toString(16).padStart(2, '0')).join('')}`;
  const at = (q: number) => hex(all[Math.floor(all.length * q)]);
  const mid = all[Math.floor(all.length * 0.5)];
  const shade = (k: number) => hex(mid.map((v) => v * k));
  return { ground: [at(0.5), at(0.8), at(0.2)], path: [shade(0.62), shade(0.7)], bits: [at(0.2), shade(0.5), shade(1.3), at(0.8)] };
}

/**
 * An opaque RGBA texture brought down to `tw` × `th` by averaging: each tile pixel is the mean of its cell of the texture,
 * the cells covering it exactly, so a texture that repeats still does.
 */
export function downscaleTile(src: Uint8Array, w: number, h: number, tw: number, th: number): Uint8Array {
  const out = new Uint8Array(tw * th * 4);
  for (let y = 0; y < th; y++) {
    const [y0, y1] = [Math.floor((y * h) / th), Math.max(Math.floor((y * h) / th) + 1, Math.floor(((y + 1) * h) / th))];
    for (let x = 0; x < tw; x++) {
      const [x0, x1] = [Math.floor((x * w) / tw), Math.max(Math.floor((x * w) / tw) + 1, Math.floor(((x + 1) * w) / tw))];
      const sum = [0, 0, 0];
      for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) for (let c = 0; c < 3; c++) sum[c] += src[(j * w + i) * 4 + c];
      const n = (y1 - y0) * (x1 - x0);
      out.set([Math.round(sum[0] / n), Math.round(sum[1] / n), Math.round(sum[2] / n), 255], (y * tw + x) * 4);
    }
  }
  return out;
}

/** Shelf packing: the rects (w, h) side by side in rows of a 512 px wide atlas, tallest first, a pixel apart. Returns the atlas size and each rect's top left. */
export function packAtlas(rects: Array<{ w: number; h: number }>, width = 512): { w: number; h: number; at: Array<{ x: number; y: number }> } {
  const order = rects.map((_, i) => i).sort((a, b) => rects[b].h - rects[a].h || rects[b].w - rects[a].w || a - b);
  const at = new Array<{ x: number; y: number }>(rects.length);
  let [x, y, shelf] = [0, 0, 0];
  for (const i of order) {
    const { w, h } = rects[i];
    if (w > width) throw new Error(`a picture ${w} px wide does not fit the ${width} px atlas`);
    if (x + w > width) [x, y, shelf] = [0, y + shelf + 1, 0];
    at[i] = { x, y };
    x += w + 1;
    shelf = Math.max(shelf, h);
  }
  return { w: width, h: y + shelf, at };
}

/** The outline's colour (index.ts OUTLINE): kept as it is while the others are merged. */
const OUTLINE = (16 << 16) | (12 << 8) | 18;

/**
 * Brings the opaque pixels of an RGBA image down to at most `max` colours in place, by median cut on the colours weighted by
 * their count (the outline keeps its own entry); an image under the limit is left alone. Returns the colours it had.
 */
export function reduceColors(px: Uint8Array, max: number): number {
  const count = new Map<number, number>();
  for (let i = 0; i < px.length; i += 4) {
    if (!px[i + 3]) continue;
    const key = (px[i] << 16) | (px[i + 1] << 8) | px[i + 2];
    count.set(key, (count.get(key) ?? 0) + 1);
  }
  const before = count.size;
  if (before <= max) return before;
  count.delete(OUTLINE);
  type Box = Array<[number, number]>;
  const boxes: Box[] = [[...count]];
  const channel = (k: number, c: number) => (k >> (16 - 8 * c)) & 255;
  while (boxes.length < max - 1) {
    // The box with the widest range on a channel, weighted by how many pixels it holds, is cut at its median pixel.
    let best = -1;
    let bestScore = 0;
    let bestChannel = 0;
    boxes.forEach((b, i) => {
      if (b.length < 2) return;
      for (let c = 0; c < 3; c++) {
        let lo = 255;
        let hi = 0;
        for (const [k] of b) [lo, hi] = [Math.min(lo, channel(k, c)), Math.max(hi, channel(k, c))];
        const score = (hi - lo) * Math.sqrt(b.reduce((n, [, w]) => n + w, 0));
        if (score > bestScore) [best, bestScore, bestChannel] = [i, score, c];
      }
    });
    if (best < 0) break;
    const b = boxes[best].sort((p, q) => channel(p[0], bestChannel) - channel(q[0], bestChannel));
    const half = b.reduce((n, [, w]) => n + w, 0) / 2;
    let run = 0;
    let cut = 1;
    for (let i = 0; i < b.length - 1; i++) {
      run += b[i][1];
      cut = i + 1;
      if (run >= half) break;
    }
    boxes.splice(best, 1, b.slice(0, cut), b.slice(cut));
  }
  const map = new Map<number, number>();
  for (const b of boxes) {
    const total = b.reduce((n, [, w]) => n + w, 0);
    const mean = [0, 1, 2].map((c) => Math.round(b.reduce((n, [k, w]) => n + channel(k, c) * w, 0) / total));
    const to = (mean[0] << 16) | (mean[1] << 8) | mean[2];
    for (const [k] of b) map.set(k, to);
  }
  for (let i = 0; i < px.length; i += 4) {
    if (!px[i + 3]) continue;
    const to = map.get((px[i] << 16) | (px[i + 1] << 8) | px[i + 2]);
    if (to !== undefined) px.set([to >> 16, (to >> 8) & 255, to & 255], i);
  }
  return before;
}

/** What src/assets/sheets/flora.json holds. */
export interface FloraVariantInfo {
  x: number;
  y: number;
  w: number;
  h: number;
  /** The x of the model's origin in the variant's pixels. */
  ax: number;
  /** The y of its ground line: the model's lowest row (the outline's row is under it). */
  ground: number;
  weight: number;
}
/** A rect of a set's atlas. */
export interface FloraRect {
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface FloraSheet {
  zones: Record<string, string>;
  instances: Record<string, string>;
  sets: Record<string, { trees: [number, number]; bushes: number; rocks: number; grass: number; fore?: number; tint?: string; tintAmount?: number; wall?: FloraRect; floor?: FloraFloor; atlas: [number, number] }>;
  pieces: Record<string, { kind: FloraKind; weight: number; variants: FloraVariantInfo[] }>;
}

export interface BakedVariant {
  key: string;
  kind: FloraKind;
  weight: number;
  variant: FloraVariantDef;
  x: number;
  y: number;
  w: number;
  h: number;
  ax: number;
  ground: number;
}

/**
 * Writes a baked set into src/assets/sheets/flora.json: its density and tint from the config, its atlas size and its pieces' variants; the
 * other baked sets are kept and the zones and instances are those of the config whose set is in the file. A line each, sorted.
 */
export function writeFloraInfo(set: string, atlas: [number, number], baked: BakedVariant[], tiles: { wall?: FloraRect; floor?: FloraFloor } = {}): void {
  const config = readFlora();
  const old: FloraSheet | undefined = existsSync(FLORA_INFO) ? JSON.parse(readFileSync(FLORA_INFO, 'utf8')) : undefined;
  const c = config.sets[set];
  const sets: FloraSheet['sets'] = Object.fromEntries(Object.entries(old?.sets ?? {}).filter(([k, s]) => k !== set && s.atlas));
  sets[set] = { trees: c.trees, bushes: c.bushes, rocks: c.rocks, grass: c.grass ?? 0, ...(c.fore ? { fore: c.fore } : {}), ...(c.tint ? { tint: c.tint } : {}), ...(c.tintAmount !== undefined ? { tintAmount: c.tintAmount } : {}), ...tiles, atlas };
  const pieces: FloraSheet['pieces'] = Object.fromEntries(Object.entries(old?.pieces ?? {}).filter(([k, p]) => !k.startsWith(`${set}.`) && sets[k.slice(0, k.indexOf('.'))] && p.variants));
  for (const b of baked) {
    (pieces[b.key] ??= { kind: b.kind, weight: b.weight, variants: [] }).variants.push({ x: b.x, y: b.y, w: b.w, h: b.h, ax: b.ax, ground: b.ground, weight: b.variant.weight });
  }
  const zones = Object.fromEntries(Object.entries(config.zones).filter(([, s]) => sets[s]).map(([z, s]) => [`zone:${z}`, s]));
  const instances = Object.fromEntries(Object.entries(config.instances ?? {}).filter(([, s]) => sets[s]));
  const lines = (o: Record<string, unknown>) => Object.keys(o).sort().map((k) => `${JSON.stringify(k)}:${JSON.stringify(o[k])}`).join(',\n');
  writeFileSync(FLORA_INFO, `{\n"zones":{\n${lines(zones)}\n},\n"instances":{\n${lines(instances)}\n},\n"sets":{\n${lines(sets)}\n},\n"pieces":{\n${lines(pieces)}\n}\n}\n`);
}
