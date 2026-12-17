import type { Bitmap, Liquid, ZoneWater } from '../../src/assets/types.ts';
import type { Table } from './item-icons.ts';
import type { Rgba } from './pixelize.ts';

/*
 * The road's water from the client (issue #487), for the pixelizer:
 * - its textures (LiquidType.csv: `XTextures\river\lake_a.%d.blp` and `XTextures\ocean\ocean_h.%d.blp`, 30 grey frames each, exported into
 *   local/client/liquids/ by wow.export), each frame averaged down to a tileable square and cut into a few luminance levels the scene tints;
 * - each zone's water colours: its light's (Light.csv: a sphere of the world, its LightParams; LightData: the colours by time of day), at midday.
 */

/** The side of a pixelized frame (px): the client's 256 averaged down by 4, still tileable. */
export const LIQUID_SIZE = 64;
/** Luminance levels a frame is cut into, and the share of its pixels under each cut but the last (the darkest specks are the ripples' shadows). */
export const LIQUID_LEVELS = 4;
const LEVEL_CUTS = [0.08, 0.35, 0.75];
/** The time of LightData's midday row (half-minutes after midnight). */
const NOON = 1440;

/** A grey frame averaged down to `size` × `size` (its side a multiple of `size`): its luminance, 0 to 1. */
export function lumaOf(img: Rgba, size = LIQUID_SIZE): Float32Array {
  const k = img.width / size;
  if (!Number.isInteger(k) || img.height !== img.width) throw new Error(`a water frame is ${img.width}×${img.height}: expected a square whose side is a multiple of ${size}`);
  const out = new Float32Array(size * size);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      let sum = 0;
      for (let j = 0; j < k; j++)
        for (let i = 0; i < k; i++) {
          const p = ((y * k + j) * img.width + x * k + i) * 4;
          sum += (0.299 * img.data[p] + 0.587 * img.data[p + 1] + 0.114 * img.data[p + 2]) / 255;
        }
      out[y * size + x] = sum / (k * k);
    }
  return out;
}

/** The frames of a water texture, cut into `LIQUID_LEVELS` at the same luminances for every frame (so that the animation does not flicker). */
export function liquidOf(frames: readonly Rgba[], size = LIQUID_SIZE): Liquid {
  if (!frames.length) throw new Error('a water texture with no frame');
  const lumas = frames.map((f) => lumaOf(f, size));
  const all = Float32Array.from(lumas.flatMap((l) => [...l])).sort();
  const cuts = LEVEL_CUTS.map((q) => all[Math.floor(q * (all.length - 1))]);
  const level = (v: number): number => cuts.filter((c) => v > c).length;
  return {
    levels: LIQUID_LEVELS,
    frames: lumas.map((l): Bitmap => Array.from({ length: size }, (_, y) => Array.from({ length: size }, (__, x) => String(level(l[y * size + x]))).join(''))),
  };
}

const hex = (n: number): string => `#${(n & 0xffffff).toString(16).padStart(6, '0')}`;

/** What a zone's water needs to know of it: its id, and its box and continent from the world (`ZoneDef.extent`). */
export interface ZoneBox {
  id: string;
  extent?: { map: number; box: readonly [number, number, number, number] };
}

/**
 * Each zone's water colours: the light whose sphere holds the zone's middle deepest (its distance over the sphere's reach least), else
 * its continent's global light (at the world's origin); a colour that light leaves black (no water set: the Badlands, the Burning Steppes) is
 * the continent's global light's. Zones with no extent have none.
 */
export function zoneWaters(zones: readonly ZoneBox[], light: Table, lightData: Table): Record<string, ZoneWater> {
  const lights = light.rows.map((r) => {
    const at = r.GameCoords.split(',').map(Number);
    return { x: at[0], y: at[1], end: Number(r.GameFalloffEnd), map: Number(r.ContinentID), param: Number(r.LightParamsID.split(',')[0]) };
  });
  const noon = new Map<number, Record<string, string>>();
  for (const r of lightData.rows) {
    const p = Number(r.LightParamID);
    const was = noon.get(p);
    if (!was || Math.abs(Number(r.Time) - NOON) < Math.abs(Number(was.Time) - NOON)) noon.set(p, r);
  }
  const colours = (param: number): Array<number | null> => {
    const r = noon.get(param);
    return ['RiverCloseColor', 'RiverFarColor', 'OceanCloseColor', 'OceanFarColor'].map((k) => (r && Number(r[k]) ? Number(r[k]) : null));
  };
  const out: Record<string, ZoneWater> = {};
  for (const z of zones) {
    if (!z.extent) continue;
    const [x0, y0, x1, y1] = z.extent.box;
    const cx = (x0 + x1) / 2;
    const cy = (y0 + y1) / 2;
    const map = z.extent.map;
    const global = lights.find((l) => l.map === map && l.x === 0 && l.y === 0);
    if (!global) throw new Error(`Light.csv has no global light for the continent ${map} (${z.id})`);
    let best = global;
    let depth = Infinity;
    for (const l of lights) {
      if (l.map !== map || l === global || !(l.end > 0)) continue;
      const k = Math.hypot(l.x - cx, l.y - cy) / l.end;
      if (k < 1 && k < depth) [best, depth] = [l, k];
    }
    const own = colours(best.param);
    const base = colours(global.param);
    const c = own.map((v, i) => v ?? base[i]);
    if (c.some((v) => v === null)) throw new Error(`${z.id}: no water colours in its light (${best.param}) nor in its continent's (${global.param})`);
    out[z.id] = { lake: [hex(c[0]!), hex(c[1]!)], ocean: [hex(c[2]!), hex(c[3]!)] };
  }
  return out;
}
