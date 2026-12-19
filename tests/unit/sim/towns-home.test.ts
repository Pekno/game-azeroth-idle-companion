import { describe, expect, it } from 'vitest';
import { CONTENT, game } from '../helpers/content.ts';
import { startInn } from '../../../src/sim/zone/inn.ts';
import { homeSpot, homeTown, townNameOf } from '../../../src/sim/zone/walk.ts';
import { townById, usableTown, zoneTowns } from '../../../src/sim/towns.ts';
import { outingSave, resumeOuting } from '../../../src/sim/resume.ts';

/* Home and the night's town (issue #502): the home is a town, the night's town is `ZoneState.town`. */

const hero = (race: string, zone: string, cls = 'Guerrier') => game(1, { race, cls, zone } as never);

describe('the home town', () => {
  it('is an inn town of the zone for a Horde hero in Durotar, and the night names it', () => {
    const g = hero('orc', 'zone:14');
    startInn(g, 'end');
    const t = townById(CONTENT, g.zone.town!);
    expect(t).not.toBeNull();
    expect(['inn', 'city']).toContain(t!.kind);
    expect(t!.zone).toBe('zone:14');
    expect(usableTown(g, t!)).toBe(true);
    expect(townNameOf(g)).toBe(t!.name);
  });

  it('is the repairer camp for a Horde hero in Westfall, and the hero is put there', () => {
    const g = hero('orc', 'zone:40');
    const t = homeTown(g)!;
    expect(t.kind).toBe('repair');
    expect(t.zone).toBe('zone:40');
    expect(homeSpot(g).at).toEqual(t.at);
    startInn(g, 'end');
    expect(g.zone.town).toBe(t.id);
  });

  it('is a town of another zone where the side has none in this one', () => {
    const g = hero('orc', 'zone:44');
    expect(zoneTowns(CONTENT, 'zone:44').some((t) => usableTown(g, t))).toBe(false);
    const t = homeTown(g)!;
    expect(t.zone).not.toBe('zone:44');
    startInn(g, 'end');
    expect(g.zone.town).toBe(t.id);
  });

  it('is one real trip, not the old graveyard, where the side has no town in the zone', () => {
    const g = hero('orc', 'zone:44');
    g.player.gold = 100_000;
    const gold = g.player.gold;
    startInn(g, 'end');
    expect(townById(CONTENT, g.zone.town!)!.zone).not.toBe('zone:44');
    expect(g.zone.trainMs).toBeGreaterThan(0);
    expect(g.player.gold).toBeLessThanOrEqual(gold);
  });

  it('ends at a real town, with a trip, for every zone and both sides', () => {
    for (const race of ['orc', 'human']) {
      for (const z of CONTENT.zones) {
        const g = hero(race, z.id);
        g.player.gold = 100_000;
        startInn(g, 'end');
        const t = townById(CONTENT, g.zone.town!);
        expect(t, `${race} ${z.id}`).not.toBeNull();
        // (A Horde hero on Teldrassil's island has no transport off it: the one pair with no way.)
        if (t!.zone !== z.id && !(race === 'orc' && z.id === 'zone:141')) expect(g.zone.trainMs, `${race} ${z.id}`).toBeGreaterThan(0);
      }
    }
  });

  it('is a real town for every zone and both sides', () => {
    for (const race of ['orc', 'human']) {
      for (const z of CONTENT.zones) {
        const g = hero(race, z.id);
        expect(homeTown(g, null, z), `${race} ${z.id}`).not.toBeNull();
      }
    }
  });

  it('is the same in a second game of the same seed', () => {
    const a = hero('orc', 'zone:14');
    const b = hero('orc', 'zone:14');
    startInn(a, 'end');
    startInn(b, 'end');
    expect(a.zone.town).toBe(b.zone.town);
  });
});

describe("the night's town in the save", () => {
  it('is saved in the inn state', () => {
    const g = hero('orc', 'zone:14');
    startInn(g, 'end');
    const s = outingSave(g)!;
    expect(s.town).toBe(g.zone.town);
    expect(s.town).toMatch(/^town:/);
    // Loaded again: the same town; an id the world no longer holds is none, not a crash.
    const b = hero('orc', 'zone:14');
    resumeOuting(b, s);
    expect(b.zone.town).toBe(g.zone.town);
    const c = hero('orc', 'zone:14');
    resumeOuting(c, { ...s, town: 'town:inn:99999999' });
    expect(c.zone.town).toBeNull();
  });
});
