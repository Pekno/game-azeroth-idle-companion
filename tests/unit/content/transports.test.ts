import { describe, expect, it } from 'vitest';
import type { TransportDef } from '../../../src/content/types.ts';
import { validateContent } from '../../../src/content/index.ts';
import { dockZone, pathTimeline, remainingSeconds, runSeconds, type DockZone } from '../../../tools/import-cmangos/transports.ts';
import { CONTENT, cloneContent } from '../helpers/content.ts';

/*
 * The boats and zeppelins (issue #306): the world's `transports` on the real world, the timing arithmetic on small paths, and the validator's refusals.
 */

const all = CONTENT.transports ?? [];
const byId = (entry: number): TransportDef => all.find((t) => t.id === `transport:${entry}`)!;

describe('the world\'s transports', () => {
  it('holds the eight crossings of the dump, not Naxxramas', () => {
    expect(all.map((t) => t.id)).toEqual(['transport:20808', 'transport:164871', 'transport:175080', 'transport:176231', 'transport:176244', 'transport:176310', 'transport:176495', 'transport:177233']);
    expect(all.filter((t) => t.kind === 'zeppelin').map((t) => t.id)).toEqual(['transport:164871', 'transport:175080', 'transport:176495']);
  });

  it('gives the dump\'s period, and docks whose times fit it', () => {
    expect(all.map((t) => t.periodMs)).toEqual([350818, 356284, 303463, 329313, 316251, 295579, 333044, 317038]);
    for (const t of all) {
      const [d0, d1] = t.docks;
      expect(d0.arriveMs, t.id).toBe(0);
      expect(d0.departMs).toBeGreaterThan(0);
      expect(d1.arriveMs).toBeGreaterThan(d0.departMs);
      expect(d1.departMs).toBeGreaterThan(d1.arriveMs);
      expect(d1.departMs).toBeLessThanOrEqual(t.periodMs);
      expect(t.rideMs).toEqual([d1.arriveMs - d0.departMs, t.periodMs - d1.departMs]);
      // Whatever a dock's wait, the two crossings and the two stops fill the cycle.
      expect(t.rideMs[0] + t.rideMs[1] + (d0.departMs - d0.arriveMs) + (d1.departMs - d1.arriveMs)).toBe(t.periodMs);
    }
  });

  it('puts the Menethil boat to Theramore between Wetlands and Dustwallow Marsh, for the Alliance', () => {
    const t = byId(176231);
    expect(t.name).toBe('Menethil Harbor and Theramore Isle');
    expect(t.kind).toBe('ship');
    expect(t.side).toBe('alliance');
    expect(t.docks.map((d) => [d.name, d.zone, d.map])).toEqual([['Menethil Harbor', 'zone:11', 0], ['Theramore Isle', 'zone:15', 1]]);
    expect(t.docks[0].at).toEqual([-3905, -586]);
    expect(t.docks.map((d) => d.departMs - d.arriveMs)).toEqual([60000, 60000]);
    expect(t.rideMs[0] / 1000).toBeGreaterThan(95);
    expect(t.rideMs[0] / 1000).toBeLessThan(115);
  });

  it('gives each crossing its side: the zeppelins the Horde, the boats the Alliance, Booty Bay and Ratchet both', () => {
    expect(byId(20808).side).toBeUndefined();
    for (const e of [164871, 175080, 176495]) expect(byId(e).side, String(e)).toBe('horde');
    for (const e of [176231, 176244, 176310, 177233]) expect(byId(e).side, String(e)).toBe('alliance');
  });

  it('joins the continents the way Classic does', () => {
    const maps = (e: number): number[] => byId(e).docks.map((d) => d.map);
    expect(maps(20808)).toEqual([1, 0]); // Ratchet, Booty Bay
    expect(maps(176310)).toEqual([0, 1]); // Menethil, Auberdine
    expect(maps(176244)).toEqual([1, 1]); // Teldrassil, Auberdine
    expect(maps(176495)).toEqual([0, 0]); // Grom'gol, Undercity
    expect(byId(177233).docks.map((d) => d.name)).toEqual(['Feathermoon Stronghold', 'Forgotton Coast']);
    expect(byId(177233).docks[0].departMs - byId(177233).docks[0].arriveMs).toBe(60000);
  });

  it('files each dock in the zone whose own town stands nearest to it (#329): Ratchet is the Barrens\', though Durotar\'s box holds it', () => {
    expect(byId(20808).docks[0].zone).toBe('zone:17');
    expect(byId(164871).docks[0].zone).toBe('zone:14'); // Orgrimmar stays Durotar's
    // The zone's own town: its nearest inn, flight master, vendor or graveyard is nearer than any other zone's whose box holds the stop.
    for (const t of all) for (const d of t.docks) {
      if (!d.zone) continue;
      const holds = CONTENT.zones.filter((z) => z.extent && z.extent.map === d.map && d.at[0] >= z.extent.box[0] && d.at[0] <= z.extent.box[2] && d.at[1] >= z.extent.box[1] && d.at[1] <= z.extent.box[3]);
      const nearest = (z: (typeof holds)[number]): number => Math.min(...[...(z.places?.inns ?? []), ...(z.places?.flights ?? []), ...(z.places?.vendors ?? []), ...(z.places?.graveyards ?? [])].map((p) => Math.hypot(p.at[0] - d.at[0], p.at[1] - d.at[1])));
      if (holds.length > 1) expect(holds.sort((a, b) => nearest(a) - nearest(b))[0].id, `${t.id} ${d.name}`).toBe(d.zone);
    }
  });

  it('dockZone: the only box that holds a stop, none, or the zone whose town is nearest among several', () => {
    const zones: DockZone[] = [
      { id: 1, map: 1, box: [0, 0, 100, 100], spots: [[90, 90]] },
      { id: 2, map: 1, box: [50, 50, 300, 300], spots: [[60, 60], [280, 280]] },
      { id: 3, map: 0, box: [0, 0, 100, 100], spots: [[10, 10]] },
    ];
    expect(dockZone(zones, 1, 20, 20)).toBe(1);
    expect(dockZone(zones, 1, 200, 200)).toBe(2);
    expect(dockZone(zones, 1, 500, 500)).toBeNull();
    expect(dockZone(zones, 1, 70, 70)).toBe(2); // both hold it: the nearest town, (60, 60), is zone 2's
    expect(dockZone(zones, 1, 95, 95)).toBe(1); // (90, 90) is zone 1's
    expect(dockZone(zones, 0, 5, 5)).toBe(3); // another continent's box is not asked
  });

  it('keeps every dock inside the zone it names', () => {
    for (const t of all) for (const d of t.docks) {
      if (!d.zone) continue;
      const z = CONTENT.zones.find((x) => x.id === d.zone)!;
      expect(z.extent!.map, `${t.id} ${d.name}`).toBe(d.map);
      expect(d.at[0]).toBeGreaterThanOrEqual(z.extent!.box[0]);
      expect(d.at[0]).toBeLessThanOrEqual(z.extent!.box[2]);
      expect(d.at[1]).toBeGreaterThanOrEqual(z.extent!.box[1]);
      expect(d.at[1]).toBeLessThanOrEqual(z.extent!.box[3]);
    }
  });
});

describe('the timing of a path', () => {
  const node = (i: number, x: number, flags = 0, delay = 0, map = 0) => ({ i, map, x, y: 0, z: 0, flags, delay });

  it('runs rest to rest as the core does', () => {
    expect(runSeconds(900, 30, 1)).toBeCloseTo(60, 6); // exactly the distance to speed up and slow down
    expect(runSeconds(3000, 30, 1)).toBeCloseTo(130, 6); // 3000 / 30 + 30
    expect(runSeconds(100, 30, 1)).toBeCloseTo(20, 6); // 2 sqrt(100)
    expect(remainingSeconds(0, 3000, 30, 1)).toBeCloseTo(130, 6);
    expect(remainingSeconds(3000, 0, 30, 1)).toBeCloseTo(0, 6);
  });

  it('puts two stops on a line, the second leg wrapping round the jump', () => {
    // A straight line of key frames 1000 yd apart, stops at the 2nd and the 5th, a teleport after the 7th.
    const nodes = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => node(i, i * 1000, i === 2 || i === 5 ? 2 : i === 7 ? 1 : 0, i === 2 || i === 5 ? 60 : 0));
    const t = pathTimeline(nodes, 30, 1);
    expect(t.stops).toHaveLength(2);
    expect(t.stops[0].arrive).toBe(0);
    expect(t.stops[0].depart).toBeCloseTo(60, 6);
    expect(t.stops[1].arrive - t.stops[0].depart).toBeCloseTo(runSeconds(3000, 30, 1), 0);
    expect(t.cycle).toBeGreaterThan(t.stops[1].depart);
  });

  it('refuses a path with one stop', () => {
    expect(() => pathTimeline([0, 1, 2, 3, 4].map((i) => node(i, i * 100, i === 2 ? 2 : 0, i === 2 ? 60 : 0)), 30, 1)).toThrow(/stop/);
  });
});

describe('the validation', () => {
  const broken = (change: (t: TransportDef[]) => void): string[] => {
    const c = cloneContent();
    change(c.transports!);
    return validateContent(c);
  };

  it('accepts the world as imported', () => {
    expect(validateContent(cloneContent())).toEqual([]);
  });

  it('refuses transports in a world with no zone extent, and a dock in a zone the world lacks', () => {
    const c = cloneContent();
    for (const z of c.zones) delete z.extent;
    expect(validateContent(c).join('\n')).toMatch(/no zone extent has no transports/);
    expect(broken((t) => { t[0].docks[0].zone = 'zone:99999'; }).join('\n')).toMatch(/unknown zone "zone:99999"/);
  });

  it('refuses a dock outside its zone, a bad order of times, a wrong crossing, a duplicate and a bad side', () => {
    expect(broken((t) => { t[0].docks[0].zone = 'zone:12'; })).toEqual(expect.arrayContaining([expect.stringMatching(/transports\[0\]\.docks\[0\]/)]));
    expect(broken((t) => { t[0].docks[1].arriveMs = 1; }).join('\n')).toMatch(/arrive0 < depart0 < arrive1/);
    expect(broken((t) => { t[0].rideMs[0] += 5; }).join('\n')).toMatch(/rideMs/);
    expect(broken((t) => { t[1].id = t[0].id; }).join('\n')).toMatch(/duplicate transport/);
    expect(broken((t) => { (t[0] as { side?: string }).side = 'both'; }).join('\n')).toMatch(/side/);
    expect(broken((t) => { t[0].docks[1].at = [...t[0].docks[0].at] as [number, number]; t[0].docks[1].map = t[0].docks[0].map; delete t[0].docks[1].zone; }).join('\n')).toMatch(/one place/);
  });
});
