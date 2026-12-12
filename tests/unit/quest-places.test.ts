import { describe, expect, it } from 'vitest';
import { questById } from '../../src/sim/quests.ts';
import { planQuest } from '../../src/sim/zone/quests.ts';
import { placeSpots, remotePlace } from '../../src/sim/zone/walk.ts';
import { mapsOf, nextStepPlaces, placeCensus, questPlaces, reachOf, resolvePlaces, spotsIn, zonesOf, type StepPlaces } from '../../src/sim/zone/places.ts';
import type { Place } from '../../src/content/types.ts';
import type { ZoneTask } from '../../src/sim/zone/types.ts';
import { CONTENT, game } from './helpers/content.ts';

/*
 * Where the steps of a quest are done (issue #339, step 1): the places layer reads what the dump says, nothing else. The quests below are named for the case they cover; their
 * zones and spots are the dump's own (`src/content/world.json`).
 */

const def = (entry: number) => {
  const d = questById(CONTENT, `quest:${entry}`);
  if (!d) throw new Error(`no quest ${entry}`);
  return d;
};
const places = (entry: number) => questPlaces(CONTENT, def(entry));
const zones = (s: StepPlaces) => s.at.map((p) => p.zone);
const task = (entry: number, over: Partial<ZoneTask> = {}): ZoneTask => {
  const g = game(1);
  const plan = planQuest(g, def(entry), g.content.zones.find((z) => z.id === questPlaces(CONTENT, def(entry)).zone)!);
  return { plan, zone: questPlaces(CONTENT, def(entry)).zone!, got: [], tries: 0, turns: 0, ready: false, ...over };
};

describe('the places of a quest', () => {
  it('a plain kill quest of Elwynn Forest: every step in its zone, the kill at its camps', () => {
    const q = places(7);
    expect(q.zone).toBe('zone:12');
    expect(q.giver).toMatchObject({ kind: 'giver', status: 'placed' });
    expect(zones(q.giver)).toEqual(['zone:12']);
    expect(q.goals).toHaveLength(1);
    expect(q.goals[0]).toMatchObject({ kind: 'kill', goal: 0, status: 'placed' });
    expect(q.goals[0].at[0].spots).toHaveLength(4);
    expect(q.goals[0].at[0].spots[0]).toEqual([-8776, -147, 44, 18]);
    expect(zones(q.ender)).toEqual(['zone:12']);
    expect(q.giver.at[0].map).toBe(0);
    expect([q.giver, ...q.goals, q.ender].map((s) => reachOf(CONTENT, s, q.zone))).toEqual(['listed', 'listed', 'listed']);
  });

  it('a drop, a gathering and an exploration each have the spots of their own line', () => {
    expect(places(33).goals[0]).toMatchObject({ kind: 'drop', status: 'placed' });
    expect(places(33).goals[0].at[0].spots).toHaveLength(20);
    expect(places(3904).goals[0]).toMatchObject({ kind: 'object', status: 'placed' });
    expect(places(3904).goals[0].at[0].spots[0]).toEqual([-9071, -337, 45, 40]);
    expect(places(62).goals[0]).toMatchObject({ kind: 'explore', status: 'placed' });
    expect(places(62).goals[0].at[0].spots[0]).toEqual([-9844, 128, 10, 1]);
    // Three lines, three places.
    expect(places(3361).goals.map((s) => s.kind)).toEqual(['object', 'object', 'object']);
    expect(places(3361).goals.map((s) => s.at[0].spots[0])).toEqual([[-6375, 774, 0, 1], [-6504, 680, 0, 1], [-6480, 505, 0, 1]]);
  });

  it('a delivery: its bring line has no place of its own, its ender is where the dump puts it', () => {
    const q = places(16);
    expect(q.goals).toEqual([{ role: 'goal', kind: 'bring', goal: 0, status: 'free', at: [] }]);
    expect(zones(q.ender)).toEqual(['zone:12']);
    expect(q.ender.at[0].spots).toEqual(q.giver.at[0].spots);
  });

  it('a quest given by an item, and one given by an object: the giver says what it is', () => {
    expect(places(123).giver).toMatchObject({ kind: 'giver-drop', status: 'placed' });
    expect(places(123).giver.at[0].spots).toHaveLength(19);
    expect(places(176).giver).toMatchObject({ kind: 'giver-object', status: 'placed' });
    expect(places(176).goals[0]).toMatchObject({ kind: 'drop', status: 'placed' });
  });

  it('a delivery to a capital: the ender stands outside every zone, on its continent', () => {
    const q = places(831);
    expect(q.zone).toBe('zone:14');
    expect(q.giver.at).toMatchObject([{ zone: 'zone:14', map: 1 }]);
    expect(q.ender.at).toMatchObject([{ zone: null, map: 1 }]);
    expect(q.ender.at[0].spots[0]).toEqual([1939, -4134, 0, 1]);
    expect(reachOf(CONTENT, q.ender, q.zone)).toBe('capital');
    expect(zonesOf([q.giver, q.ender])).toEqual(['zone:14']);
    expect(mapsOf([q.giver, q.ender])).toEqual([1]);
  });

  it("Stormpike's Deciphering (554): listed under Alterac, given in Hillsbrad, handed in in Dun Morogh", () => {
    const q = places(554);
    expect(q.zone).toBe('zone:36');
    expect(q.giver.at).toMatchObject([{ zone: 'zone:267', map: 0 }]);
    expect(q.goals.map((s) => s.status)).toEqual(['free']);
    expect(q.ender.at).toMatchObject([{ zone: 'zone:1', map: 0 }]);
    expect(zonesOf([q.giver, ...q.goals, q.ender])).toEqual(['zone:267', 'zone:1']);
    expect(reachOf(CONTENT, q.giver, q.zone)).toBe('otherZone');
    expect(reachOf(CONTENT, q.ender, q.zone)).toBe('otherZone');
  });

  it("Cortello's Riddle (625): given by an object in the Swamp of Sorrows, handed in across the sea in Dustwallow Marsh", () => {
    const q = places(625);
    expect(q.zone).toBe('zone:33');
    expect(q.giver).toMatchObject({ kind: 'giver-object', status: 'placed' });
    expect(q.giver.at).toMatchObject([{ zone: 'zone:8', map: 0 }]);
    expect(q.goals).toEqual([]);
    expect(q.ender.at).toMatchObject([{ zone: 'zone:15', map: 1 }]);
    expect(reachOf(CONTENT, q.ender, q.zone)).toBe('otherZoneMap');
  });

  it('a quest of one continent given and ended on the other (942)', () => {
    const q = places(942);
    expect(q.zone).toBe('zone:148');
    expect(q.giver.at).toMatchObject([{ zone: 'zone:141', map: 1 }]);
    expect(q.ender.at).toMatchObject([{ zone: 'zone:11', map: 0 }]);
    expect(mapsOf([q.giver, q.ender])).toEqual([1, 0]);
    expect(reachOf(CONTENT, q.ender, q.zone)).toBe('otherZoneMap');
  });

  it('a goal worked in another zone than the listed one (8286)', () => {
    const q = places(8286);
    expect(q.zone).toBe('zone:1377');
    expect(q.goals[0]).toMatchObject({ kind: 'explore', status: 'placed' });
    expect(zones(q.goals[0])).toEqual(['zone:440']);
    expect(reachOf(CONTENT, q.goals[0], q.zone)).toBe('otherZone');
  });

  it('what the dump gives no place for is reported, never guessed', () => {
    const none = places(934);
    expect(none.giver).toMatchObject({ kind: 'giver', status: 'unplaced', at: [] });
    expect(none.ender).toMatchObject({ kind: 'ender', status: 'unplaced', at: [] });
    const use = places(2561);
    expect(use.goals.map((s) => s.status)).toEqual(['placed', 'unplaced']);
    expect(use.goals[1]).toMatchObject({ kind: 'use', at: [] });
    const escort = places(863);
    expect(escort.goals[0]).toMatchObject({ kind: 'escort', status: 'unplaced', at: [] });
    expect(escort.giver.at).toMatchObject([{ zone: 'zone:331' }]);
    expect(places(2561).goals[1].at).toEqual([]);
  });

  it('a talk quest has no goal: the giver and the ender only', () => {
    const q = places(783);
    expect(q.goals).toEqual([]);
    expect(q.giver.status).toBe('placed');
    expect(q.ender.status).toBe('placed');
  });
});

describe('where the next step of a quest is done', () => {
  const g = game(1);

  it('a quest not taken yet: its giver', () => {
    expect(nextStepPlaces(g, def(554))).toEqual([places(554).giver]);
    expect(nextStepPlaces(g, def(554))[0].role).toBe('giver');
  });

  it('a quest in progress: the lines not met yet, a bring line met by the items it gave', () => {
    // 2561 asks a kill then a use: with the kill done, the use is left (a line the dump gives no place for).
    const t = task(2561, { got: [1, 0] });
    const next = nextStepPlaces(g, t);
    expect(next.map((s) => s.kind)).toEqual(['use']);
    expect(next[0].status).toBe('unplaced');
    // Nothing done: the kill first, and the use after it (both lines are open).
    expect(nextStepPlaces(g, task(2561)).map((s) => s.kind)).toEqual(['kill', 'use']);
    expect(nextStepPlaces(g, task(2561))[0].at[0].spots.length).toBeGreaterThan(0);
  });

  it('a quest ready, or with nothing but a delivery left: its ender', () => {
    const ready = nextStepPlaces(g, task(7, { done: true }));
    expect(ready).toEqual([places(7).ender]);
    const deliver = nextStepPlaces(g, task(554));
    expect(deliver).toEqual([places(554).ender]);
    expect(zonesOf(deliver)).toEqual(['zone:1']);
  });
});

describe('the places layer agrees with the loop\'s own readers', () => {
  it('placeSpots and remotePlace of a zone read what the layer reads, for every quest of the world', () => {
    const g = game(1);
    let checked = 0;
    for (const zd of CONTENT.zones) {
      for (const q of zd.quests) {
        const qp = questPlaces(CONTENT, q);
        const lists: [StepPlaces, readonly Place[] | undefined][] = [
          [qp.giver, q.at?.giver],
          [qp.ender, q.at?.ender],
          ...qp.goals.map((s, i): [StepPlaces, readonly Place[] | undefined] => [s, (q.goals![i] as { at?: Place[] }).at]),
        ];
        for (const [step, raw] of lists) {
          // Every zone the step names, and one it does not: the same spots as the loop's reader gives with that zone as the hero's.
          for (const z of [...zonesOf([step]), zd.id]) {
            expect(spotsIn([step], z)).toEqual(placeSpots(g, raw, zd.id, z));
            const remote = remotePlace(g, raw, zd.id, z);
            if (spotsIn([step], z).length) expect(remote).toBeNull();
            else if (resolvePlaces(CONTENT, raw, zd.id).some((p) => p.zone !== z)) expect(remote).not.toBeNull();
            checked++;
          }
        }
      }
    }
    expect(checked).toBeGreaterThan(5000);
  });

  it('every place has a continent, and every zone it names is the world\'s', () => {
    const ids = new Set(CONTENT.zones.map((z) => z.id));
    for (const zd of CONTENT.zones)
      for (const q of zd.quests) {
        const qp = questPlaces(CONTENT, q);
        for (const s of [qp.giver, ...qp.goals, qp.ender]) {
          for (const p of s.at) {
            expect(p.spots.length).toBeGreaterThan(0);
            expect(p.map, `${q.id} ${s.kind}`).not.toBeNull();
            if (p.zone) expect(ids.has(p.zone), `${q.id} ${p.zone}`).toBe(true);
          }
          expect(s.status === 'placed').toBe(s.at.length > 0);
        }
      }
  });
});

describe('the census of the world', () => {
  // The numbers written in docs/sim/outing.md (« Where a quest's steps stand »): a change to the world or to the reader moves them, and the doc is updated with them.
  it('alliance', () => {
    const c = placeCensus(CONTENT, 'alliance');
    expect([c.quests, c.away, c.unplaced]).toEqual([1129, 266, 53]);
    expect(c.byKind.giver).toEqual({ listed: 838, otherZone: 95, otherZoneMap: 23, unplaced: 34 });
    expect(c.byKind.ender).toEqual({ listed: 915, otherZone: 159, otherZoneMap: 47, unplaced: 8 });
    expect(c.byKind.kill).toEqual({ listed: 254, unplaced: 3 });
    expect(c.byKind.drop).toEqual({ listed: 383, unplaced: 9 });
  });
  it('horde', () => {
    const c = placeCensus(CONTENT, 'horde');
    expect([c.quests, c.away, c.unplaced]).toEqual([995, 213, 57]);
    expect(c.byKind.giver).toEqual({ listed: 764, otherZone: 66, otherZoneMap: 19, capital: 5, capitalMap: 1, unplaced: 29 });
    expect(c.byKind.ender).toEqual({ listed: 831, otherZone: 114, otherZoneMap: 34, capital: 11, unplaced: 5 });
  });
});
