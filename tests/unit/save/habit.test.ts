import { describe, expect, it } from 'vitest';
import { CONTENT } from '../helpers/content.ts';
import { sanitizeV4, toSave } from '../../../src/save/migrate.ts';
import { Game } from '../../../src/sim/game.ts';
import { DEFAULTS } from './shared.ts';

describe('the dungeon habit in the save (no version bump)', () => {
  it('a new hero has no history; it round-trips through the save', () => {
    expect(DEFAULTS.awayHabit).toEqual({ playMs: 0, dungeonMs: 0 });
    const g = new Game({ content: CONTENT, seed: 1, save: { ...DEFAULTS, awayHabit: { playMs: 5_000_000, dungeonMs: 1_200_000 } } });
    const saved = JSON.parse(JSON.stringify(toSave(g.player)));
    expect(saved.awayHabit).toEqual({ playMs: 5_000_000, dungeonMs: 1_200_000 });
    expect(sanitizeV4(saved, DEFAULTS, CONTENT).awayHabit).toEqual(saved.awayHabit);
    expect(new Game({ content: CONTENT, seed: 2, save: sanitizeV4(saved, DEFAULTS, CONTENT) }).player.awayHabit).toEqual(saved.awayHabit);
  });

  it('drops bad values: whole ms ≥ 0, a month at most, the dungeon time never over the play time', () => {
    const s = (awayHabit: unknown) => sanitizeV4({ ...DEFAULTS, awayHabit }, DEFAULTS).awayHabit;
    expect(s({ playMs: 1234.6, dungeonMs: 10 })).toEqual({ playMs: 1235, dungeonMs: 10 });
    expect(s({ playMs: -5, dungeonMs: 3 })).toEqual({ playMs: 0, dungeonMs: 0 });
    expect(s({ playMs: 1e15, dungeonMs: 1e16 })).toEqual({ playMs: 30 * 24 * 3_600_000, dungeonMs: 30 * 24 * 3_600_000 });
    expect(s({ playMs: 1000, dungeonMs: 5000 })).toEqual({ playMs: 1000, dungeonMs: 1000 });
    expect(s({ playMs: 'x', dungeonMs: NaN })).toEqual({ playMs: 0, dungeonMs: 0 });
    expect(s('nope')).toEqual({ playMs: 0, dungeonMs: 0 });
    expect(s(null)).toEqual({ playMs: 0, dungeonMs: 0 });
  });

  it('an older v4 save without it has no history', () => {
    const old: Record<string, unknown> = { ...DEFAULTS };
    delete old.awayHabit;
    expect(sanitizeV4(old, DEFAULTS).awayHabit).toEqual({ playMs: 0, dungeonMs: 0 });
  });
});
