import { describe, expect, it } from 'vitest';
import { Cols } from '../../tools/import-cmangos/cols.ts';
import { equipsOf, lookFields } from '../../tools/import-cmangos/looks.ts';

const ct = new Cols({ columns: ['Entry', 'ModelId1', 'ModelId2', 'ModelId3', 'ModelId4', 'EquipmentTemplateId'], rows: [] });
const eq = equipsOf(new Cols({ columns: ['entry', 'equipentry1', 'equipentry2', 'equipentry3'], rows: [[1, 111, 222, 0], [2, 0, 1234, 0], [3, 0, 0, 5]] }));
const row = (m: number[], equip: number) => [1, ...m, equip];

describe('importer looks', () => {
  it('one model and no weapon gives the display alone', () => {
    expect(lookFields(row([10, 0, 0, 0], 0), eq, ct)).toEqual({ display: 10 });
    expect(lookFields(row([10, 0, 0, 0], 3), eq, ct)).toEqual({ display: 10 });
  });
  it('keeps the models in order without the zeros', () => {
    expect(lookFields(row([10, 0, 11, 12], 0), eq, ct)).toEqual({ display: 10, displays: [10, 11, 12] });
  });
  it('a missing equip template gives no equip', () => {
    expect(lookFields(row([10, 0, 0, 0], 99), eq, ct).equip).toBeUndefined();
  });
  it('keeps the hands, an empty one as 0', () => {
    expect(lookFields(row([10, 0, 0, 0], 1), eq, ct).equip).toEqual([111, 222]);
    expect(lookFields(row([10, 0, 0, 0], 2), eq, ct).equip).toEqual([0, 1234]);
  });
  it('leaves out the invisible displays and duplicates', () => {
    expect(lookFields(row([10, 10, 11, 0], 0), eq, ct, [11])).toEqual({ display: 10 });
  });
  it('throws when the dump lacks the table', () => {
    expect(() => equipsOf(new Cols(undefined))).toThrow();
  });
});
