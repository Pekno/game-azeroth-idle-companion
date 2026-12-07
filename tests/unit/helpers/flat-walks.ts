import { afterAll } from 'vitest';
import { CONFIG } from '../../../src/sim/config.ts';

/** The walk's config, writable here (the tests switch it; the game never does). */
const WALK = CONFIG.zone.walk as { real: boolean };

/**
 * A test file that pins the walk of #105 (a flat 40 yards between steps, wherever the hero stands) or the timing of a step plays the flat walk: `WALK.real`
 * is off from this call (at the file's collection, so a session simulated in a `describe` body is flat too) to the file's end. The real walks of #285 have
 * their own file (real-walks.test.ts) and play in the balance climb and the e2e.
 */
export function flatWalks(): void {
  const was = WALK.real;
  WALK.real = false;
  afterAll(() => {
    WALK.real = was;
  });
}
