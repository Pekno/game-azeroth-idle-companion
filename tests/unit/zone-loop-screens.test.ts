import { describe, expect, it, vi } from 'vitest';
import type { Spot } from '../../src/content/types.ts';
import type { Game } from '../../src/sim/game.ts';
import { flightMarksOf, planQuest, type RouteLeg, type ZoneTask } from '../../src/sim/zone.ts';
import { travelLines } from '../../src/ui/offline-travel.ts';
import { byWhere, whereOf, whereText } from '../../src/ui/quest-where.ts';
import { fareText, stageTime, stagesOfLegs, tripView, wayText } from '../../src/ui/route-text.ts';
import { game } from './helpers/content.ts';

vi.mock('../../src/assets/index.ts', () => {
  const pic = (...a: unknown[]) => `pic:${String(a[0])}`;
  return new Proxy({}, { has: (_, k) => k !== 'then', get: (_, k) => (k === 'then' ? undefined : pic) });
});

/*
 * The zone loop's screens (issue #339, step 4): a route read as stages (a flight through several lines is one stage, its stops named), the trip under way with its clock's marks and its fare,
 * where each quest's next step is worked (the tracker's and the log's grouping, the step the dump gives no place for), and the offline summary's travel lines.
 */

const ZONE = 'zone:14';
const hero = (level = 12): Game => game(1, { v: 4, name: 'Testeur', race: 'troll', gender: 'f', cls: 'Mage', level, xp: 0, zone: ZONE } as never);

const LEGS: RouteLeg[] = [
  { kind: 'walk', ms: 20_000, from: 'Razor Hill', to: 'Orgrimmar' },
  { kind: 'fly', ms: 120_000, from: 'Orgrimmar', to: 'Crossroads', fare: 100, learn: ['taxi:25'] },
  { kind: 'fly', ms: 90_000, from: 'Crossroads', to: 'Ratchet', fare: 50 },
  { kind: 'wait', ms: 60_000, from: 'Ratchet', to: 'Booty Bay', by: 'ship' },
  { kind: 'ride', ms: 150_000, from: 'Ratchet', to: 'Booty Bay', by: 'ship' },
];

describe('a route as stages', () => {
  it('makes one stage of the flights that follow each other, the masters flown through are its stops', () => {
    const st = stagesOfLegs(LEGS);
    expect(st.map((s) => s.kind)).toEqual(['walk', 'fly', 'wait', 'ride']);
    expect(st[1].text).toBe('Vol : Orgrimmar → Crossroads → Ratchet');
    expect(st[1].ms).toBe(210_000);
    expect(st[1].learn).toEqual(['taxi:25']);
    expect(st[2].text).toBe('Au quai de Ratchet : bateau pour Booty Bay');
    expect(st[3].label).toBe('Bateau');
  });

  it('puts the trip under way on its stages: behind, now, to come, the fare and the arrival', () => {
    const g = hero();
    const to = g.content.zones.find((z) => z.id !== g.player.zone)!;
    const z = g.zone;
    z.travel = { to: to.id, route: { ms: LEGS.reduce((s, l) => s + l.ms, 0), fare: 150, paid: true, legs: LEGS } };
    z.walk = 0;
    z.phase = 'travel';
    const M = flightMarksOf(g);
    z.t = M.fly + 20_000 + 30_000;
    const v = tripView(g)!;
    expect(v.stages.map((s) => s.state)).toEqual(['done', 'done', 'done', 'now', 'next', 'next', 'next']);
    expect(v.stages[0].kind).toBe('lead');
    expect(v.stages.at(-1)!.kind).toBe('arrive');
    expect(v.now).toBe(3);
    expect(v.stages[3].text).toBe('Vol : Orgrimmar → Crossroads → Ratchet');
    expect(v.left).toBeGreaterThan(0);
    expect(fareText(v)).toMatch(/^Payé : /);
    // A figure never parts from its unit at a line's end: the fare's and the durations' spaces are non-breaking.
    expect(fareText({ fare: 1190, paid: true })).toBe('Payé : 11 pa 90 pc');
    expect(stageTime(126_000)).toBe('2 min 06 s');
    expect(stageTime(30_000)).toBe('30 s');
    // Not on a trip: nothing.
    z.phase = 'wait';
    expect(tripView(g)).toBeNull();
  });
});

/** Moves where a quest's steps stand (every goal and the hand-in) to a zone. */
function awayTo(t: ZoneTask, zone: string): void {
  const spot: Spot = [100, 100, 10, 1];
  const def = t.plan.def;
  t.plan = { ...t.plan, def: { ...def, goals: (def.goals ?? []).map((goal) => ({ ...goal, at: [{ zone, at: [spot] }] })), at: { ...def.at, ender: [{ zone, at: [spot] }] } } as typeof def };
}

function taken(g: Game, n: number): ZoneTask[] {
  const zd = g.zoneDef();
  const plans = zd.quests.filter((q) => !q.prev?.length && (!q.side || q.side === 'horde') && q.goals?.length).slice(0, n).map((q) => planQuest(g, q, zd));
  g.zone.log = plans.map((plan): ZoneTask => ({ plan, zone: ZONE, got: plan.goals.map(() => 0), tries: 0, turns: 0, ready: false }));
  return g.zone.log;
}

describe('where a quest is worked next', () => {
  it('files a quest under the zone of its next step, the hero’s zone first and the others by name', () => {
    const g = hero();
    const log = taken(g, 4);
    awayTo(log[0], 'zone:17');
    awayTo(log[2], 'zone:12');
    const w = whereOf(g, log[0]);
    expect(w.zone).toBe('zone:17');
    expect(w.here).toBe(false);
    expect(whereText(w)).toBe(`Objectifs : ${w.name}`);
    const order = byWhere(g, log, null);
    expect(order.slice(0, 2)).toEqual([log[1], log[3]]);
    expect(order.slice(2).map((t) => whereOf(g, t).name)).toEqual([whereOf(g, log[0]).name, whereOf(g, log[2]).name].sort());
    // A met quest says it is to hand in where its ender stands.
    log[0].done = true;
    expect(whereText(whereOf(g, log[0]))).toMatch(/^À rendre : /);
  });

  it('says so when the dump gives a step no place: it stays under the zone that lists the quest', () => {
    const g = hero();
    const log = taken(g, 1);
    const def = log[0].plan.def;
    log[0].plan = { ...log[0].plan, def: { ...def, goals: (def.goals ?? []).map((goal) => ({ ...goal, at: undefined })), at: undefined } as typeof def };
    const w = whereOf(g, log[0]);
    expect(w.unknown).toBe(true);
    expect(w.zone).toBe(ZONE);
    expect(whereText(w)).toContain('lieu inconnu');
  });
});

describe('the offline summary’s travel', () => {
  it('says the zone changes, the flights and crossings, the time, the fares and the masters learned', () => {
    const l = travelLines({ n: 3, ms: 25 * 60_000, flights: 4, boats: 1, fare: 1250, broke: 0, fights: 0, fightDeaths: 0, gaveUp: 0, learned: ['Crossroads, The Barrens'] });
    expect(l[0]).toBe('Voyages : 3 changements de zone · 4 vols · 1 traversée · 25 min de route');
    expect(l[1]).toMatch(/^Tarifs payés aux maîtres de vol : 12 pa 50 pc$/);
    expect(l[2]).toBe('Nouveaux trajets aériens : Crossroads, The Barrens');
  });
  it('says nothing for an absence with no travel', () => {
    expect(travelLines(null)).toEqual([]);
    expect(travelLines({ n: 0, ms: 0, flights: 0, boats: 0, fare: 0, broke: 0, fights: 0, fightDeaths: 0, gaveUp: 0, learned: [] })).toEqual([]);
  });
  it('says the fights met on the way, the deaths in them and the trips given up', () => {
    const none = { n: 0, ms: 0, flights: 0, boats: 0, fare: 0, broke: 0, learned: [] };
    expect(travelLines({ ...none, n: 1, fights: 1, fightDeaths: 0, gaveUp: 0 })[2]).toBe('Sur la route : 1 combat');
    expect(travelLines({ ...none, fights: 12, fightDeaths: 2, gaveUp: 1 })).toEqual(['Sur la route : 12 combats · 2 morts · 1 voyage abandonné']);
  });
});

describe('the way of a trip in one line', () => {
  const trip = (hearth: boolean, stages: string[]) => ({ to: 'The Barrens', ms: 0, fare: 0, broke: false, hearth, stages });
  it('says a walk once when the trip starts on foot, and keeps the hearth and the later walks', () => {
    expect(wayText(trip(false, ['à pied']))).toBe('à pied');
    expect(wayText(trip(false, ['à pied', 'vol', 'à pied']))).toBe('à pied → vol → à pied');
    expect(wayText(trip(false, ['vol']))).toBe('à pied → vol');
    expect(wayText(trip(true, ['à pied', 'quai', 'bateau', 'à pied']))).toBe('foyer → à pied → quai → bateau → à pied');
  });
});
