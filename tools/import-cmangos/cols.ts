import type { Table, Value } from './sql.ts';

/** A dump table with its columns by name (case-insensitive): the importer reads every table through it. */
export class Cols {
  readonly rows: Value[][];
  private at: Map<string, number>;
  constructor(t: Table | undefined) {
    this.rows = t?.rows ?? [];
    this.at = new Map((t?.columns ?? []).map((c, i) => [c.toLowerCase(), i]));
  }
  has(col: string): boolean {
    return this.at.has(col.toLowerCase());
  }
  get(row: Value[], col: string): Value {
    const i = this.at.get(col.toLowerCase());
    return i === undefined ? null : row[i];
  }
  num(row: Value[], col: string): number {
    const v = this.get(row, col);
    return typeof v === 'number' ? v : Number(v ?? 0) || 0;
  }
  str(row: Value[], col: string): string {
    const v = this.get(row, col);
    return v == null ? '' : String(v);
  }
}
