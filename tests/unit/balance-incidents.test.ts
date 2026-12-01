import { describe, expect, it } from 'vitest';
import { incidentKindsOf } from '../../tools/balance/lib.ts';

describe('incidentKindsOf', () => {
  it('averages the played incidents per kind over the runs', () => {
    const r = incidentKindsOf([['patrol', 'dc'], [], ['patrol'], ['afk']]);
    expect(r).toEqual({ leeroy: 0, gear: 0, afk: 0.25, dc: 0.25, patrol: 0.5 });
  });
  it('is all zeros with no run', () => {
    expect(Object.values(incidentKindsOf([])).every((v) => v === 0)).toBe(true);
  });
});
