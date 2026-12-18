import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SHEETS_DIR } from './models.ts';

/*
 * The transports' pictures (tools/bake-models/transports.json, issues #307 and #301): each distinct model a world transport rides
 * (the dump's gameobject displays 3015, the boats', and 3031, the zeppelins'; a WMO of the client with its doodads) and each lift's platform
 * (the type-11 gameobjects the walk grids pair: display 360, the Mesa Elevator's car, an M2), where
 * its export is (local/client/transports/<displayId>/) and its picture (`src/assets/sheets/transports/<displayId>.png`,
 * one side-on still; its size, ground line and marks in `src/assets/sheets/transports.json`), baked like a Town building.
 */

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
export const TRANSPORTS_DIR = join(ROOT, 'local/client/transports');
export const TRANSPORTS_CONFIG = join(dirname(fileURLToPath(import.meta.url)), 'transports.json');
export const TRANSPORTS_INFO = join(SHEETS_DIR, 'transports.json');

export interface TransportPiece {
  /** The model's client path (GameObjectDisplayInfo.csv's ModelName of the display): a WMO (a ship, a zeppelin) or an M2 (a lift's car, its `.mdx` as `.m2`), one of the two. */
  wmo?: string;
  m2?: string;
  /** Degrees around the vertical axis; 0 is the model's front (+X forward in WoW) seen from the side, positive turns it toward the camera. */
  yaw: number;
  /** Degrees the camera sits above the horizon. */
  pitch: number;
  doodadSet?: number;
  /** The WMO's ground, in its own units (Y up): what is under it is cut away. */
  cut?: number;
  /** The WMO's ceiling, in its own units (Y up): what is over it is cut away (a lift's shaft over its landing). */
  top?: number;
  /** Only the model's half nearer the camera, in the whole model's frame (the pier's near posts, drawn again over who walks on it: #489); [x, z], the cut goes through that point of the root (a lift landing's ramp line, #490) instead of the middle. */
  near?: boolean | [number, number];
  /** Material names left out of the picture, and doodads whose file holds one (the zeppelin's propeller, which the scene spins). */
  hide?: string[];
  /** Material names that keep their textures' alpha as a cut-out on a WMO, whose alpha is otherwise ignored (the zeppelin's net). */
  keyed?: string[];
  /** A multiplier of the heroes' bake scale (12 px per world unit): 1 when left out. */
  scale?: number;
  /** Positions in the picture's pixels at the piece's scale 1 (`deck`: where passengers stand): the bake multiplies them by `scale`. */
  marks: Record<string, unknown>;
}

export interface TransportsConfig {
  /** The kind of a world transport (`ship`, `zeppelin`) or `lift` to the display its dump entries wear. */
  kinds: Record<string, number>;
  displays: Record<string, TransportPiece>;
}

export const readTransports = (): TransportsConfig => JSON.parse(readFileSync(TRANSPORTS_CONFIG, 'utf8'));

export interface TransportEntry {
  display: number;
  /** `transport.<displayId>`, the name in the logs and `--only`. */
  key: string;
  def: TransportPiece;
  dir: string;
  /** The picture, under src/assets/sheets/. */
  sheet: string;
}

/** The displays of the config, or those named (`3015`, `transport.3015`); an unknown one is an error. */
export function transportEntries(only?: string): TransportEntry[] {
  const all = Object.entries(readTransports().displays).map(([id, def]) => ({
    display: Number(id), key: `transport.${id}`, def, dir: join(TRANSPORTS_DIR, id), sheet: `transports/${id}.png`,
  }));
  if (!only) return all;
  return only.split(',').map((name) => {
    const found = all.find((e) => e.key === name || String(e.display) === name);
    if (!found) throw new Error(`--only ${name}: not a display of tools/bake-models/transports.json`);
    return found;
  });
}

/**
 * A piece's marks (written in the picture's pixels at scale 1) at its own `scale` `k`: `deck` [x0, x1, y] is the floor passengers stand on
 * (its span, then the y of its line), `waterline` the y of the sea's surface on the hull (a ship's; a zeppelin flies), and a lift landing's `foot` [x, y] (where its
 * ramp meets the ground), `ramp` (the x where the ramp reaches the deck) and `car` (the x of the car's middle on it), a zeppelin's `rail` (the y of its gondola's near edge, drawn
 * over the passengers' legs) and `prop` [x, y] (where its propeller's `hub` goes: the propeller's [x, y] is its blade's left column on its axis), and a zeppelin tower's `door` and `hatch` [x0, x1, top] (its doorway on the ground and onto its
 * platform: its span and the y of its top, down to the ground line or the platform's); positions keep the outline pixel.
 */
export function scaleTransportMarks(marks: Record<string, unknown>, k: number): Record<string, unknown> {
  const pos = (v: number): number => (v <= 0 ? 0 : 1 + Math.round((v - 1) * k));
  const out: Record<string, unknown> = {};
  for (const [key, v] of Object.entries(marks)) {
    if ((key === 'deck' || key === 'foot' || key === 'door' || key === 'hatch' || key === 'prop' || key === 'hub' || key === 'hull') && Array.isArray(v)) out[key] = (v as number[]).map(pos);
    else if ((key === 'ramp' || key === 'car' || key === 'rail' || key === 'waterline' || key === 'post') && typeof v === 'number') out[key] = pos(v);
    else out[key] = v;
  }
  return out;
}

export interface TransportInfo {
  w: number;
  h: number;
  /** The x of the model's origin, in the picture's pixels. */
  ax: number;
  /** The y of the ground line (the keel's lowest model row, the outline's row under it). */
  ground: number;
  /** The model's real length in yards (its bounding box along its heading), for the scenes' scale. */
  yards?: number;
  marks: Record<string, unknown>;
}

/** Merges entries into src/assets/sheets/transports.json (`kinds` and `sheets`), a line each, sorted; the others are kept. */
export function writeTransportsInfo(entries: Record<string, TransportInfo>): void {
  const old = existsSync(TRANSPORTS_INFO) ? JSON.parse(readFileSync(TRANSPORTS_INFO, 'utf8')) : { sheets: {} };
  const sheets: Record<string, TransportInfo> = { ...old.sheets, ...entries };
  const keys = Object.keys(sheets).sort((a, b) => Number(a) - Number(b));
  writeFileSync(
    TRANSPORTS_INFO,
    `{\n"kinds":${JSON.stringify(readTransports().kinds)},\n"sheets":{\n${keys.map((k) => `${JSON.stringify(k)}:${JSON.stringify(sheets[k])}`).join(',\n')}\n}\n}\n`,
  );
}
