import { describe, expect, it } from 'vitest';
import { gaveUpBy, type EndedRun } from '../../tools/balance/lib.ts';

/*
 * The balance report's give-up breakdown (tools/balance/lib.ts gaveUpBy): hand-built runs, no simulation.
 */

const runs: EndedRun[] = [
  { dungeon: 'a', tank: 'Guerrier', heal: 'Prêtre', gaveUp: true },
  { dungeon: 'a', tank: 'Guerrier', heal: 'Druide', gaveUp: false },
  { dungeon: 'b', tank: 'Paladin', heal: 'Prêtre', gaveUp: true },
  { dungeon: 'b', tank: null, heal: null, gaveUp: false },
] as EndedRun[];

describe('gaveUpBy', () => {
  it('counts the runs and the give-ups of each seat and dungeon', () => {
    const g = gaveUpBy(runs);
    expect(Object.fromEntries(g.tank)).toEqual({ Guerrier: { runs: 2, gaveUp: 1 }, Paladin: { runs: 1, gaveUp: 1 } });
    expect(Object.fromEntries(g.heal)).toEqual({ Druide: { runs: 1, gaveUp: 0 }, Prêtre: { runs: 2, gaveUp: 2 } });
    expect(Object.fromEntries(g.dungeon)).toEqual({ a: { runs: 2, gaveUp: 1 }, b: { runs: 2, gaveUp: 1 } });
  });
  it('skips an empty seat but counts the dungeon', () => {
    const g = gaveUpBy([{ dungeon: 'x', tank: null, heal: null, gaveUp: true }]);
    expect(g.tank.size).toBe(0);
    expect(g.heal.size).toBe(0);
    expect(g.dungeon.get('x')).toEqual({ runs: 1, gaveUp: 1 });
  });
  it('is sorted by key whatever the input order', () => {
    const g = gaveUpBy([...runs].reverse());
    expect([...g.tank.keys()]).toEqual([...gaveUpBy(runs).tank.keys()]);
    expect([...g.heal.keys()]).toEqual(['Druide', 'Prêtre']);
    expect([...g.dungeon.keys()]).toEqual(['a', 'b']);
  });
  it('gives empty maps for no runs', () => {
    const g = gaveUpBy([]);
    expect([g.tank.size, g.heal.size, g.dungeon.size]).toEqual([0, 0, 0]);
  });
});
