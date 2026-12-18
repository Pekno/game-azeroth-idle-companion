import { describe, expect, it } from 'vitest';
import { CONTENT } from '../helpers/content.ts';
import { CITIES } from '../../../src/content/types.ts';
import { buildTowns } from '../../../src/sim/towns.ts';

/* The towns (sim/towns.ts, issue #502): the capitals, the inns and the flight masters' camps, on the real world. */

const towns = buildTowns(CONTENT);
const named = (name: string) => towns.filter((t) => t.name === name);

describe('buildTowns', () => {
  it('makes one city town for each of the six capitals, the side holding a class trainer of every class its races play', () => {
    const cities = towns.filter((t) => t.kind === 'city');
    expect(cities.map((t) => t.city).sort()).toEqual([...CITIES].sort());
    const trained = (c: (typeof cities)[number]) => c.people.flatMap((p) => (p.trains && typeof p.trains === 'object' && 'class' in p.trains ? [p.trains.class] : []));
    for (const side of ['alliance', 'horde'] as const) {
      const seen = new Set(cities.filter((c) => c.side === side).flatMap(trained));
      const races = CONTENT.races.filter((r) => r.faction === side);
      for (const k of Object.keys(CONTENT.classes)) {
        if (races.some((r) => (r.classes ?? [k]).includes(k as never))) expect(seen.has(k), `${side} lacks ${k}`).toBe(true);
      }
    }
    for (const c of cities) expect(trained(c).length, c.name).toBeGreaterThan(0);
  });

  it('makes an inn town of each innkeeper outside the capitals', () => {
    const inns = CONTENT.zones.flatMap((z) => (z.people ?? []).filter((p) => p.roles.includes('innkeeper') && !p.city));
    expect(towns.filter((t) => t.kind === 'inn')).toHaveLength(inns.length);
    expect(new Set(towns.map((t) => t.id)).size).toBe(towns.length);
  });

  it("puts Lakeshire's flight master in its innkeeper's town", () => {
    const lake = towns.find((t) => t.kind === 'inn' && t.name.startsWith('Lakeshire'));
    expect(lake).toBeDefined();
    expect(lake!.people.some((p) => p.roles.includes('flight'))).toBe(true);
    expect(towns.some((t) => t.kind === 'flight' && t.name.startsWith('Lakeshire'))).toBe(false);
  });

  it("makes Zoram'gar Outpost, Rut'theran Village and Marshal's Refuge flight towns", () => {
    for (const n of ["Zoram'gar Outpost", "Rut'theran Village", "Marshal's Refuge"]) {
      const t = named(n);
      expect(t.length, n).toBeGreaterThan(0);
      expect(t.every((x) => x.kind === 'flight'), n).toBe(true);
    }
  });

  it('is memoized', () => {
    expect(buildTowns(CONTENT)).toBe(towns);
  });
});
