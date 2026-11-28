/*
 * The sort both guild tabs share (the roster's and the « Recrutement » tab's headers): the first click on a header sorts names and
 * classes A to Z and the numbers best first, a second click reverses. Pure: no DOM, tested by tests/unit/ui-sort.test.ts.
 */

/** A list's sort: the column and the direction (null in the UI state = the list's own order). */
export interface SortState<C extends string> {
  col: C;
  dir: 'asc' | 'desc';
}

/** The state after a click on a column: the same column reverses, a new one starts A to Z for the text columns and best first for the numbers. */
export function nextSort<C extends string>(cur: SortState<C> | null, col: C, textCols: readonly C[]): SortState<C> {
  return { col, dir: cur?.col === col ? (cur.dir === 'asc' ? 'desc' : 'asc') : textCols.includes(col) ? 'asc' : 'desc' };
}

/** The rows in the picked order (a stable sort); the list's own when none. A null key (a value still hidden) is always last, whatever the direction. */
export function sortRows<T, C extends string>(rows: readonly T[], s: SortState<C> | null, key: (row: T, col: C) => string | number | null): T[] {
  if (!s) return [...rows];
  const k = s.dir === 'asc' ? 1 : -1;
  return [...rows].sort((a, b) => {
    const x = key(a, s.col);
    const y = key(b, s.col);
    if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
    return k * (typeof x === 'string' ? x.localeCompare(y as string, 'fr') : x - (y as number));
  });
}
