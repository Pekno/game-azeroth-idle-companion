import { describe, expect, it } from 'vitest';
import { CONTENT } from '../helpers/content.ts';
import { sanitizeV4, toSave } from '../../../src/save/migrate.ts';
import { Game } from '../../../src/sim/game.ts';
import { DEFAULTS } from './shared.ts';

const ID = 'pvpturnin:8396';

describe('the Marks’ turn-ins done in the save (no version bump)', () => {
  it('a new hero has none; a valid list round-trips', () => {
    expect(DEFAULTS.marksDone).toEqual([]);
    const g = new Game({ content: CONTENT, seed: 1, save: { ...DEFAULTS, marksDone: [ID] } });
    expect(g.player.marksDone).toEqual([ID]);
    const saved = JSON.parse(JSON.stringify(toSave(g.player)));
    expect(saved.marksDone).toEqual([ID]);
    expect(sanitizeV4(saved, DEFAULTS, CONTENT).marksDone).toEqual([ID]);
  });

  it('coerces garbage: strings only, unique, the world’s ids with content, 50 at most', () => {
    const s = (marksDone: unknown, content = false) => sanitizeV4({ ...DEFAULTS, marksDone }, DEFAULTS, content ? CONTENT : undefined).marksDone;
    expect(s(undefined)).toEqual([]);
    expect(s('x')).toEqual([]);
    expect(s([3, null, ID, ID, '', {}])).toEqual([ID]);
    expect(s([ID, 'pvpturnin:0'], true)).toEqual([ID]);
    expect(s(Array.from({ length: 80 }, (_, i) => `a${i}`)).length).toBe(50);
  });
});
