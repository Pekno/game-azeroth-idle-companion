import { describe, expect, it } from 'vitest';
import { CONTENT } from './helpers/content.ts';
import { NO_POSITIONS } from './helpers/no-positions.ts';
import { startAtFor, validateContent } from '../../src/content/index.ts';
import type { Content } from '../../src/content/types.ts';

/*
 * Where a race starts (issue #285, 2026-12-08): the dump's playercreateinfo in the world, as `hero.startAt` (race → [x, y]), checked against the real world: each
 * race starts in its own valley, inside its start zone's picture, within a few hundred yards of its first quest giver and far from the zone's inn.
 */

const dist = (a: readonly number[], b: readonly number[]): number => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** The yards from the spot to the nearest giver of a quest of the zone for the race's side (a spot of `quest.at.giver`). */
function nearestGiver(content: Content, zoneId: string, side: string, at: readonly number[]): number {
  const zone = content.zones.find((z) => z.id === zoneId)!;
  let best = Infinity;
  for (const q of zone.quests) {
    if (q.side && q.side !== side) continue;
    for (const p of q.at?.giver ?? []) for (const s of p.at) best = Math.min(best, dist(at, s));
  }
  return best;
}

const sideOf = (race: string): string => CONTENT.races.find((r) => r.id === race)!.faction;

describe('the starting spots of the real world', () => {
  const START = CONTENT.hero.startAt!;

  it('has one for every race, rounded to the yard, as the dump gives it', () => {
    expect(START).toBeDefined();
    expect(Object.keys(START).sort()).toEqual(CONTENT.races.map((r) => r.id).sort());
    // playercreateinfo: Coldridge Valley (dwarf, gnome), Northshire (human), the Valley of Trials (orc, troll), Shadowglen, Deathknell, Camp Narache.
    expect(START.nain).toEqual([-6240, 331]);
    expect(START.gnome).toEqual([-6240, 331]);
    expect(START.humain).toEqual([-8950, -132]);
    expect(START.orc).toEqual([-619, -4252]);
    expect(START.troll).toEqual([-619, -4252]);
    expect(START['elfe-de-la-nuit']).toEqual([10311, 831]);
    expect(START['mort-vivant']).toEqual([1676, 1677]);
    expect(START.tauren).toEqual([-2918, -258]);
    // Classic starts every class of a race together: no class has a spot of its own.
    expect(CONTENT.hero.startAtClass).toBeUndefined();
  });

  it('lies inside the start zone’s picture, on its continent', () => {
    for (const [race, at] of Object.entries(START)) {
      const zone = CONTENT.zones.find((z) => z.id === CONTENT.hero.startZone[race])!;
      const b = zone.extent!.box;
      expect(at[0], race).toBeGreaterThanOrEqual(b[0]);
      expect(at[0], race).toBeLessThanOrEqual(b[2]);
      expect(at[1], race).toBeGreaterThanOrEqual(b[1]);
      expect(at[1], race).toBeLessThanOrEqual(b[3]);
    }
  });

  it('is within a short walk of the first quest giver, and nearer to it than to the zone’s inn', () => {
    for (const [race, at] of Object.entries(START)) {
      const zone = CONTENT.zones.find((z) => z.id === CONTENT.hero.startZone[race])!;
      const giver = nearestGiver(CONTENT, zone.id, sideOf(race), at);
      // « A dwarf of gnome spawn at like 1 meter of his first few quests »: the first giver is a few dozen yards away.
      expect(giver, race).toBeLessThan(100);
      const inns = (zone.places?.inns ?? []).filter((i) => !i.side || i.side === sideOf(race));
      const inn = Math.min(...inns.map((i) => dist(at, i.at)));
      expect(giver, race).toBeLessThan(inn);
    }
  });

  it('is what startAtFor gives, for a race and a class', () => {
    for (const race of CONTENT.races.map((r) => r.id)) expect(startAtFor(CONTENT, race, Object.keys(CONTENT.classSpells)[0])).toEqual(START[race]);
  });
});

describe('the validation of the starting spots', () => {
  it('has none in a world with no positions, and fails on one there', () => {
    expect(startAtFor(NO_POSITIONS, 'nain', 'Guerrier')).toBeNull();
    const c = structuredClone(NO_POSITIONS) as Content;
    c.hero.startAt = { nain: [0, 0] };
    expect(validateContent(c).some((e) => e.includes('no zone extent has no start spots'))).toBe(true);
  });

  it('fails on a spot outside the start zone’s picture, on a non-pair and on an unknown class', () => {
    const c = structuredClone(CONTENT) as Content;
    c.hero.startAt = { ...c.hero.startAt!, nain: [0, 0] };
    expect(validateContent(c).some((e) => e.startsWith('hero.startAt.nain') && e.includes('outside the start zone'))).toBe(true);
    const d = structuredClone(CONTENT) as Content;
    (d.hero.startAt as Record<string, unknown>).nain = [1];
    expect(validateContent(d).some((e) => e.startsWith('hero.startAt.nain') && e.includes('expected [x, y]'))).toBe(true);
    const e = structuredClone(CONTENT) as Content;
    e.hero.startAtClass = { nain: { Inconnue: [-6240, 331] } };
    expect(validateContent(e).some((m) => m.includes('hero.startAtClass.nain.Inconnue') && m.includes('unknown class'))).toBe(true);
    const ok = structuredClone(CONTENT) as Content;
    ok.hero.startAtClass = { nain: { Guerrier: [-6200, 300] } };
    expect(validateContent(ok)).toEqual([]);
  });
});
