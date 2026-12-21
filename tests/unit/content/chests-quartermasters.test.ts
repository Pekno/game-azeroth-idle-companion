import { describe, expect, it } from 'vitest';
import { validateContent } from '../../../src/content/index.ts';
import { PERSON_ROLES, type ChestDef, type Person, type ZoneDef } from '../../../src/content/types.ts';
import { buildTowns } from '../../../src/sim/towns.ts';
import { CONTENT, cloneContent } from '../helpers/content.ts';

/*
 * What the import of 2026-12-21 added (issues #545, #516, #515), on the real world: the treasure chests with their places, respawns, loot and locks; the faction
 * quartermasters, in the zones and inside the dungeons; and the names of the places the towns' people stand in, read first by the sim's town names.
 */

const zones = CONTENT.zones;
const zone = (id: string): ZoneDef => zones.find((z) => z.id === id)!;
const pointsOf = (row: number[]): number => (row.length - 5) / 2;
const people = zones.flatMap((z) => (z.people ?? []).map((p) => ({ ...p, zone: z.id })));
const named = (name: string): Person & { zone: string } => people.find((p) => p.name === name)!;

describe('the treasure chests', () => {
  const withChests = zones.filter((z) => z.chests);

  it('lists the chests of 35 zones with their points, their loot tables of the world and their model', () => {
    expect(withChests).toHaveLength(35);
    expect(withChests.reduce((n, z) => n + z.chests!.length, 0)).toBe(131);
    let points = 0;
    for (const z of withChests) {
      expect(z.spawns!.chests, z.name).toBeDefined();
      for (const r of z.spawns!.chests!) points += pointsOf(r);
      for (const c of z.chests!) {
        expect(c.id, z.name).toMatch(new RegExp(`^chest:\\d+@${z.id.slice(5)}$`));
        expect(c.loot in CONTENT.lootTables, `${z.name} ${c.name}`).toBe(true);
        expect(c.display).toBeGreaterThan(0);
      }
    }
    expect(points).toBe(1553);
    expect(zones.filter((z) => !z.chests).every((z) => !z.spawns!.chests)).toBe(true);
  });

  it("gives Elwynn Forest's Battered and Solid Chests, each point with the dump's own respawn", () => {
    const z = zone('zone:12');
    expect(z.chests!.map((c) => [c.id, c.name, c.loot])).toEqual([
      ['chest:106318@12', 'Battered Chest', 'gobject:2277'],
      ['chest:2843@12', 'Battered Chest', 'gobject:2265'],
      ['chest:2850@12', 'Solid Chest', 'gobject:2281'],
    ]);
    expect(z.chests!.some((c) => c.lock)).toBe(false);
    const row = z.spawns!.chests![0];
    expect(row.slice(0, 5)).toEqual([0, 54, 0, 300, 900]);
    expect(row.slice(5, 9)).toEqual([-9940, -1119, -9924, -1115]);
    // Its pool: Elwynn's chests are limited by pools of the dump, listed after the monsters' and nodes'.
    expect(z.spawns!.pools![54][0]).toBeGreaterThan(0);
  });

  it('keeps no quest container, trapped or scripted object, no dungeon chest, and no mining vein or herb as a chest', () => {
    const names = new Set(withChests.flatMap((z) => z.chests!.map((c) => c.name)));
    expect([...names].sort()).toEqual([
      'Alliance Chest', 'Armor Crate', 'Battered Chest', 'Battered Footlocker', 'Box of Assorted Parts', 'Cat Figurine', 'Dented Footlocker', 'Giant Clam', 'Horde Chest',
      'Large Mithril Bound Chest', 'Large Solid Chest', 'Mossy Footlocker', 'Ritual Candle', 'Scarlet Footlocker', 'Solid Chest', 'Waterlogged Footlocker', 'Weapon Crate',
    ]);
    for (const n of ['Copper Vein', 'Peacebloom', 'Mathystra Relic', 'Horde Supply Crate', 'Gordunni Scroll', 'Blood of Heroes', 'Sack of Oats', 'Gahz\'ridian', 'Supply Crate', 'Scarab Coffer', 'Four Horsemen Chest']) expect(names.has(n), n).toBe(false);
  });

  it('asks a Pick Lock skill of the footlockers and nothing of the others: 328 of the 1553 points, no key item', () => {
    const locked = new Map<string, number>();
    let all = 0;
    for (const z of withChests) {
      const c = z.chests as ChestDef[];
      for (const r of z.spawns!.chests!) {
        if (r[0] < 0) continue;
        const l = c[r[0]].lock;
        if (!l) continue;
        expect(l.key, c[r[0]].name).toBeUndefined();
        const k = `${c[r[0]].name} ${l.pick}`;
        locked.set(k, (locked.get(k) ?? 0) + pointsOf(r));
        all += pointsOf(r);
      }
    }
    expect(Object.fromEntries([...locked].sort())).toEqual({
      'Battered Footlocker 110': 52, 'Battered Footlocker 150': 6, 'Battered Footlocker 70': 111, 'Dented Footlocker 175': 4, 'Dented Footlocker 200': 12, 'Dented Footlocker 225': 13,
      'Large Mithril Bound Chest 250': 3, 'Mossy Footlocker 175': 12, 'Mossy Footlocker 225': 21, 'Scarlet Footlocker 250': 10, 'Waterlogged Footlocker 110': 15, 'Waterlogged Footlocker 150': 7, 'Waterlogged Footlocker 70': 62,
    });
    expect(all).toBe(328);
  });

  it('refuses a chest with no loot table, a lock of nothing, and a point that names a chest the zone has not', () => {
    const broken = (edit: (z: ZoneDef) => void): string[] => {
      const c = cloneContent();
      edit(c.zones.find((q) => q.id === 'zone:12')!);
      return validateContent(c).filter((e) => e.includes('chest'));
    };
    expect(validateContent(CONTENT).filter((e) => e.includes('chest'))).toEqual([]);
    expect(broken((z) => void (z.chests![0].loot = 'gobject:0'))).toEqual([expect.stringContaining('unknown loot table')]);
    expect(broken((z) => void (z.chests![0].lock = {}))).toEqual([expect.stringContaining('.lock: expected { pick?')]);
    expect(broken((z) => void (z.spawns!.chests![0][0] = 9))).toEqual([expect.stringContaining('neither a chest of the zone (3)')]);
  });
});

describe('the faction quartermasters', () => {
  const quarter = people.filter((p) => p.roles.includes('quartermaster'));

  it('has the role after the others, and sells or takes for exactly the people who have it', () => {
    expect(PERSON_ROLES.at(-1)).toBe('quartermaster');
    expect(quarter).toHaveLength(42);
    for (const p of people) expect(p.roles.includes('quartermaster'), p.name).toBe(!!(p.sells || p.takes));
    for (const p of quarter) for (const f of [...(p.sells ?? []), ...(p.takes ?? [])]) expect(f in CONTENT.reputations, `${p.name} ${f}`).toBe(true);
  });

  it('puts the sellers of the four factions with goods where the dump has them: Argent Dawn, Cenarion Circle and Timbermaw Hold in the zones, the Thorium Brotherhood inside Blackrock Depths', () => {
    const sellers = (faction: string) => quarter.filter((p) => p.sells?.includes(faction)).map((p) => `${p.name} ${p.zone}`).sort();
    expect(sellers('faction:529')).toEqual(['Argent Quartermaster Hasana zone:85', 'Argent Quartermaster Lightspark zone:28', 'Quartermaster Miranda Breechlock zone:139']);
    expect(sellers('faction:609')).toEqual(['Aendel Windspear zone:1377', 'Kania zone:1377', 'Mishta zone:1377', 'Vargus zone:1377']);
    expect(sellers('faction:576')).toEqual(['Gorn One Eye zone:361', 'Meilosh zone:361']);
    expect(sellers('faction:59')).toEqual([]);
    const lokhtos = CONTENT.dungeons.find((d) => d.id === 'dungeon:230')!.people!;
    expect(lokhtos).toHaveLength(1);
    expect(lokhtos[0]).toMatchObject({ entry: 12944, name: 'Lokhtos Darkbargainer', at: [913, -186], roles: ['vendor', 'quartermaster'], sells: ['faction:59'], takes: ['faction:59'] });
    for (const f of Object.keys(CONTENT.factionGoods)) expect(quarter.some((p) => p.sells?.includes(f)) || CONTENT.dungeons.some((d) => d.people?.some((p) => p.sells?.includes(f))), f).toBe(true);
  });

  it('lists a person of the dump who takes the turn-ins of every faction the world keeps, the ones inside an instance apart', () => {
    for (const f of Object.keys(CONTENT.reputations)) {
      const inZone = quarter.some((p) => p.sells?.includes(f) || p.takes?.includes(f));
      const inside = [...CONTENT.dungeons, ...CONTENT.raids].some((d) => d.people?.some((p) => p.sells?.includes(f) || p.takes?.includes(f)));
      expect(inZone || inside, f).toBe(true);
    }
    const inside = [...CONTENT.dungeons, ...CONTENT.raids].flatMap((d) => (d.people ?? []).map((p) => `${d.id} ${p.name}`));
    expect(inside.sort()).toEqual(['dungeon:230 Lokhtos Darkbargainer', 'dungeon:429:1 Knot Thimblejack', 'dungeon:429:2 Knot Thimblejack', 'dungeon:429:3 Knot Thimblejack', 'raid:531 Kandrostrasz']);
  });

  it('keeps the other role flags of a quartermaster who is also a vendor, and the side of one only a side may use', () => {
    expect(named('Gorn One Eye').roles).toEqual(['vendor', 'quartermaster']);
    expect(named('Master Smith Burninate')).toMatchObject({ zone: 'zone:51', takes: ['faction:59'] });
    expect(named('Rashona Straglash').side).toBe('horde');
    expect(named('Clavicus Knavingham')).toMatchObject({ side: 'alliance', city: 'stormwind' });
  });
});

describe('the towns\' names (#515)', () => {
  const towns = buildTowns(CONTENT);
  const townOf = (person: string) => towns.find((t) => t.people.some((p) => p.name === person))!;

  it('names the six starting zones\' towns after their subzone, not their innkeeper', () => {
    expect(townOf('Innkeeper Farley').name).toBe('Goldshire');
    expect(townOf('Innkeeper Belm').name).toBe('Kharanos');
    expect(townOf('Innkeeper Keldamyr').name).toBe('Dolanaar');
    expect(townOf('Innkeeper Grosk').name).toBe('Razor Hill');
    expect(townOf('Innkeeper Renee').name).toBe('Brill');
    expect(townOf('Innkeeper Kauth').name).toBe('Bloodhoof Village');
  });

  it('names no inn after its innkeeper, and reads the place of the people who anchor a town: 264 of the 272 carry one', () => {
    for (const t of towns.filter((x) => x.kind === 'inn')) expect(t.name, t.id).not.toBe(t.people[0].name);
    const anchors = people.filter((p) => !p.city && p.roles.some((r) => r === 'innkeeper' || r === 'flight' || r === 'repair'));
    expect(anchors).toHaveLength(272);
    expect(anchors.filter((p) => p.place)).toHaveLength(264);
    for (const p of people.filter((q) => q.place)) expect(p.city, p.name).toBeUndefined();
  });

  it('falls back to the flight node\'s place, then to the person, for the eight anchors the ground does not name', () => {
    const unnamed = people.filter((p) => !p.city && !p.place && p.roles.some((r) => r === 'innkeeper' || r === 'flight' || r === 'repair')).map((p) => p.name).sort();
    expect(unnamed).toEqual(['Ariena Stormfeather', 'Bernard Brubaker', 'Graw Cornerstone', 'Jekyll Flandring', 'Kiknikle', 'Pizznukle', 'Vrang Wildgore', 'Yuka Screwspigot']);
    const lakeshire = towns.find((t) => t.people.some((p) => p.name === 'Ariena Stormfeather'))!;
    expect(lakeshire.name).toBe('Lakeshire');
  });
});
