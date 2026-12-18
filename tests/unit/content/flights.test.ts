import { describe, expect, it } from 'vitest';
import type { FlightNetwork, FlightNode } from '../../../src/content/types.ts';
import { validateContent } from '../../../src/content/index.ts';
import { zoneNodes } from '../../../src/sim/flights.ts';
import { FLIGHT_SPEED } from '../../../tools/import-cmangos/flights.ts';
import { CONTENT, cloneContent } from '../helpers/content.ts';

/*
 * The flight network (issue #326): the world's `flights` on the real world (counts, named lines, sides, the exclusions), the components of each side's
 * network, and the validator's refusals.
 */

const net: FlightNetwork = CONTENT.flights!;
const byName = (s: string, side?: 'alliance' | 'horde'): FlightNode => net.nodes.find((n) => n.name.startsWith(s) && (!side || n.sides.includes(side)))!;
const line = (a: FlightNode, b: FlightNode) => net.lines.find((l) => l.from === a.id && l.to === b.id);
const usable = (side: 'alliance' | 'horde') => net.lines.filter((l) => nodeOf(l.from).sides.includes(side) && nodeOf(l.to).sides.includes(side));
const nodeOf = (id: string): FlightNode => net.nodes.find((n) => n.id === id)!;

describe('the world\'s flight network', () => {
  it('holds the 61 flight masters of Classic and their 266 lines', () => {
    expect(net.nodes).toHaveLength(61);
    expect(net.lines).toHaveLength(266);
    expect(net.nodes.filter((n) => n.map === 0)).toHaveLength(28);
    expect(net.nodes.filter((n) => n.map === 1)).toHaveLength(33);
    expect(net.nodes.filter((n) => n.sides.includes('alliance'))).toHaveLength(32);
    expect(net.nodes.filter((n) => n.sides.includes('horde'))).toHaveLength(31);
    expect(net.speed).toBe(FLIGHT_SPEED);
  });

  it('drops the client\'s test, transport, quest, battleground and Season of Discovery nodes', () => {
    const ids = new Set(net.nodes.map((n) => Number(n.id.slice(5))));
    // Northshire, Programmer Isle, the unused Booty Bay and Eastern Plaguelands rows, the transports' and world-target nodes, Fishing Village, Naxxramas, Alterac Valley, Nighthaven, the towers, the quest paths.
    for (const id of [1, 3, 9, 15, 24, 34, 35, 36, 46, 47, 50, 51, 54, 57, 59, 60, 62, 63, 78, 84, 85, 86, 87, 2913, 2914, 2930]) expect(ids.has(id), String(id)).toBe(false);
    for (const n of net.nodes) expect(n.name, n.id).not.toMatch(/Transport|Generic|Quest Path/);
  });

  it('gives each node its side: the client\'s flags, which the dump\'s flight master agrees with', () => {
    expect(byName('Stormwind').sides).toEqual(['alliance']);
    expect(byName('Orgrimmar').sides).toEqual(['horde']);
    expect(byName('Ratchet').sides).toEqual(['alliance', 'horde']);
    expect(byName("Marshal's Refuge").sides).toEqual(['alliance', 'horde']);
    expect(byName('Booty Bay', 'alliance').sides).toEqual(['alliance']);
    expect(byName('Booty Bay', 'horde').sides).toEqual(['horde']);
    expect(byName('Stormwind').master.name).toBe('Dungar Longdrink');
    expect(byName('Orgrimmar').master.name).toBe('Doras');
    expect(byName('Moonglade', 'alliance').master.name).toBe('Sindrayl');
  });

  it('gives a zone the side has no master in a neighbour\'s: the one in its picture nearest to a graveyard of the side, else the nearest to the picture\'s middle', () => {
    const of = (side: 'alliance' | 'horde', zone: string): string[] => zoneNodes(CONTENT, side, CONTENT.zones.find((z) => z.id === zone)!).map((n) => n.name);
    // Thousand Needles' picture holds Thalanaar and Marshal's Refuge, and the Alliance's graveyards are at the Great Lift and the Shimmering Flats.
    expect(of('alliance', 'zone:400')).toEqual(['Thalanaar, Feralas']);
    expect(of('alliance', 'zone:41')).toEqual(['Darkshire, Duskwood']);
    expect(of('horde', 'zone:36')).toEqual(['Tarren Mill, Hillsbrad']);
    // No master of the Horde's stands in Duskwood's picture: the nearest to its middle.
    expect(of('horde', 'zone:10')).toEqual(["Grom'gol, Stranglethorn"]);
    // A zone with masters of its own keeps them.
    expect(of('alliance', 'zone:10')).toEqual(['Darkshire, Duskwood']);
    expect(of('alliance', 'zone:357').sort()).toEqual(['Feathermoon, Feralas', 'Thalanaar, Feralas']);
  });

  it('puts every node in the zone its flight master is listed in, and Moonglade\'s two, whose ground is no zone of the world, in none (#507)', () => {
    expect(net.nodes.filter((n) => !n.zone).map((n) => n.name)).toEqual(['Moonglade', 'Moonglade']);
    const zoneOf = (name: string): string | undefined => net.nodes.find((n) => n.name.startsWith(name))!.zone;
    expect([zoneOf('Darkshire'), zoneOf('Kargath'), zoneOf("Nijel's Point"), zoneOf('Thalanaar'), zoneOf('Tarren Mill')]).toEqual(['zone:10', 'zone:3', 'zone:405', 'zone:357', 'zone:267']);
    expect([zoneOf('Stormwind'), zoneOf('Orgrimmar'), zoneOf('Thunder Bluff')]).toEqual(['zone:12', 'zone:14', 'zone:215']);
    for (const n of net.nodes.filter((x) => x.zone)) {
      const z = CONTENT.zones.find((x) => x.id === n.zone)!;
      expect(z.places!.flights.some((f) => f.entry === n.master.entry), n.name).toBe(true);
      expect(z.extent!.map).toBe(n.map);
      expect(n.at[0]).toBeGreaterThanOrEqual(z.extent!.box[0] - 1);
      expect(n.at[0]).toBeLessThanOrEqual(z.extent!.box[2] + 1);
    }
  });

  it('has the known lines, with the fare and the length of Classic\'s own tables', () => {
    const a = line(byName('Stormwind'), byName('Ironforge'))!;
    expect(a.fare).toBe(50);
    expect(a.timeMs).toBeGreaterThan(235000);
    expect(a.timeMs).toBeLessThan(255000);
    const m = line(byName('Menethil'), byName('Ironforge'))!;
    expect(m.fare).toBe(330);
    expect(m.timeMs).toBeGreaterThan(75000);
    expect(m.timeMs).toBeLessThan(95000);
    expect(line(byName('Orgrimmar'), byName('Thunder Bluff'))!.timeMs).toBeGreaterThan(200000);
    expect(line(byName('Undercity'), byName('Tarren Mill'))!.fare).toBe(330);
    // The lines are not symmetric in their fare (Thalanaar to Theramore costs more than the way back).
    const there = line(byName('Thalanaar'), byName('Theramore'))!;
    const back = line(byName('Theramore'), byName('Thalanaar'))!;
    expect(there.fare).not.toBe(back.fare);
    for (const l of net.lines) expect(Math.abs(l.timeMs - (l.yards / net.speed) * 1000), `${l.from}>${l.to}`).toBeLessThanOrEqual(20);
  });

  it('has no line across the sea, and none between a nodes with no side in common', () => {
    for (const l of net.lines) {
      expect(nodeOf(l.from).map, `${l.from}>${l.to}`).toBe(nodeOf(l.to).map);
      expect(nodeOf(l.from).sides.some((s) => nodeOf(l.to).sides.includes(s)), `${l.from}>${l.to}`).toBe(true);
    }
    // No line joins Orgrimmar to Undercity, nor Stormwind to Darnassus: the zeppelins and the boats are the transports'.
    expect(line(byName('Orgrimmar'), byName('Undercity'))).toBeUndefined();
    expect(net.lines.filter((l) => nodeOf(l.from).map === 0 && nodeOf(l.to).map === 1)).toEqual([]);
  });

  it('leaves Teldrassil by the sea: Rut\'theran connects only to Auberdine', () => {
    const rut = byName("Rut'theran");
    expect(net.lines.filter((l) => l.from === rut.id).map((l) => nodeOf(l.to).name)).toEqual(['Auberdine, Darkshore']);
    expect(net.lines.filter((l) => l.to === rut.id).map((l) => nodeOf(l.from).name)).toEqual(['Auberdine, Darkshore']);
  });

  it('is one network for each side on each continent', () => {
    for (const side of ['alliance', 'horde'] as const) {
      for (const map of [0, 1]) {
        const mine = net.nodes.filter((n) => n.map === map && n.sides.includes(side));
        const seen = new Set<string>([mine[0].id]);
        const todo = [mine[0].id];
        const lines = usable(side);
        while (todo.length) {
          const id = todo.pop()!;
          for (const l of lines) if (l.from === id && !seen.has(l.to)) { seen.add(l.to); todo.push(l.to); }
        }
        expect(seen.size, `${side} on map ${map}`).toBe(mine.length);
      }
    }
  });

  it('has every zone\'s flight master at a node on a line', () => {
    const onLine = new Set(net.lines.flatMap((l) => [l.from, l.to]));
    const masters = new Map(net.nodes.map((n) => [n.master.entry, n.id] as const));
    let checked = 0;
    for (const z of CONTENT.zones) for (const f of z.places?.flights ?? []) {
      expect(masters.has(f.entry), `${z.id} ${f.name}`).toBe(true);
      expect(onLine.has(masters.get(f.entry)!), `${z.id} ${f.name}`).toBe(true);
      checked++;
    }
    expect(checked).toBeGreaterThan(40);
  });
});

describe('the validation', () => {
  const broken = (change: (n: FlightNetwork) => void): string => {
    const c = cloneContent();
    change(c.flights!);
    return validateContent(c).join('\n');
  };

  it('accepts the world as imported', () => {
    expect(validateContent(cloneContent())).toEqual([]);
  });

  it('refuses a line to a node the network lacks, a line across the sea, a line between the sides and a wrong time', () => {
    expect(broken((n) => { n.lines[0].to = 'taxi:99999'; })).toMatch(/unknown node "taxi:99999"/);
    const mixed = (n: FlightNetwork): void => {
      const a = n.nodes.find((x) => x.name.startsWith('Stormwind'))!;
      const b = n.nodes.find((x) => x.name.startsWith('Auberdine'))!;
      n.lines[0].from = a.id;
      n.lines[0].to = b.id;
    };
    expect(broken(mixed)).toMatch(/no flight line crosses the sea/);
    expect(broken((n) => { n.lines[0].to = n.nodes.find((x) => x.sides.length === 1 && x.sides[0] !== nodeOf(n.lines[0].from).sides[0] && x.map === nodeOf(n.lines[0].from).map)!.id; })).toMatch(/no side in common/);
    expect(broken((n) => { n.lines[0].timeMs += 500; })).toMatch(/timeMs/);
  });

  it('refuses a node with no line, a node in an unknown zone and a zone\'s flight master missing from the network', () => {
    expect(broken((n) => { n.lines = n.lines.filter((l) => l.from !== n.nodes[0].id && l.to !== n.nodes[0].id); })).toMatch(/is on no line/);
    expect(broken((n) => { n.nodes[0].zone = 'zone:99999'; })).toMatch(/unknown zone "zone:99999"/);
    expect(broken((n) => { n.nodes[0].master = { entry: 1, name: 'x' }; })).toMatch(/is at no node of the flight network/);
  });
});
