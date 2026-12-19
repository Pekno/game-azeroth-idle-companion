import { describe, expect, it } from 'vitest';
import type { Place, QuestDef, QuestGoal, Spot, ZoneDef } from '../../../src/content/types.ts';
import { validateContent } from '../../../src/content/index.ts';
import { PLACE_TOLERANCE } from '../../../src/content/validate/places.ts';
import { clusterSpots } from '../../../src/content/camps.ts';
import { zoneExtents, ZoneLocator } from '../../../tools/import-cmangos/places.ts';
import { BASE, CONTENT, cloneContent } from '../helpers/content.ts';

/*
 * Where things are (issue #284): the positions the importer writes into the world, on the real world. Counted per side, a few quests and places
 * pinned by name, the extents, and the validator's refusals; the clustering and the zone locator on small points.
 */

const zones = CONTENT.zones;
const zoneByName = (name: string): ZoneDef => zones.find((z) => z.name === name)!;
const questNamed = (zone: string, name: string): QuestDef => zoneByName(zone).quests.find((q) => q.name === name)!;
const questById = (zone: string, id: string): QuestDef => zoneByName(zone).quests.find((q) => q.id === id)!;
const inBox = (z: ZoneDef, x: number, y: number): boolean => x >= z.extent!.box[0] && x <= z.extent!.box[2] && y >= z.extent!.box[1] && y <= z.extent!.box[3];
const allSpots = (places: Place[] | undefined): Spot[] => (places ?? []).flatMap((p) => p.at);

/** Goals that ask for a place to be (a `use` of a spell alone has none, and bring and standing never do). */
const needsSpot = (g: QuestGoal): boolean => ['kill', 'loot', 'gather', 'escort', 'explore'].includes(g.kind) || (g.kind === 'use' && !!(g.object ?? g.target));

describe('the zones\' extents', () => {
  it('gives each of the 39 zones the box of its picture, on its continent', () => {
    expect(zones).toHaveLength(39);
    for (const z of zones) {
      expect(z.extent, z.name).toBeDefined();
      expect([0, 1]).toContain(z.extent!.map);
      const [minX, minY, maxX, maxY] = z.extent!.box;
      expect(minX).toBeLessThan(maxX);
      expect(minY).toBeLessThan(maxY);
    }
    expect(zoneByName('Elwynn Forest').extent).toEqual({ map: 0, box: [-10254, -1935, -7940, 1535] });
    expect(zoneByName('Westfall').extent).toEqual({ map: 0, box: [-11733, -483, -9400, 3017] });
    expect(zoneByName('Durotar').extent!.map).toBe(1);
  });

  it('reads one whole-area row of the client\'s table per zone, and refuses a zone with none', () => {
    const table = { columns: ['Region', 'MapID', 'AreaID', 'WMOGroupID'], rows: [{ Region: '-100.4,-50.6,-1000000,100.4,50.4,1000000', MapID: '1', AreaID: '9', WMOGroupID: '0' }, { Region: '0,0,0,1,1,1', MapID: '1', AreaID: '9', WMOGroupID: '7' }] };
    expect(zoneExtents(table, [9]).get(9)).toEqual({ map: 1, box: [-100, -51, 100, 50] });
    expect(() => zoneExtents(table, [10])).toThrow(/zone 10 has 0 whole-area rows/);
  });
});

describe('the clusters', () => {
  it('turns a camp of points into one spot [x, y, r, n] and keeps two camps apart', () => {
    const camp = (cx: number, cy: number): Array<[number, number]> => [[cx, cy], [cx + 20, cy], [cx, cy + 20], [cx - 20, cy], [cx, cy - 20]];
    const spots = clusterSpots([...camp(0, 0), ...camp(1000, 0), [1010, 5]], 50, 20);
    expect(spots).toEqual([[1002, 1, 22, 6], [0, 0, 20, 5]]);
    expect(clusterSpots([[5, 5]], 50, 20)).toEqual([[5, 5, 0, 1]]);
    expect(clusterSpots([], 50, 20)).toEqual([]);
  });

  it('widens its radius past the most clusters it may keep, keeping every point', () => {
    const line: Array<[number, number]> = Array.from({ length: 40 }, (_, i) => [i * 200, 0]);
    const spots = clusterSpots(line, 50, 8);
    expect(spots.length).toBeLessThanOrEqual(8);
    expect(spots.reduce((s, c) => s + c[3], 0)).toBe(40);
  });

  it('puts a point in the zone whose box holds it, the importer\'s label winning a tie of boxes, and none outside every box', () => {
    const extents = new Map([[1, { map: 0, box: [0, 0, 100, 100] as [number, number, number, number] }], [2, { map: 0, box: [50, 50, 200, 200] as [number, number, number, number] }]]);
    const loc = new ZoneLocator(extents, [{ map: 0, x: 150, y: 150, zone: 2, entries: [] }]);
    expect(loc.of(0, 10, 10)).toBe(1);
    expect(loc.of(0, 150, 150)).toBe(2);
    expect(loc.of(0, 75, 75, 1)).toBe(1);
    expect(loc.of(0, 75, 75, 2)).toBe(2);
    expect(loc.of(0, 75, 75, 9)).toBe(2);
    expect(loc.of(0, 500, 500)).toBeNull();
    expect(loc.of(1, 10, 10)).toBeNull();
  });
});

describe('the quests\' positions', () => {
  it('counts, per side, the quests with every position, with some and with none', () => {
    const tally = (side: 'alliance' | 'horde') => {
      const t = { quests: 0, complete: 0, some: 0, none: 0 };
      for (const z of zones) {
        for (const q of z.quests) {
          if (q.side && q.side !== side) continue;
          const have = [!!q.at?.giver, !!q.at?.ender, ...(q.goals ?? []).filter(needsSpot).map((g) => !!(g as { at?: Place[] }).at)];
          t.quests++;
          if (have.every(Boolean)) t.complete++;
          else if (have.some(Boolean)) t.some++;
          else t.none++;
        }
      }
      return t;
    };
    expect(tally('alliance')).toEqual({ quests: 1129, complete: 1077, some: 49, none: 3 });
    expect(tally('horde')).toEqual({ quests: 996, complete: 940, some: 54, none: 2 });
  });

  it('counts the givers by where they stand: the zone, another zone of the world, a map outside every zone, a dropped item, a game object', () => {
    const by = { own: 0, other: 0, map: 0, drop: 0, object: 0, escort: 0, none: 0 };
    for (const z of zones) {
      for (const q of z.quests) {
        const g = q.at?.giver;
        if (!g) by.none++;
        else if (q.at?.from === 'drop') by.drop++;
        else if (q.at?.from === 'object') by.object++;
        else if (q.at?.from === 'escort') by.escort++;
        else if (g[0].map !== undefined) by.map++;
        else if (g[0].zone !== undefined) by.other++;
        else by.own++;
      }
    }
    expect(by).toEqual({ own: 1271, other: 168, map: 6, drop: 52, object: 144, escort: 0, none: 37 });
  });

  it('places every position inside its zone\'s extent, or in another zone\'s, or on a continent when in none', () => {
    const byId = new Map(zones.map((z) => [z.id, z]));
    for (const z of zones) {
      for (const q of z.quests) {
        const lists: Place[][] = [q.at?.giver ?? [], q.at?.ender ?? [], ...(q.goals ?? []).map((g) => (g as { at?: Place[] }).at ?? [])];
        for (const list of lists) {
          for (const p of list) {
            const home = p.zone ? byId.get(p.zone)! : p.map !== undefined ? null : z;
            if (p.zone) expect(p.zone, q.id).not.toBe(z.id);
            for (const [x, y] of p.at) if (home) expect(inBox(home, x, y), `${q.id} ${q.name}: (${x}, ${y})`).toBe(true);
          }
        }
      }
    }
  });

  it('puts a Westfall kill quest\'s targets in Westfall, and its giver at his post', () => {
    const q = questNamed('Westfall', 'The People\'s Militia');
    const westfall = zoneByName('Westfall');
    expect(q.giver).toBe('Gryan Stoutmantle');
    expect(q.at?.giver).toEqual([{ at: [[-10509, 1045, 0, 1]] }]);
    const kills = q.goals!.filter((g) => g.kind === 'kill');
    expect(kills.map((g) => g.target)).toEqual(['npc:504@40', 'npc:95@40']);
    for (const g of kills) {
      const spots = allSpots((g as { at?: Place[] }).at);
      expect(spots.length).toBeGreaterThan(3);
      expect(spots.length).toBeLessThanOrEqual(20);
      expect(spots.every(([x, y]) => inBox(westfall, x, y))).toBe(true);
      expect(spots.reduce((s, c) => s + c[3], 0)).toBeGreaterThan(20);
    }
  });

  it('puts the innkeeper at Goldshire in Elwynn Forest, and the flight master at Stormwind', () => {
    const elwynn = zoneByName('Elwynn Forest');
    expect(elwynn.places!.inns.find((m) => m.entry === 295)).toEqual({ entry: 295, name: 'Innkeeper Farley', at: [-9463, 16], side: 'alliance' });
    expect(elwynn.places!.flights.map((m) => m.name)).toEqual(['Dungar Longdrink']);
    expect(zoneByName('Westfall').places!.inns.map((m) => m.name)).toEqual(['Innkeeper Heather']);
  });

  it('counts the zones\' landmarks and nodes', () => {
    const total = (k: 'inns' | 'flights' | 'vendors') => zones.reduce((s, z) => s + z.places![k].length, 0);
    expect([total('inns'), total('flights'), total('vendors')]).toEqual([45, 59, 241]);
    const nodes = zones.flatMap((z) => z.nodes);
    expect(nodes).toHaveLength(344);
    expect(nodes.filter((n) => n.at).length).toBe(340);
    for (const z of zones) for (const n of z.nodes) for (const [x, y] of n.at ?? []) expect(inBox(z, x, y), `${z.name} ${n.name}`).toBe(true);
    // A vendor sells food or drink: Westfall's farmer Saldean and quartermaster, Elwynn's Brog Hamfist.
    expect(zoneByName('Elwynn Forest').places!.vendors.map((m) => m.name)).toContain('Brog Hamfist');
  });

  it('gives every zone its graveyards, each a place for a ghost of either side to wake', () => {
    for (const z of zones) {
      const yards = z.places!.graveyards;
      expect(yards.length, z.name).toBeGreaterThan(0);
      for (const side of ['alliance', 'horde'] as const) expect(yards.some((y) => !y.side || y.side === side), `${z.name} ${side}`).toBe(true);
      for (const y of yards) expect(y.name.length).toBeGreaterThan(0);
    }
    expect(zoneByName('Elwynn Forest').places!.graveyards.map((y) => y.name)).toContain('Elwynn Forest, Goldshire');
    // The game masters' test row of the dump is not a place.
    expect(zones.flatMap((z) => z.places!.graveyards).some((y) => /^TEST/.test(y.name))).toBe(false);
  });

  it('places the zones\' ordinary monsters: their spawn points inside the zone\'s box, as spots, the biggest first', () => {
    let placed = 0;
    for (const z of zones) {
      for (const m of z.mobs) {
        if (!m.at) continue;
        placed++;
        expect(m.at.length).toBeLessThanOrEqual(20);
        for (const [x, y, r, n] of m.at) {
          expect(inBox(z, x, y), `${z.name} ${m.name}`).toBe(true);
          expect(r).toBeGreaterThanOrEqual(0);
          expect(n).toBeGreaterThanOrEqual(1);
        }
        for (let i = 1; i < m.at.length; i++) expect(m.at[i][3]).toBeLessThanOrEqual(m.at[i - 1][3]);
      }
    }
    // 2,586 of the 2,617 monsters have spawn points inside their zone's box (the others are the importer's label against the box: quest-places-missing.txt lists them).
    expect(placed).toBe(2586);
  });

  it('takes a giver in a neighbouring zone where he really stands, with that zone\'s id', () => {
    const q = questNamed('Dun Morogh', 'Stout to Kadrell');
    expect(q.at?.giver).toEqual([{ zone: 'zone:38', at: [[-5480, -2447, 0, 1]] }]);
    expect(q.at?.from).toBeUndefined();
    expect(zoneByName('Loch Modan').id).toBe('zone:38');
  });

  it('takes a quest an item starts where the item drops, the quest\'s own zone first, else every zone its droppers stand in', () => {
    const q = questNamed('Westfall', 'Furlbrow\'s Deed');
    expect(q.giver).toBe('Westfall Deed');
    expect(q.at?.from).toBe('drop');
    expect(q.at?.giver!.map((p) => p.zone)).toEqual(['zone:12']);
    expect(q.at?.ender).toEqual([{ at: [[-9852, 918, 0, 1]] }]);
  });

  it('takes a quest a game object gives where the object stands', () => {
    const q = questNamed('Elwynn Forest', 'Discover Rolf\'s Fate');
    expect(q.giver).toBe('A half-eaten body');
    expect(q.at).toMatchObject({ from: 'object', giver: [{ at: [[-9336, -986, 0, 1]] }] });
  });

  it('puts an area trigger\'s position on an explore objective, and a giver in a capital on its map', () => {
    const q = questNamed('Elwynn Forest', 'The Fargodeep Mine');
    expect((q.goals![0] as { at?: Place[] }).at).toEqual([{ at: [[-9844, 128, 10, 1]] }]);
    const horde = questNamed('Durotar', 'The New Horde');
    expect(horde.at?.giver).toEqual([{ map: 1, at: [[1906, -4161, 0, 1]] }]);
  });

  it('leaves a monster with no spawn point with no spot (a summoned one), and a quest the dump gives no giver for', () => {
    const summoned = questNamed('Stonetalon Mountains', 'Earthen Arise');
    const kill = summoned.goals!.find((g) => g.kind === 'kill')!;
    expect((kill as { summon?: unknown }).summon).toBeDefined();
    expect((kill as { at?: unknown }).at).toBeUndefined();
    expect(questById('Teldrassil', 'quest:934').at).toBeUndefined();
  });

  it('keeps the world small: a spot is four whole numbers and the zone\'s lists are short', () => {
    let spots = 0;
    for (const z of zones) {
      for (const q of z.quests) {
        for (const list of [q.at?.giver, q.at?.ender, ...(q.goals ?? []).map((g) => (g as { at?: Place[] }).at)]) {
          for (const p of list ?? []) {
            expect(p.at.length).toBeLessThanOrEqual(20);
            spots += p.at.length;
          }
        }
      }
    }
    expect(spots).toBeLessThan(25000);
  });
});

describe('the validation', () => {
  const broken = (change: (z: ZoneDef[]) => void): string[] => {
    const c = cloneContent();
    change(c.zones);
    return validateContent(c);
  };

  it('accepts the world as imported', () => {
    expect(validateContent(cloneContent())).toEqual([]);
    expect(BASE).toBeDefined();
  });

  it('refuses a spot outside the extent of its zone, one that is not four whole numbers, and an unknown zone', () => {
    expect(broken((zs) => (zs[0].quests.find((q) => q.at?.ender)!.at!.ender![0].at[0] = [9e6, 0, 0, 1]))[0]).toMatch(/lies outside the extent of zone:/);
    expect(broken((zs) => (zs[0].nodes[0].at![0] = [1.5, 0, 0, 1] as Spot))[0]).toMatch(/expected a spot \[x, y, r, n\] of whole numbers/);
    expect(broken((zs) => (zs[0].quests.find((q) => q.at?.giver)!.at!.giver![0].zone = 'zone:9999'))[0]).toMatch(/unknown zone "zone:9999"/);
  });

  it('refuses a landmark outside its zone, a place naming a zone and a map, an objective naming another zone, and a missing extent', () => {
    expect(broken((zs) => (zs[0].places!.inns[0].at = [0, 0]))[0]).toMatch(/lies outside the extent/);
    expect(broken((zs) => (zs.flatMap((z) => z.quests).find((q) => q.at?.giver?.[0].zone)!.at!.giver![0].map = 1))[0]).toMatch(/a zone or a map, never both|never both/);
    expect(broken((zs) => {
      const g = zs[0].quests.flatMap((q) => q.goals ?? []).find((x) => x.kind === 'kill' && (x as { at?: Place[] }).at) as { at: Place[] };
      g.at[0].zone = zs[1].id;
    })[0]).toMatch(/an objective is done in its own zone/);
    // (The race that starts in that zone also loses its start spot's extent: the zone's own message is among the errors.)
    expect(broken((zs) => delete zs[3].extent).join('\n')).toMatch(/zones\[3\]\.extent: expected \{ map: 0 \| 1, box/);
  });

  it('allows a tolerance of a yard past the box, never more', () => {
    expect(PLACE_TOLERANCE).toBe(1);
    const edge = (dx: number): string[] => broken((zs) => {
      const q = zs[0].quests.find((x) => x.at?.ender)!;
      q.at!.ender = [{ at: [[zs[0].extent!.box[2] + dx, zs[0].extent!.box[1] + 5, 0, 1]] }];
    });
    expect(edge(1)).toEqual([]);
    expect(edge(2)[0]).toMatch(/lies outside the extent/);
  });
});
