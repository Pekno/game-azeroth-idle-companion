import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { HAND_POINTS } from '../../src/render/hand-points.ts';
import { handPointsApi } from '../../tools/hand-points/api.ts';
import { formatTable, setEntry } from '../../tools/hand-points/table.ts';

const entry = { cast: [10, -13], staff: [8, -27], heal: [-4, -22], shield: [7, -31] };

describe('the hand points save API', () => {
  it('replaces one entry, the others and the key order kept', () => {
    const next = setEntry(HAND_POINTS, 'nain.f', entry);
    expect(next['nain.f']).toEqual(entry);
    expect(next['nain.m']).toEqual(HAND_POINTS['nain.m']);
    expect(Object.keys(next)).toEqual(Object.keys(HAND_POINTS));
  });

  it('refuses an unknown key, a non-integer and an out-of-range point', () => {
    expect(() => setEntry(HAND_POINTS, 'murloc.m', entry)).toThrow('unknown key murloc.m');
    expect(() => setEntry(HAND_POINTS, 'toString', entry)).toThrow('unknown key');
    expect(() => setEntry(HAND_POINTS, 'nain.f', { ...entry, cast: [1.5, -12] })).toThrow('cast');
    expect(() => setEntry(HAND_POINTS, 'nain.f', { ...entry, heal: [0, -65] })).toThrow('heal');
    expect(() => setEntry(HAND_POINTS, 'nain.f', { ...entry, staff: undefined })).toThrow('staff');
    expect(() => setEntry(HAND_POINTS, 'nain.f', { cast: [1, -12] })).toThrow('staff');
  });

  it('writes the committed file byte for byte', () => {
    // (Git checks the file out with CRLF on Windows; the committed bytes are LF.)
    expect(formatTable(HAND_POINTS)).toBe(readFileSync('src/render/hand-points.json', 'utf8').replaceAll('\r\n', '\n'));
  });

  it('is served by the dev server only, so no build carries it', () => {
    expect(handPointsApi().apply).toBe('serve');
  });
});
