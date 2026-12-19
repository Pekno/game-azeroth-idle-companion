import { describe, expect, it } from 'vitest';
import { CONTENT } from '../helpers/content.ts';
import { CITIES } from '../../../src/content/types.ts';
import { game } from '../helpers/content.ts';
import { buildTowns, nearestTown, townPages, townById, zoneTowns, usableTown } from '../../../src/sim/towns.ts';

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

describe('town pages and lookups', () => {
  const horde = (cls: string, zone: string) => game(1, { race: 'orc', cls, zone } as never);
  const pagesAt = (g: ReturnType<typeof game>, name: string) => townPages(g, named(name).find((t) => usableTown(g, t))!);

  it("has no trainer page for a warrior at the Crossroads and has one at Razor Hill's inn", () => {
    const g = horde('Guerrier', 'zone:17');
    expect(pagesAt(g, 'Crossroads')).not.toContain('trainer');
    expect(pagesAt(horde('Guerrier', 'zone:14'), 'Innkeeper Grosk')).toContain('trainer');
    expect(pagesAt(horde('Mage', 'zone:14'), 'Innkeeper Grosk')).not.toContain('trainer');
  });

  it('gives the Horde a repair town in Westfall and in Western Plaguelands', () => {
    const g = horde('Guerrier', 'zone:40');
    for (const z of ['zone:40', 'zone:28']) {
      expect(zoneTowns(CONTENT, z).some((t) => t.kind === 'repair' && usableTown(g, t)), z).toBe(true);
    }
  });

  it('sends a Horde hero of Redridge Mountains to a town of another zone', () => {
    const g = horde('Guerrier', 'zone:44');
    expect(zoneTowns(CONTENT, 'zone:44').some((t) => usableTown(g, t))).toBe(false);
    const t = nearestTown(g, [0, 0], 'zone:44', null);
    expect(t).not.toBeNull();
    expect(t!.zone).not.toBe('zone:44');
    expect(townById(CONTENT, t!.id)).toBe(t);
  });

  it('opens guild, quartermaster, dummy and trainer in every capital, and the last two nowhere else', () => {
    const cls: Record<string, string> = { horde: 'Guerrier', alliance: 'Guerrier' };
    for (const c of towns.filter((t) => t.kind === 'city')) {
      const g = game(1, { race: c.side === 'horde' ? 'orc' : 'humain', cls: cls[c.side!] } as never);
      const pages = townPages(g, c);
      for (const p of ['guild', 'quartermaster', 'dummy', 'trainer']) expect(pages, `${c.name} ${p}`).toContain(p);
    }
    const g = horde('Guerrier', 'zone:14');
    for (const t of towns.filter((x) => x.kind !== 'city')) {
      const pages = townPages(g, t);
      expect(pages).not.toContain('dummy');
      expect(pages).not.toContain('quartermaster');
    }
  });
});
