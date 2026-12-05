import { describe, expect, it } from 'vitest';
import { CONTENT } from '../helpers/content.ts';
import { sanitizeV4, toSave } from '../../../src/save/migrate.ts';
import { Game } from '../../../src/sim/game.ts';
import { DEFAULTS } from './shared.ts';

describe('the battlegrounds in the save (no version bump)', () => {
  const s = (bg: unknown) => sanitizeV4({ ...DEFAULTS, bg }, DEFAULTS).bg;

  it('round-trips the deserter wait', () => {
    expect(DEFAULTS.bg).toEqual({ deserterMs: 0 });
    const g = new Game({ content: CONTENT, seed: 1, save: { ...DEFAULTS, bg: { deserterMs: 420_000 } } });
    expect(g.player.bg.deserterMs).toBe(420_000);
    const saved = JSON.parse(JSON.stringify(toSave(g.player)));
    expect(saved.bg).toEqual({ deserterMs: 420_000 });
    expect(sanitizeV4(saved, DEFAULTS, CONTENT).bg).toEqual({ deserterMs: 420_000 });
  });

  it('coerces a missing, negative, huge or non-number value', () => {
    expect(s(undefined)).toEqual({ deserterMs: 0 });
    expect(s('x')).toEqual({ deserterMs: 0 });
    expect(s({})).toEqual({ deserterMs: 0 });
    expect(s({ deserterMs: -5 })).toEqual({ deserterMs: 0 });
    expect(s({ deserterMs: '900' })).toEqual({ deserterMs: 0 });
    expect(s({ deserterMs: NaN })).toEqual({ deserterMs: 0 });
    expect(s({ deserterMs: 1e12 })).toEqual({ deserterMs: 900_000 });
  });

  it('an old save without the field loads with none', () => {
    const old: Record<string, unknown> = { ...DEFAULTS };
    delete old.bg;
    expect(sanitizeV4(old, DEFAULTS).bg).toEqual({ deserterMs: 0 });
  });
});
