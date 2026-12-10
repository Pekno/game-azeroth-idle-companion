import { describe, expect, it } from 'vitest';
import { CONTENT, game } from './helpers/content.ts';
import type { Game } from '../../src/sim/game.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { boardingPoint, crossing, ridable, type Ordinary, type Place } from '../../src/sim/zone/transport.ts';
import { routeBetween, routeMs } from '../../src/sim/zone/path.ts';
import { nextErrand, tripLeg } from '../../src/sim/zone/errand.ts';
import { legLeft } from '../../src/sim/zone.ts';
import { walkLine, walkWords } from '../../src/render/zone-marks.ts';
import { replay, simulate, fingerprint } from '../../src/sim/headless.ts';
import { veteranSave } from './helpers/gear.ts';

/* The crossing between continents is Classic's own transport (issue #306): the docks per side, the world's ride times, the chain, the words. */

const T = CONTENT.transports!;
const byId = (n: number) => T.find((t) => t.id === `transport:${n}`)!;
const free: Ordinary = (a, b) => (a.zone && a.zone === b.zone ? 0 : 6000);
const at = (map: number, zone?: string): Place => ({ map, zone, at: [0, 0] });
/** The same hero with a world that holds only these transports. */
const only = (g: Game, ids: number[], strip = false): Game => Object.create(g, { content: { value: { ...g.content, transports: ids.map((n) => (strip ? { ...byId(n), side: undefined } : byId(n))) } } });

describe('who may ride what', () => {
  it('gives the Alliance its boats and the Horde its zeppelins, and both the Ratchet boat', () => {
    const ally = ridable(game(1, { zone: 'zone:12' })).map((t) => t.id);
    const horde = ridable(game(1, { zone: 'zone:14', race: 'orc', cls: 'Guerrier' } as never)).map((t) => t.id);
    expect(ally).toContain('transport:20808');
    expect(ally).toContain('transport:176310');
    expect(ally).not.toContain('transport:164871');
    expect(horde).toContain('transport:20808');
    expect(horde).toContain('transport:164871');
    expect(horde).not.toContain('transport:176231');
  });
});

describe('where a hero boards', () => {
  const g = game(1, { zone: 'zone:12' });
  // The crossings of the trips: the ferry inside Feralas (one zone) is a walk of that zone's grid, not one of them.
  const crossings = T.filter((t) => t.docks[0].zone !== t.docks[1].zone);
  /** The yards of the dry route from the zone's flight master to each dock's boarding point, measured on the grid of main 2920ced5, rounded up (a ceiling: a better grid shortens it). */
  const DRY: Record<string, [number, number]> = {
    'transport:20808': [145, 310],
    'transport:164871': [550, 575],
    'transport:175080': [105, 515],
    'transport:176231': [225, 295],
    'transport:176244': [285, 405],
    'transport:176310': [235, 400],
    'transport:176495': [70, 590],
  };
  const flightMaster = (d: (typeof T)[number]['docks'][number]) => {
    const zd = CONTENT.zones.find((z) => z.id === d.zone)!;
    const fm = [...(zd.places!.flights ?? [])].sort((a, b) => Math.hypot(a.at[0] - d.at[0], a.at[1] - d.at[1]) - Math.hypot(b.at[0] - d.at[0], b.at[1] - d.at[1]))[0];
    return [fm.at[0], fm.at[1]] as [number, number];
  };
  it('leaves the Feralas ferry out of the crossings and uses the Ratchet boat', () => {
    expect(crossings.map((t) => t.id)).not.toContain('transport:177233');
    expect(ridable(g).map((t) => t.id)).toEqual(['transport:20808', 'transport:176231', 'transport:176244', 'transport:176310']);
    expect(ridable(game(1, { zone: 'zone:14', race: 'orc', cls: 'Guerrier' } as never)).map((t) => t.id)).toEqual(['transport:20808', 'transport:164871', 'transport:175080', 'transport:176495']);
  });
  for (const t of crossings) {
    for (const end of [0, 1] as const) {
      const d = t.docks[end];
      it(`${t.name}: the ${d.name} dock has a pier within 15 yd of its stop that the flight master reaches dry (at most ${DRY[t.id][end]} yd)`, () => {
        // (A dock with no dry boarding point is an error of the world's grid: the transport would not be used.)
        const p = boardingPoint(g, t, end);
        expect(p).not.toBeNull();
        expect(Math.hypot(p!.at[0] - d.at[0], p!.at[1] - d.at[1])).toBeLessThanOrEqual(15);
        expect(CONFIG.zone.walk.trip.dockReachYd).toBeGreaterThanOrEqual(15);
        const route = routeBetween(g, flightMaster(d), p!.at, d.zone, false, true, [undefined, p!.layer]);
        expect(route).not.toBeNull();
        expect(route!.waterYd).toBe(0);
        expect(route!.yd).toBeLessThanOrEqual(DRY[t.id][end]);
        if (t.kind === 'zeppelin') expect(p!.layer).toBe(0);
        expect(boardingPoint(g, t, end)).toEqual(p);
      });
    }
  }

  it('keeps the quicker swim for a walk that is not to a boat: across the water of Booty Bay the dry way is the longer', () => {
    const d = byId(20808).docks[1];
    const p = boardingPoint(g, byId(20808), 1)!;
    const fm = flightMaster(d);
    const quick = routeBetween(g, fm, p.at, d.zone, false, false, [undefined, p.layer])!;
    const dry = routeBetween(g, fm, p.at, d.zone, false, true, [undefined, p.layer])!;
    expect(quick.waterYd).toBeGreaterThan(0);
    expect(routeMs(quick, 1)).toBeLessThan(routeMs(dry, 1));
    expect(dry.waterYd).toBe(0);
  });
});

describe('the crossing', () => {
  const alliance = game(1, { zone: 'zone:12' });
  const horde = game(1, { zone: 'zone:14', race: 'orc', cls: 'Guerrier' } as never);

  it('takes the Alliance side\'s shortest ride, for the time the world gives it', () => {
    const c = crossing(alliance, at(0, 'zone:12'), at(1, 'zone:12x'), free)!;
    expect(c.rides.length).toBe(1);
    expect(c.rides[0]).toMatchObject({ kind: 'ship', dock: 'Auberdine', transport: 'transport:176310' });
    expect(c.rides[0].ms).toBe(byId(176310).rideMs[0]);
    expect(c.ms).toBe(c.rides[0].wait + c.rides[0].ms + 12_000); // the walk to the dock, the wait, the ride, the way on from the far dock
  });

  it('takes the Horde\'s zeppelin and rides the far leg in the other direction\'s time', () => {
    // (Alone on its line: which transport is the quickest depends on the clock, the one place the wait is priced.)
    const out = crossing(only(horde, [175080]), at(1, 'zone:14x'), at(0, 'zone:12x'), free, 0)!;
    expect(out.rides[0]).toMatchObject({ kind: 'zeppelin', dock: "Grom'Gol Base Camp" });
    expect(out.rides[0].ms).toBe(byId(175080).rideMs[1]);
    const back = crossing(only(horde, [175080]), at(0, 'zone:12x'), at(1, 'zone:14x'), free)!;
    expect(back.rides[0].ms).toBe(byId(175080).rideMs[0]);
    expect(back.rides[0].dock).toBe('Orgrimmar');
  });

  it('lets either side ride a transport with no side, and only that one when it is alone', () => {
    for (const g of [only(alliance, [20808]), only(horde, [20808])]) {
      const c = crossing(g, at(0, 'zone:12'), at(1, 'zone:14x'), free)!;
      expect(c.rides).toHaveLength(1);
      expect(c.rides[0]).toMatchObject({ kind: 'ship', dock: 'Ratchet', transport: 'transport:20808', ms: byId(20808).rideMs[1] });
    }
  });

  it('chains two transports when no single one serves the trip', () => {
    // Teldrassil to Eastern Kingdoms with nothing but its two boats: Teldrassil to Auberdine, then Auberdine to Menethil.
    const g = only(alliance, [176244, 176310]);
    const from: Place = { map: 1, zone: 'zone:141', at: [...byId(176244).docks[0].at] as [number, number] };
    // (The trips' flight is flat between any two zones of a continent, so the island is the test's: no flight leaves Teldrassil.)
    const island: Ordinary = (a, b) => (a.zone !== b.zone && (a.zone === 'zone:141' || b.zone === 'zone:141') ? 1e9 : free(a, b));
    const c = crossing(g, from, at(0, 'zone:12x'), island)!;
    expect(c.rides.map((r) => r.dock)).toEqual(['Auberdine', 'Menethil Harbor']);
    expect(c.rides.map((r) => r.ms)).toEqual([byId(176244).rideMs[0], byId(176310).rideMs[1]]);
    // the two waits and rides, then the flight on from Menethil
    expect(c.ms).toBe(c.rides[0].wait + c.rides[0].ms + c.rides[1].wait + c.rides[1].ms + 6000);
  });

  it('is null when no transport serves the pair for the side', () => {
    expect(crossing(only(alliance, [164871]), at(0, 'zone:12'), at(1, 'zone:14x'), free)).toBeNull();
  });
});

describe('the trip over the sea', () => {
  const hero = () => game(3, { zone: CONTENT.zones.find((z) => z.name === 'Durotar')!.id, race: 'orc', cls: 'Guerrier', level: 5 } as never);

  it('rides the world\'s crossing each way and adds the time to the trip', () => {
    const g = hero();
    const grp = { ...nextErrand(g)!, key: 'map:0', map: 0 };
    const a = tripLeg(g, grp)!;
    const b = tripLeg(g, grp)!;
    expect(a.trip!.rides!.length).toBe(2);
    expect(a.trip!.ms).toBe(b.trip!.ms);
    const [out, back] = a.trip!.rides!;
    // Each ride is the world's own number for its direction: the far dock's end is the one it lands at.
    for (const r of [out, back]) {
      const t = T.find((x) => x.id === r.transport)!;
      expect(r.ms).toBe(t.rideMs[t.docks[1].name === r.dock ? 0 : 1]);
    }
    expect(out.kind).toBe(T.find((x) => x.id === out.transport)!.kind);
    expect(a.trip!.ms).toBeGreaterThan(out.wait + out.ms + back.wait + back.ms);
    expect(back.at - back.wait).toBeGreaterThan(out.at + out.ms);
    expect(JSON.stringify(a.trip)).toBe(JSON.stringify(b.trip));
  });

  it('names the ride in the outing bar while it lasts', () => {
    const g = hero();
    const grp = { ...nextErrand(g)!, key: 'map:0', map: 0 };
    const leg = tripLeg(g, grp)!;
    g.zone.leg = leg;
    g.zone.phase = 'wait';
    const r = leg.trip!.rides![0];
    g.zone.t = r.at + 1;
    const w = legLeft(g);
    expect(w?.ride).toEqual({ kind: r.kind, dock: r.dock, boarding: false, leftMs: r.at + r.ms - g.zone.t });
    expect(walkWords(w!)).toBe(`En ${r.kind === 'ship' ? 'bateau' : 'zeppelin'} vers ${r.dock}`);
    expect(walkLine(w!)).toContain(' vers ');
    g.zone.t = 1;
    expect(walkWords(legLeft(g)!)).toMatch(/^En voyage vers /);
  });

  it('replays a session with trips to the same fingerprint', () => {
    const vet = veteranSave(CONTENT);
    const live = game(12, vet);
    simulate(live, 60 * 60_000, { quests: 'now', acceptInvites: true });
    const again = replay({ seed: 12, content: CONTENT, save: vet }, live.journal, live.tick);
    expect(fingerprint(again)).toBe(fingerprint(live));
  });
});
