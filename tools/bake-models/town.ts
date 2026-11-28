import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SHEETS_DIR } from './models.ts';

/*
 * The Town's pieces (tools/bake-models/town.json): a building (a WMO of the client, with its doodads) or a prop (an M2),
 * by style (a race's architecture) and piece (`inn`, `forge`…), where their exports are (local/client/town/<style>/<piece>/)
 * and their picture (`src/assets/sheets/town/<style>.<piece>.png`, one still at true scale; its size, ground line and
 * marks in `src/assets/sheets/town.json`).
 */

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
export const TOWN_DIR = join(ROOT, 'local/client/town');
export const TOWN_CONFIG = join(dirname(fileURLToPath(import.meta.url)), 'town.json');
export const TOWN_INFO = join(SHEETS_DIR, 'town.json');

export interface TownPiece {
  /** A WMO building's client path, or an M2 prop's: one of the two. */
  wmo?: string;
  m2?: string;
  /** Degrees around the vertical axis; 0 is the model's front (+X forward in WoW) seen from the side, positive turns it toward the camera. */
  yaw: number;
  /** Degrees the camera sits above the horizon. */
  pitch: number;
  /** A WMO's doodad set (0 is `$DefaultGlobal`, always included). */
  doodadSet?: number;
  /** A WMO's ground, in its own units (Y up): what is under it (a cellar, foundations) is cut away. 0 when left out. */
  cut?: number;
  /** Material names left out of the picture (a roost's gryphon: the street seats the real flyer there). */
  hide?: string[];
  /** A multiplier of the heroes' bake scale (12 px per world unit): 1 when left out, the true scale. */
  scale?: number;
  /** Positions in the baked picture's pixels (door, windows, chimney…): what the street's effects read. */
  marks: Record<string, unknown>;
}

export interface TownConfig {
  /** The factor of the heroes' scale the buildings are drawn at (the street's furniture keeps the true scale). */
  buildingScale: number;
  /** The pieces that are buildings (the services' and their shop signs, `sign…`): the others are furniture. */
  buildings: string[];
  styles: Record<string, Record<string, TownPiece>>;
}

export const readTown = (): TownConfig => JSON.parse(readFileSync(TOWN_CONFIG, 'utf8'));

export interface TownEntry {
  style: string;
  piece: string;
  /** `<style>.<piece>`. */
  key: string;
  def: TownPiece;
  dir: string;
  /** The piece's factor of the heroes' bake scale: the config's building scale for a building or a sign on one, times its own `scale`. */
  scale: number;
  /** The picture, under src/assets/sheets/. */
  sheet: string;
}

/** The pieces of the config, or those named (`human.inn`, or `human` for all its pieces); an unknown name is an error. */
export function townEntries(only?: string): TownEntry[] {
  const config = readTown();
  const all = Object.entries(config.styles).flatMap(([style, pieces]) =>
    Object.entries(pieces).map(([piece, def]) => ({
      style, piece, key: `${style}.${piece}`, def, dir: join(TOWN_DIR, style, piece), sheet: `town/${style}.${piece}.png`,
      scale: (config.buildings.includes(piece) || piece.startsWith('sign') ? config.buildingScale : 1) * (def.scale ?? 1),
    })),
  );
  if (!only) return all;
  return only.split(',').flatMap((name) => {
    const found = all.filter((e) => e.key === name || e.style === name);
    if (!found.length) throw new Error(`--only ${name}: not a piece (<style>.<piece>) or a style of tools/bake-models/town.json`);
    return found;
  });
}

export interface TownInfo {
  w: number;
  h: number;
  /** The x of the model's origin (the middle of the picture's footprint), in the picture's pixels. */
  ax: number;
  /** The y of the ground line: the model's lowest row (the outline's row is under it). */
  ground: number;
  marks: Record<string, unknown>;
}

/** Merges entries into src/assets/sheets/town.json, a line each, sorted; the others are kept. */
export function writeTownInfo(entries: Record<string, TownInfo>): void {
  const all: Record<string, TownInfo> = existsSync(TOWN_INFO) ? JSON.parse(readFileSync(TOWN_INFO, 'utf8')) : {};
  Object.assign(all, entries);
  const keys = Object.keys(all).sort();
  writeFileSync(TOWN_INFO, `{\n${keys.map((k) => `${JSON.stringify(k)}:${JSON.stringify(all[k])}`).join(',\n')}\n}\n`);
}
