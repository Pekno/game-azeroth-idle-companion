import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { castPoint, DEFAULT_HAND, HAND_POINTS, handKey, handPoint } from '../../src/render/hand-points.ts';
import { BASE } from './helpers/content.ts';

const KEYS = BASE.races.flatMap((r) => (['m', 'f'] as const).map((g) => handKey(r.id, g)));
const SHEETS = new URL('../../src/assets/sheets/heroes/', import.meta.url);

/** A hero sheet's cell: its width over the four columns (the PNG header's width, bytes 16-19). */
const cellOf = (file: string) => readFileSync(new URL(file, SHEETS)).readUInt32BE(16) / 4;

describe('hand points', () => {
  it('has one entry per race × gender and no other, each with both poses as integers', () => {
    expect(Object.keys(HAND_POINTS)).toEqual(KEYS);
    for (const [key, entry] of Object.entries(HAND_POINTS)) {
      expect(Object.keys(entry), key).toEqual(['cast', 'heal']);
      for (const pt of [entry.cast, entry.heal]) {
        expect(pt, key).toHaveLength(2);
        expect(pt.every(Number.isInteger), key).toBe(true);
      }
    }
  });

  it('keeps each point inside the cells of its race’s heroes', () => {
    const files = readdirSync(SHEETS);
    for (const r of BASE.races) {
      for (const g of ['m', 'f'] as const) {
        const own = files.filter((f) => f.normalize().startsWith(`${r.id}.`) && f.endsWith(`.${g}.png`));
        expect(own.length, handKey(r.id, g)).toBeGreaterThan(0);
        for (const file of own) {
          const cell = cellOf(file);
          for (const [dx, dy] of Object.values(HAND_POINTS[handKey(r.id, g)])) {
            expect(Math.abs(dx), file).toBeLessThanOrEqual(cell / 2);
            expect(dy, file).toBeGreaterThanOrEqual(-(cell - 3));
            expect(dy, file).toBeLessThanOrEqual(3);
          }
        }
      }
    }
  });

  it('throws on a missing entry, never standing in', () => {
    expect(() => handPoint('draenei', 'm', 'cast')).toThrow('no hand point for draenei.m');
  });

  it('gives the four precast points of before the table with the defaults', () => {
    const table = Object.fromEntries(KEYS.map((k) => [k, DEFAULT_HAND]));
    const spec = { race: 'humain', gender: 'm' } as const;
    expect(castPoint(spec, 'cast', table)).toEqual([11, -12]);
    expect(castPoint({ ...spec, weapon: 'staff' }, 'cast', table)).toEqual([9, -26]);
    expect(castPoint(spec, 'heal', table)).toEqual([-5, -21]);
    expect(castPoint({ ...spec, offhand: 'shield' }, 'heal', table)).toEqual([6, -30]);
  });
});
