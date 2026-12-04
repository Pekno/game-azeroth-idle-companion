import { describe, expect, it } from 'vitest';
import { CONTENT } from '../helpers/content.ts';
import { sanitizeV4, toSave } from '../../../src/save/migrate.ts';
import { Game } from '../../../src/sim/game.ts';
import { DEFAULTS } from './shared.ts';

const ZERO = { week: '', kills: 0, points: 0, rp: 0, best: 0, last: null };

describe('the honor in the save (no version bump)', () => {
  it('a new hero has none; a valid one round-trips', () => {
    expect(DEFAULTS.honor).toEqual(ZERO);
    const honor = { week: '2026-W49', kills: 20, points: 1240, rp: 5200, best: 4, last: { week: '2026-W48', kills: 30, points: 2000, standing: 612, earned: 2900, decay: 2380, was: 5 } };
    const g = new Game({ content: CONTENT, seed: 1, save: { ...DEFAULTS, honor } });
    const saved = JSON.parse(JSON.stringify(toSave(g.player)));
    expect(saved.honor).toEqual(honor);
    expect(sanitizeV4(saved, DEFAULTS, CONTENT).honor).toEqual(honor);
    expect(new Game({ content: CONTENT, seed: 2, save: sanitizeV4(saved, DEFAULTS, CONTENT) }).player.honor).toEqual(honor);
  });

  it('coerces garbage', () => {
    const s = (honor: unknown) => sanitizeV4({ ...DEFAULTS, honor }, DEFAULTS).honor;
    expect(s({ week: 'x'.repeat(41), kills: -3, points: 12.6, rp: 'a', best: 99, last: 5 })).toEqual({ week: '', kills: 0, points: 13, rp: 0, best: 14, last: null });
    expect(s({ last: { week: 3, kills: NaN, was: 40 } }).last).toEqual({ week: '', kills: 0, points: 0, standing: 0, earned: 0, decay: 0, was: 14 });
    expect(s('nope')).toEqual(ZERO);
    expect(s(null)).toEqual(ZERO);
  });

  it('an older v4 save without it gets zeros', () => {
    const old: Record<string, unknown> = { ...DEFAULTS };
    delete old.honor;
    expect(sanitizeV4(old, DEFAULTS).honor).toEqual(ZERO);
  });
});
