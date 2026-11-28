import { describe, expect, it } from 'vitest';
import { cdLabel } from '../../src/ui/sweep.ts';

/* The time left on a cooldown sweep (ui/sweep.ts), as the client writes it: seconds, then minutes, then hours, rounded up. */

describe('the cooldown sweep’s time', () => {
  it('is empty with nothing left, seconds under a minute, minutes under an hour, else hours', () => {
    expect(cdLabel(0)).toBe('');
    expect(cdLabel(-5)).toBe('');
    expect(cdLabel(1)).toBe('1');
    expect(cdLabel(59_000)).toBe('59');
    expect(cdLabel(60_000)).toBe('1 m');
    expect(cdLabel(119_000)).toBe('2 m');
    expect(cdLabel(3_599_000)).toBe('1 h');
    expect(cdLabel(3_600_000)).toBe('1 h');
    expect(cdLabel(3_600_001)).toBe('2 h');
  });
});
