import { describe, expect, it } from 'vitest';
import { CONTENT, game } from './helpers/content.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { boardingPoint, ridable } from '../../src/sim/zone/transport.ts';
import { routeBetween, routeMs } from '../../src/sim/zone/path.ts';

/* The crossing between continents is Classic's own transport (issue #306): the docks per side, the world's ride times, the chain, the words. */

const T = CONTENT.transports!;
const byId = (n: number) => T.find((t) => t.id === `transport:${n}`)!;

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
