import { describe, expect, it } from 'vitest';
import { nextSort, sortRows, type SortState } from '../../src/ui/sort.ts';

type Col = 'name' | 'level';
const rows = [
  { name: 'Brann', level: 12 },
  { name: 'Ana', level: 30 },
  { name: 'Éric', level: null as number | null },
];
const key = (r: (typeof rows)[number], c: Col): string | number | null => (c === 'name' ? r.name : r.level);

describe('shared guild sort', () => {
  it('starts text columns A to Z and numbers best first, then reverses', () => {
    const t: Col[] = ['name'];
    const a = nextSort<Col>(null, 'name', t);
    expect(a).toEqual({ col: 'name', dir: 'asc' });
    expect(nextSort(a, 'name', t).dir).toBe('desc');
    expect(nextSort<Col>(a, 'level', t)).toEqual({ col: 'level', dir: 'desc' });
  });
  it('sorts, keeps a hidden value last in both directions, and leaves null as the own order', () => {
    expect(sortRows(rows, null, key).map((r) => r.name)).toEqual(['Brann', 'Ana', 'Éric']);
    const s = (dir: 'asc' | 'desc'): SortState<Col> => ({ col: 'level', dir });
    expect(sortRows(rows, s('desc'), key).map((r) => r.name)).toEqual(['Ana', 'Brann', 'Éric']);
    expect(sortRows(rows, s('asc'), key).map((r) => r.name)).toEqual(['Brann', 'Ana', 'Éric']);
    expect(sortRows(rows, { col: 'name', dir: 'asc' }, key).map((r) => r.name)).toEqual(['Ana', 'Brann', 'Éric']);
  });
});
