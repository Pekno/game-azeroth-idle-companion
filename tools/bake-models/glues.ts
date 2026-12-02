import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SHEETS_DIR } from './models.ts';

/*
 * The glue scenes (tools/bake-models/glues.json): the 3D backdrops of the client's login screen (`mainmenu`, the Dark Portal) and
 * character select (`ui_<race>`, one per Classic race, shared by the races the 1.12 client gives it to), the client's
 * `Interface/Glues/Models/<scene>/<scene>.m2`. Each is exported by `bake:export -- --glues` into
 * local/client/glues-scenes/<scene>/ and baked by `bake:models -- --glues` as one 504x216 still seen through a perspective
 * camera set by hand (wow.export's glTF drops the M2's own camera) into `src/assets/sheets/glues/<scene>.png`, its marks
 * (where the ambient effects sit, where a hero stands) and the race map into `src/assets/sheets/glues.json`.
 */

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
export const GLUES_DIR = join(ROOT, 'local/client/glues-scenes');
export const GLUES_CONFIG = join(dirname(fileURLToPath(import.meta.url)), 'glues.json');
export const GLUES_INFO = join(SHEETS_DIR, 'glues.json');

/**
 * The picture's size in game pixels: as tall as the scene (216) and as wide as the widest view the game will have (504, a 21:9
 * screen). The game draws the middle of it (render/stage.ts GLUE_CROP_X), as wide as its canvas. The marks and hero points of
 * glues.json are in this picture's pixels.
 */
export const GLUE_W = 504;
export const GLUE_H = 216;

export interface GlueScene {
  /** The M2's client path. */
  m2: string;
  /** The camera, in the glTF's space (Y up; WoW's (x, y, z) is (x, z, -y)): where it sits, what it looks at, and its vertical field of view in degrees. */
  camera: { position: [number, number, number]; target: [number, number, number]; fov: number };
  /** The clip played (by name prefix) and the share (0-1) of it the still is taken at; the rest pose when `clip` is left out. */
  clip?: string;
  time?: number;
  /** Meshes whose material or node name contains one of these are left out. */
  hide?: string[];
  /** Backdrop meshes (by material or node name), in drawing order: drawn first, without depth, under everything. The client draws its cloud dome so; the glTF loses the order and the clouds land over the Dark Portal's view (`aeriepeak01`). */
  back?: string[];
  /** The colour behind the model (`#rrggbb`), for a scene whose sky is the clear colour: transparent when left out. */
  background?: string;
  /** The colours the picture keeps: 64 when left out. */
  colors?: number;
  /** Positions in the picture's pixels (the portal's centre, the fires, the sky band, the ground), and the foot point a hero stands at (scale 3). */
  marks: Record<string, unknown>;
  hero?: [number, number];
}

export interface GlueConfig {
  /** The race id (base.json) -> the scene (`ui_dwarf`…) its character select shows. */
  races: Record<string, string>;
  scenes: Record<string, GlueScene>;
}

export const readGlues = (): GlueConfig => JSON.parse(readFileSync(GLUES_CONFIG, 'utf8'));

export interface GlueEntry {
  scene: string;
  def: GlueScene;
  dir: string;
  /** The picture, under src/assets/sheets/. */
  sheet: string;
}

/** The scenes of the config, or those named (`--only mainmenu,ui_orc`); an unknown name is an error. */
export function glueEntries(only?: string): GlueEntry[] {
  const config = readGlues();
  const all = Object.entries(config.scenes).map(([scene, def]) => ({ scene, def, dir: join(GLUES_DIR, scene), sheet: `glues/${scene}.png` }));
  if (!only) return all;
  return only.split(',').map((name) => {
    const found = all.find((e) => e.scene === name);
    if (!found) throw new Error(`--only ${name}: not a scene of tools/bake-models/glues.json`);
    return found;
  });
}

export interface GlueInfo {
  w: number;
  h: number;
  marks: Record<string, unknown>;
  hero?: [number, number];
}

/** A scene's entry of src/assets/sheets/glues.json, from its config: the size, the marks and the hero's foot point. */
export function glueInfoOf(def: GlueScene): GlueInfo {
  return { w: GLUE_W, h: GLUE_H, marks: def.marks, ...(def.hero ? { hero: def.hero } : {}) };
}

/** What src/assets/sheets/glues.json holds: the race map and, per baked scene, its size, marks and hero's foot point. */
export interface GlueSheet {
  races: Record<string, string>;
  scenes: Record<string, GlueInfo>;
}

/** Merges baked scenes into src/assets/sheets/glues.json (the others are kept) and writes the config's race map; a line each, sorted. */
export function writeGlueInfo(entries: Record<string, GlueInfo>): void {
  const old: GlueSheet | undefined = existsSync(GLUES_INFO) ? JSON.parse(readFileSync(GLUES_INFO, 'utf8')) : undefined;
  const scenes = { ...(old?.scenes ?? {}), ...entries };
  const races = readGlues().races;
  const lines = (o: Record<string, unknown>) => Object.keys(o).sort().map((k) => `${JSON.stringify(k)}:${JSON.stringify(o[k])}`).join(',\n');
  writeFileSync(GLUES_INFO, `{\n"races":{\n${lines(races)}\n},\n"scenes":{\n${lines(scenes)}\n}\n}\n`);
}
