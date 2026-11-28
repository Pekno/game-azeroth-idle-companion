import { describe, expect, it } from 'vitest';
import { playBaseline, SETUPS } from './helpers/fight-baseline.ts';

/*
 * Real fights of the world (a zone pull, a Deadmines pull, two raid bosses): the same seed plays the same fight, record for record
 * (the records' hash, their count, the Rng's last state, the end).
 */

describe('the fights of the world replay the same', () => {
  const a = playBaseline();
  const b = playBaseline();
  for (const [i, s] of SETUPS.entries()) {
    it(s.name, () => {
      expect(b[i]).toEqual(a[i]);
      expect(a[i].records).toBeGreaterThan(10);
    });
  }
});
