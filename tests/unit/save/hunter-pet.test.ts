import { describe, expect, it } from 'vitest';
import { CONTENT } from '../helpers/content.ts';
import { sanitizeV4 } from '../../../src/save/migrate.ts';
import { DEFAULTS } from './shared.ts';

const tame = Object.values(CONTENT.creatures).find((c) => c.tame)!.id;
const s = (hunterPet: unknown, content = CONTENT) => sanitizeV4({ ...DEFAULTS, hunterPet }, DEFAULTS, content).hunterPet;

describe('the hunter’s pet in the save (no version bump)', () => {
  it('a new hero has none; a valid one is kept', () => {
    expect(DEFAULTS.hunterPet).toBeNull();
    expect(s({ creature: tame, level: 12, xp: 0.25 })).toEqual({ creature: tame, level: 12, xp: 0.25 });
  });

  it('coerces garbage to null (the race’s beast) or to the nearest valid value', () => {
    expect(s(null)).toBeNull();
    expect(s('nope')).toBeNull();
    expect(s({ creature: 'npc:0', level: 12, xp: 0 })).toBeNull();
    const notTame = Object.values(CONTENT.creatures).find((c) => !c.tame)!.id;
    expect(s({ creature: notTame, level: 12, xp: 0 })).toBeNull();
    expect(s({ creature: tame, level: 'x', xp: 0 })).toBeNull();
    expect(s({ creature: tame, level: 99, xp: 3 })).toMatchObject({ level: 60 });
    expect(s({ creature: tame, level: 99, xp: 3 })!.xp).toBeLessThan(1);
    expect(s({ creature: tame, level: 0.2, xp: -1 })).toEqual({ creature: tame, level: 1, xp: 0 });
  });

  it('an older save without it gets null', () => {
    const old: Record<string, unknown> = { ...DEFAULTS };
    delete old.hunterPet;
    expect(sanitizeV4(old, DEFAULTS, CONTENT).hunterPet).toBeNull();
  });
});
