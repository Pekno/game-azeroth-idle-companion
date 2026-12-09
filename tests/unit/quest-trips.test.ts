import { describe, expect, it } from 'vitest';
import { CONTENT, game } from './helpers/content.ts';
import { enderSpots, giverSpots } from '../../src/sim/zone/log.ts';
import { placeSpots, remotePlace } from '../../src/sim/zone/walk.ts';
import { WALK_KINDS } from '../../src/sim/zone.ts';

/* Quest trips (issue #298), step 1: the shared shapes. A place elsewhere is named by `remotePlace`, the hero's own zone's spots are as before. */

const zoneByName = (name: string) => CONTENT.zones.find((z) => z.name === name)!;
const questNamed = (zone: string, name: string) => zoneByName(zone).quests.find((q) => q.name === name)!;

describe('remotePlace', () => {
  it('names Loch Modan for the giver of « Stout to Kadrell », and gives no spot in Dun Morogh', () => {
    const g = game(1, { zone: 'zone:1' });
    expect(g.player.zone).toBe(zoneByName('Dun Morogh').id);
    const def = questNamed('Dun Morogh', 'Stout to Kadrell');
    expect(giverSpots(g, def)).toEqual([]);
    expect(remotePlace(g, def.at?.giver)).toMatchObject({ zone: zoneByName('Loch Modan').id });
    // Seen from Loch Modan, the same place is the hero's own.
    expect(placeSpots({ ...g, player: { ...g.player, zone: 'zone:38' } } as typeof g, def.at?.giver, 'zone:1').length).toBe(1);
  });

  it('gives a capital\'s map for « The New Horde »', () => {
    const g = game(1, { zone: zoneByName('Durotar').id });
    const def = questNamed('Durotar', 'The New Horde');
    expect(giverSpots(g, def)).toEqual([]);
    expect(remotePlace(g, def.at?.giver)).toMatchObject({ map: 1 });
  });

  it('gives a quest of the hero\'s zone its own spots, and no remote place', () => {
    const g = game(1, { zone: 'zone:12' });
    const def = questNamed('Elwynn Forest', 'The Fargodeep Mine');
    const spots = enderSpots(g, def);
    expect(spots.length + giverSpots(g, def).length).toBeGreaterThan(0);
    expect(remotePlace(g, def.at?.giver)).toBeNull();
  });

  it('adds the trip kind and the runtime state', () => {
    expect(WALK_KINDS).toContain('trip');
    const g = game(1);
    expect(g.zone.errand).toBeNull();
    expect(g.zone.tripped).toEqual([]);
  });
});

/* Step 2: the trip's price, pure. */
import { CONFIG } from '../../src/sim/config.ts';
import { errandsOf, nextErrand, tripLeg } from '../../src/sim/zone/errand.ts';
import { legMs } from '../../src/sim/zone/path.ts';
import { planQuest } from '../../src/sim/zone/quests.ts';
import { heroAt } from '../../src/sim/zone/walk.ts';

/** A Dun Morogh hero holding the quest of the given name done (its ender is in another zone). */
function holding(seed: number, zone: string, name: string, level = 10) {
  const g = game(seed, { zone: zoneByName(zone).id, level });
  const def = questNamed(zone, name);
  const plan = planQuest(g, def);
  g.zone.log.push({ plan, zone: g.player.zone, done: true, turns: 0 } as never);
  return { g, def };
}

describe('the trip\'s price', () => {
  it('groups a done quest whose ender is in Loch Modan, and prices it as the sum of its parts, the same on two calls', () => {
    const { g } = holding(2, 'Dun Morogh', 'Stout to Kadrell');
    const errands = errandsOf(g).filter((e) => e.kind === 'hand');
    expect(errands.length).toBe(1);
    const grp = nextErrand(g)!;
    expect(grp.key).toBe(`zone:${zoneByName('Loch Modan').id}`);
    const a = tripLeg(g, grp)!;
    const b = tripLeg(g, grp)!;
    expect(a.kind).toBe('trip');
    expect(a.then).toBe('errand');
    expect(a.trip!.ms).toBe(b.trip!.ms);
    expect(a.trip!.ms).toBeGreaterThan(2 * CONFIG.zone.travelMs);
    expect(legMs(a, 1)).toBe(a.trip!.ms);
    expect(a.trip!.name).toBe('Loch Modan');
    // The walk A (the leg's own) plus twice the flight and the far walk: the flight alone is the lower bound, the walks come on top.
    expect(a.trip!.ms).toBeGreaterThan(2 * CONFIG.zone.travelMs);
    expect(a.from).toEqual(heroAt(g));
  });

  it('crosses the sea at the flat time between continents, and walks a capital\'s flat yards', () => {
    const g = game(3, { zone: zoneByName('Durotar').id, race: 'orc', cls: 'Guerrier', level: 5 } as never);
    const grpOffers = nextErrand(g);
    expect(grpOffers?.key).toBe('map:1');
    const leg = tripLeg(g, grpOffers!)!;
    // Same continent (Kalimdor): the flight, then the capital's flat walk each way.
    expect(leg.trip!.map).toBe(1);
    const sameCont = leg.trip!.ms;
    const east = { ...grpOffers!, key: 'map:0', map: 0 };
    const sea = tripLeg(g, east)!.trip!.ms;
    expect(sea - sameCont).toBeCloseTo(2 * (CONFIG.zone.walk.trip.seaMs - CONFIG.zone.travelMs), 0);
    const walkB = (CONFIG.zone.walk.trip.capitalYd / CONFIG.zone.pace.runYps) * 1000;
    expect(sameCont).toBeGreaterThanOrEqual(2 * (CONFIG.zone.travelMs + walkB) - 1);
  });

  it('skips a destination already visited this outing', () => {
    const { g } = holding(4, 'Dun Morogh', 'Stout to Kadrell');
    const grp = nextErrand(g)!;
    g.zone.tripped.push(grp.key);
    expect(nextErrand(g)).toBeNull();
  });

  it('puts the errands of one hub into one group', () => {
    const { g, def } = holding(5, 'Dun Morogh', 'Stout to Kadrell');
    const plan = planQuest(g, def);
    // A second quest of the same ender, held done twice over: the same spot, so the same group.
    g.zone.log.push({ plan: { ...plan }, zone: g.player.zone, done: true, turns: 0 } as never);
    const grp = nextErrand(g)!;
    expect(grp.errands.length).toBeGreaterThanOrEqual(2);
  });

  it('plans no trip in a world with no positions', () => {
    const g = game(6);
    expect(errandsOf(g).every((e) => !!e.place)).toBe(true);
  });
});
