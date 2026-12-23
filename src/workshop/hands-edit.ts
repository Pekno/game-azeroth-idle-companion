import { DEFAULT_HAND, type HandPose, type HandTable } from '../render/hand-points.ts';

/* The pure parts of the workshop's Hands tab (hands.ts): where a click and the arrow keys put a point, and what is tuned. */

export type Point = readonly [number, number];
export type Entry = HandTable[string];

/** The furthest a point may be from the feet on either axis: what the save API takes (tools/hand-points/table.ts). */
export const MAX_POINT = 64;

const clamp = (v: number): number => Math.max(-MAX_POINT, Math.min(MAX_POINT, v));

/**
 * The point under a click at (px, py) CSS px of a frame drawn at `zoom`, whose feet's middle is `anchor` (sprite px from
 * its top left): the sprite pixel clicked, feet-relative.
 */
export function pointFromClick(px: number, py: number, zoom: number, anchor: Point): [number, number] {
  return [clamp(Math.floor(px / zoom) - anchor[0]), clamp(Math.floor(py / zoom) - anchor[1])];
}

const STEPS: Readonly<Record<string, Point>> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

/** The point an arrow key moves `pt` to, 1 px; null for any other key. */
export function nudge(pt: Point, key: string): [number, number] | null {
  if (!Object.hasOwn(STEPS, key)) return null;
  const [dx, dy] = STEPS[key];
  return [clamp(pt[0] + dx), clamp(pt[1] + dy)];
}

export const samePoint = (a: Point, b: Point): boolean => a[0] === b[0] && a[1] === b[1];

/** True while both poses of an entry are still where every entry starts. */
export const isDefault = (entry: Entry): boolean => (Object.keys(DEFAULT_HAND) as HandPose[]).every((p) => samePoint(entry[p], DEFAULT_HAND[p]));
