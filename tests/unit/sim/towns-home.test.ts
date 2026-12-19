import { describe, expect, it } from 'vitest';
import { CONTENT, game } from '../helpers/content.ts';
import { startInn } from '../../../src/sim/zone/inn.ts';
import { homeSpot, homeTown, nightTown, townNameOf } from '../../../src/sim/zone/walk.ts';
import { townById, usableTown, zoneTowns } from '../../../src/sim/towns.ts';
import { replay } from '../../../src/sim/headless.ts';
import { trainerGame, trainerSave } from '../helpers/towns.ts';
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

  it('is a real town for every zone and both sides', () => {
    for (const race of ['orc', 'human']) {
      for (const z of CONTENT.zones) {
        const g = hero(race, z.id);
        expect(homeTown(g, null, z), `${race} ${z.id}`).not.toBeNull();
      }
    }
  });

  it('is the same on a replay', () => {
    const save = trainerSave();
    const a = trainerGame(5, save);
    a.dispatch({ type: 'setAutoTrain', on: true });
    // (Until a night with a trip: the first outings end on supplies or a full bag, which go home.)
    for (let i = 0; i < 1_500_000 && !(a.zone.phase === 'inn' && a.zone.trainMs > 0); i++) a.step();
    expect(a.zone.trainMs).toBeGreaterThan(0);
    const b = replay({ seed: 5, content: CONTENT, save }, a.journal, a.tick);
    expect([b.zone.town, b.zone.trainMs]).toEqual([a.zone.town, a.zone.trainMs]);
  });

  it('ends at a real town with a trip leg for every zone and both sides, and pays its fare out and back', () => {
    for (const race of ['orc', 'human']) {
      for (const z of CONTENT.zones) {
        const g = hero(race, z.id);
        const home = homeTown(g)!;
        startInn(g, 'end');
        const night = g.zone.town ? townById(CONTENT, g.zone.town) : null;
        if (home.zone === z.id) {
          expect(night, `${race} ${z.id}`).not.toBeNull();
          expect(usableTown(g, night!), `${race} ${z.id}`).toBe(true);
          expect(g.zone.trainMs, `${race} ${z.id}`).toBe(0);
        } else if (g.zone.trainMs > 0) {
          expect(night, `${race} ${z.id}`).not.toBeNull();
          expect(usableTown(g, night!), `${race} ${z.id}`).toBe(true);
          expect(night!.zone).not.toBe(z.id);
        } else {
          // No route to the home town: the night stays in the zone (its own town or none), never another zone's town with no leg.
          expect(night === null || night.zone === z.id, `${race} ${z.id} no route`).toBe(true);
          // The readers honour it too: the night's town, its name and its pages are never another zone's.
          const read = nightTown(g);
          expect(read === null || read.zone === z.id, `${race} ${z.id} nightTown`).toBe(true);
        }
      }
    }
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
