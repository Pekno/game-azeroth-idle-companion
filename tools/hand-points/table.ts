/*
 * The pure parts of the hand points' save API (api.ts): one entry replaced in the table of src/render/hand-points.json,
 * and the file's text written back.
 */
import type { HandPose, HandTable } from '../../src/render/hand-points.ts';

/** The farthest a point may be from the feet, in sprite px. */
const MAX_OFFSET = 64;
const POSES: readonly HandPose[] = ['cast', 'heal'];

/** A key or a point the table refuses. */
export class TableError extends Error {}

function point(value: unknown, pose: HandPose): [number, number] {
  const ok = Array.isArray(value) && value.length === 2 && value.every((n) => Number.isInteger(n) && Math.abs(n as number) <= MAX_OFFSET);
  if (!ok) throw new TableError(`${pose}: expected two integers within ±${MAX_OFFSET}`);
  const [x, y] = value as number[];
  return [x, y];
}

/** A copy of the table with `key`'s entry replaced, the keys in the same order; throws a TableError, never adds a key. */
export function setEntry(table: HandTable, key: unknown, entry: { cast?: unknown; heal?: unknown }): HandTable {
  if (typeof key !== 'string' || !Object.hasOwn(table, key)) throw new TableError(`unknown key ${String(key)}`);
  return { ...table, [key]: { cast: point(entry.cast, 'cast'), heal: point(entry.heal, 'heal') } };
}

/** The file's text: one entry per line, in the table's key order, with a trailing newline. */
export function formatTable(table: HandTable): string {
  const lines = Object.entries(table).map(([key, e]) => `  ${JSON.stringify(key)}: { ${POSES.map((p) => `"${p}": [${e[p].join(', ')}]`).join(', ')} }`);
  return `{\n${lines.join(',\n')}\n}\n`;
}
