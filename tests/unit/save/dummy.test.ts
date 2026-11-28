import { describe, expect, it } from 'vitest';
import { CONTENT } from '../helpers/content.ts';
import { sanitizeV4, toSave } from '../../../src/save/migrate.ts';
import { CONFIG } from '../../../src/sim/config.ts';
import { Game } from '../../../src/sim/game.ts';
import type { DummyTry } from '../../../src/sim/types.ts';
import { DEFAULTS } from './shared.ts';

const a = (n: number, over: Partial<DummyTry> = {}): DummyTry => ({ n, role: 'dps', spec: 'Givre', level: 30, boss: false, ms: 60_000, dealt: 9000, dps: 150, gs: 210, ...over });

describe('the training dummy’s tries in the save (issue #69, no version bump)', () => {
  it('a new hero has none; they round-trip through the save', () => {
    expect(DEFAULTS.dummyTries).toEqual([]);
    const tries = [a(4, { boss: true, level: 33 }), a(3)];
    const g = new Game({ content: CONTENT, seed: 1, save: { ...DEFAULTS, dummyTries: tries } });
    expect(g.player.dummyTries).toEqual(tries);
    const saved = JSON.parse(JSON.stringify(toSave(g.player)));
    expect(saved.dummyTries).toEqual(tries);
    expect(sanitizeV4(saved, DEFAULTS, CONTENT).dummyTries).toEqual(tries);
  });

  it('drops the bad tries, one per number, the newest first, at most CONFIG.dummy.tries', () => {
    const s = (dummyTries: unknown) => sanitizeV4({ ...DEFAULTS, dummyTries }, DEFAULTS).dummyTries;
    expect(s([a(1), a(2)]).map((t) => t.n)).toEqual([2, 1]);
    expect(s([a(2), a(2, { dps: 1 })])).toEqual([a(2)]);
    expect(s(Array.from({ length: 9 }, (_, i) => a(i + 1))).map((t) => t.n)).toEqual([9, 8, 7, 6, 5].slice(0, CONFIG.dummy.tries));
    expect(s([a(1, { role: 'bard' as DummyTry['role'] }), a(2, { dps: NaN }), a(3, { ms: -1 }), a(0), a(4, { spec: ' ' }), 'x', null])).toEqual([]);
    expect(s([a(1, { n: 2.6, ms: 10.4, dealt: 99.5, gs: 3.2 })])).toEqual([a(3, { ms: 10, dealt: 100, gs: 3 })]);
    expect(s('nope')).toEqual([]);
  });

  it('an older v4 save without it has none', () => {
    const old: Record<string, unknown> = { ...DEFAULTS };
    delete old.dummyTries;
    expect(sanitizeV4(old, DEFAULTS).dummyTries).toEqual([]);
  });
});
