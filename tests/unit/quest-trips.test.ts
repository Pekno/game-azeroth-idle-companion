import { describe, expect, it } from 'vitest';
import { CONTENT, game } from './helpers/content.ts';
import { enderSpots, giverSpots } from '../../src/sim/zone/log.ts';
import { placeSpots, remotePlace } from '../../src/sim/zone/walk.ts';
import { WALK_KINDS } from '../../src/sim/zone.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { errandsOf, nextErrand, tripLeg } from '../../src/sim/zone/errand.ts';
import { legMs } from '../../src/sim/zone/path.ts';
import { planQuest } from '../../src/sim/zone/quests.ts';
import { heroAt } from '../../src/sim/zone/walk.ts';
import { endOuting, readyHere, logReady } from '../../src/sim/zone/log.ts';
import { questMarks } from '../../src/sim/zone/walk.ts';
import { nextOffer } from '../../src/sim/zone/log.ts';
import { questsReady } from '../../src/sim/quests.ts';
import { walkTally } from '../../src/sim/zone/walk.ts';
import { legLeft } from '../../src/sim/zone.ts';
import { destination, walkLine, walkWords } from '../../src/render/zone-marks.ts';
import { simulate, replay, fingerprint } from '../../src/sim/headless.ts';
import { veteranSave } from './helpers/gear.ts';
import { putOff } from '../../src/sim/zone/quests.ts';
import { ensureLeg, heroNow, standAt } from '../../src/sim/zone/walk.ts';
import { roadK } from '../../src/sim/mount.ts';
import { instantiate } from '../../src/sim/loot-table.ts';
import { freeCells, questNeeds, takeBlock } from '../../src/sim/quest-items.ts';
import { outingSave } from '../../src/sim/resume.ts';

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

/** A Dun Morogh hero holding the quest of the given name done (its ender is in another zone). */
function holding(seed: number, zone: string, name: string, level = 10) {
  const g = game(seed, { zone: zoneByName(zone).id, level });
  const def = questNamed(zone, name);
  const plan = planQuest(g, def);
  g.zone.log.push({ plan, zone: g.player.zone, done: true, turns: 0, got: [], tries: 0, ready: false } as never);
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

  it('crosses the sea on a real transport between continents, and walks a capital\'s flat yards', () => {
    const g = game(3, { zone: zoneByName('Durotar').id, race: 'orc', cls: 'Guerrier', level: 5 } as never);
    const grpOffers = nextErrand(g);
    expect(grpOffers?.key).toBe('map:1');
    const leg = tripLeg(g, grpOffers!)!;
    // Same continent (Kalimdor): the flight, then the capital's flat walk each way.
    expect(leg.trip!.map).toBe(1);
    const sameCont = leg.trip!.ms;
    // The crossing to the other continent is a real transport's ride (tests/unit/boat-trips.test.ts), never the flat flight.
    const east = { ...grpOffers!, key: 'map:0', map: 0 };
    const sea = tripLeg(g, east)!;
    expect(sea.trip!.rides!.length).toBeGreaterThan(0);
    expect(sea.trip!.ms).toBeGreaterThan(sameCont + 2 * 60_000);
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
    g.zone.log.push({ plan: { ...plan }, zone: g.player.zone, done: true, turns: 0, got: [], tries: 0, ready: false } as never);
    const grp = nextErrand(g)!;
    expect(grp.errands.length).toBeGreaterThanOrEqual(2);
  });

  it('plans no trip in a world with no positions', () => {
    const g = game(6);
    expect(errandsOf(g).every((e) => !!e.place)).toBe(true);
  });
});

/* Step 3: hand-ins, the trip is played. */

/** Runs the sim until `stop` is true or `maxMs` of game time passes; the frames of the quest are accepted as they come. */
function runUntil(g: ReturnType<typeof game>, stop: () => boolean, maxMs = 20 * 60_000): void {
  for (let ms = 0; ms < maxMs && !stop(); ms += CONFIG.tickMs) g.advance(CONFIG.tickMs);
}

describe('hand-ins by a trip', () => {
  it('does not hand a remote ready quest in at a local hub', () => {
    const { g } = holding(7, 'Dun Morogh', 'Stout to Kadrell');
    expect(logReady(g).length).toBe(1);
    expect(readyHere(g)).toEqual([]);
  });

  it('starts one trip leg at the outing\'s end, and hands the quest in at its end, the hero back at the flight master', () => {
    const { g } = holding(8, 'Dun Morogh', 'Stout to Kadrell');
    endOuting(g);
    expect(g.zone.phase).toBe('wait');
    expect(g.zone.leg?.kind).toBe('trip');
    const fm = g.zone.leg!.to;
    runUntil(g, () => g.zone.phase === 'event' && g.zone.event?.kind === 'turnin');
    expect(g.zone.event?.kind).toBe('turnin');
    expect(g.zone.errand?.key).toBe(`zone:${zoneByName('Loch Modan').id}`);
    expect(g.zone.tripped).toEqual([g.zone.errand!.key]);
    expect(heroAt(g)).toEqual(fm);
    runUntil(g, () => g.zone.log.length === 0 && g.zone.phase !== 'event');
    expect(g.zone.log.length).toBe(0);
    expect(g.zone.errand).toBeNull();
    // The destination is not visited twice in an outing.
    expect(nextErrand(g)).toBeNull();
  });

  it('hands a done quest of another zone in at a hub of the zone where its ender stands', () => {
    const { g, def } = holding(9, 'Dun Morogh', 'Stout to Kadrell');
    g.player.zone = zoneByName('Loch Modan').id;
    expect(logReady(g).length).toBe(1);
    expect(questMarks(g).some((m) => m.kind === 'ender')).toBe(true);
    // At a hub next to the ender the quest is ready here, and its turn-in frame runs.
    const spot = enderSpots(g, def, zoneByName('Dun Morogh').id)[0];
    expect(spot).toBeTruthy();
    standAt(g, [spot[0], spot[1]]);
    expect(readyHere(g).length).toBe(1);
    // Not handed in anywhere else.
    g.player.zone = zoneByName('Elwynn Forest').id;
    expect(logReady(g)).toEqual([]);
  });

  it('replays a session with trips to the same fingerprint', () => {
    const vet = veteranSave(CONTENT);
    const live = game(12, vet);
    simulate(live, 60 * 60_000, { quests: 'now', acceptInvites: true });
    const trips = [...walkTally(live).values()].reduce((n, b) => n + (b.legs.trip?.n ?? 0), 0);
    expect(trips).toBeGreaterThan(0);
    const again = replay({ seed: 12, content: CONTENT, save: vet }, live.journal, live.tick);
    expect(fingerprint(again)).toBe(fingerprint(live));
  });

  it('a reload during a trip stands the hero where it stood, the errand still to do', () => {
    const { g } = holding(11, 'Dun Morogh', 'Stout to Kadrell');
    endOuting(g);
    const before = heroAt(g);
    runUntil(g, () => g.zone.t > 20_000);
    expect(g.zone.leg?.kind).toBe('trip');
    const back = game(11, outingSave(g) as never);
    expect(back.zone.leg).toBeFalsy();
    expect(back.zone.errand).toBeNull();
    expect(nextErrand(back)?.key ?? null).toBe(back.zone.log.length ? `zone:${zoneByName('Loch Modan').id}` : null);
    expect(heroAt(back)).toEqual(before);
  });
});


/** A Dun Morogh hero with « The Lost Pilot » open, whose giver stands in Loch Modan (the others are held put off in `skip`). */
function offering(seed: number) {
  const g = game(seed, { zone: zoneByName('Dun Morogh').id, level: 10 });
  const def = questNamed('Dun Morogh', 'The Lost Pilot');
  return { g, def };
}

describe('offers by a trip', () => {
  it('does not offer a remote giver\'s quest at a local hub', () => {
    const { g, def } = offering(21);
    expect(questsReady(g, g.zoneDef())).toContain(def);
    for (const q of questsReady(g, g.zoneDef())) {
      if (q !== def) g.zone.log.push({ plan: planQuest(g, q), zone: g.player.zone, done: false, turns: 0, got: [], tries: 0, ready: false } as never);
    }
    expect(nextOffer(g, { kind: 'quest' } as never)).toBeNull();
  });

  it('plans a trip at a giver step with nothing near, and offers the quest at its end', () => {
    const { g, def } = offering(22);
    // Every other open quest is held: only the remote giver's is left.
    for (const q of questsReady(g, g.zoneDef())) {
      if (q === def) continue;
      g.zone.log.push({ plan: planQuest(g, q), zone: g.player.zone, done: false, turns: 0, got: [], tries: 0, ready: false } as never);
    }
    expect(errandsOf(g).some((e) => e.kind === 'offer' && e.def === def)).toBe(true);
    g.zone.track = [{ kind: 'quest' }] as never;
    g.zone.outing = 0;
    const leg = ensureLeg(g);
    expect(leg.kind).toBe('trip');
    expect(leg.trip!.key).toBe(`zone:${zoneByName('Loch Modan').id}`);
    g.zone.phase = 'wait';
    g.zone.t = 0;
    runUntil(g, () => g.zone.phase === 'event' && g.zone.event?.kind === 'offer');
    expect(g.zone.event?.plan?.def).toBe(def);
    expect(g.zone.tripped).toEqual([leg.trip!.key]);
    // The same destination is not planned again this outing.
    expect(nextErrand(g)).toBeNull();
  });

  it('drops the errand while a refused offer stays put off (a bag with no room does not make the trip again)', () => {
    const g = game(25, { zone: zoneByName('Redridge Mountains').id, level: 20 });
    // A quest of the zone whose remote giver hands over something that needs a cell.
    const def = questsReady(g, g.zoneDef()).find((q) => !giverSpots(g, q).length && remotePlace(g, q.at?.giver) && questNeeds(g, q).cells > 0)!;
    expect(def).toBeTruthy();
    expect(errandsOf(g).some((e) => e.kind === 'offer' && e.def === def)).toBe(true);
    const junk = instantiate(g.content, 'item:2589')!;
    for (let i = 0; i < 200 && freeCells(g) > 0; i++) g.player.bag.push({ ...junk, uid: 1000 + i } as never);
    expect(takeBlock(g, def)).not.toBeNull();
    putOff(g, planQuest(g, def), 'le sac est plein');
    expect(errandsOf(g).some((e) => e.kind === 'offer' && e.def === def)).toBe(false);
  });

  it('plays the offer frame at the trip\'s end and takes the quest', () => {
    const { g } = offering(23);
    const grp = nextErrand(g)!;
    expect(grp).not.toBeNull();
    const leg = tripLeg(g, grp)!;
    g.zone.leg = leg;
    g.zone.phase = 'wait';
    g.zone.t = 0;
    runUntil(g, () => g.zone.phase === 'event' && g.zone.event?.kind === 'offer');
    expect(g.zone.errand?.key).toBe(grp.key);
    expect(g.zone.event?.kind).toBe('offer');
    expect(g.zone.errand!.offered.length).toBeGreaterThan(0);
  });

  it('leaves the offer errand out when the log is full of this zone\'s quests', () => {
    const { g, def } = offering(24);
    for (const q of questsReady(g, g.zoneDef())) {
      if (q === def) continue;
      g.zone.log.push({ plan: planQuest(g, q), zone: g.player.zone, done: false, turns: 0, got: [], tries: 0, ready: false } as never);
    }
    while (g.zone.log.length < CONFIG.zone.quest.logMax) g.zone.log.push({ plan: planQuest(g, def), zone: g.player.zone, done: false, turns: 0, got: [], tries: 0, ready: false } as never);
    expect(errandsOf(g).filter((e) => e.kind === 'offer')).toEqual([]);
  });
});


describe('the trip tally', () => {
  it('counts a trip leg once it is walked, with its yards and its planned round-trip ms', () => {
    const { g } = holding(30, 'Dun Morogh', 'Stout to Kadrell');
    endOuting(g);
    const leg = g.zone.leg!;
    expect(leg.kind).toBe('trip');
    runUntil(g, () => leg.done === true);
    const e = walkTally(g).get(g.player.level)!.legs.trip;
    expect(e.n).toBe(1);
    expect(e.ms).toBe(leg.trip!.ms);
    expect(e.ms).toBeGreaterThan(0);
    expect(e.yd).toBe(leg.yd);
  });
});


describe('what the player reads of a trip', () => {
  it('names the destination and the NPC in the walk line, and marks the flight master', () => {
    const { g } = holding(30, 'Dun Morogh', 'Stout to Kadrell');
    endOuting(g);
    const w = legLeft(g)!;
    expect(w.kind).toBe('trip');
    expect(w.dest).toBe('Loch Modan');
    expect(w.npc).toBeTruthy();
    expect(walkWords(w)).toBe(`En voyage vers Loch Modan (${w.npc})`);
    expect(walkLine(w)).toContain('En voyage vers Loch Modan');
    const d = destination(g)!;
    expect(d.at).toEqual([g.zone.leg!.to[0], g.zone.leg!.to[1]]);
    expect(d.ic).toBeNull();
  });
});

describe('the hero on a trip with no route', () => {
  it('stands at the flight master once its walk is done, not drawn in the air over the whole round trip', () => {
    const { g } = holding(31, 'Dun Morogh', 'Stout to Kadrell');
    endOuting(g);
    const leg = g.zone.leg!;
    delete leg.route;
    const walkA = (Math.hypot(leg.to[0] - leg.from[0], leg.to[1] - leg.from[1]) / CONFIG.zone.pace.runYps) * 1000 / roadK(g);
    g.zone.t = walkA + 1000;
    expect(g.zone.t).toBeLessThan(leg.trip!.ms * 0.9);
    expect(heroNow(g)).toEqual([leg.to[0], leg.to[1]]);
  });
});
