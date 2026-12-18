import { describe, expect, it } from 'vitest';
import { CITIES, PERSON_ROLES, type Person, type ZoneDef } from '../../../src/content/types.ts';
import { validateContent } from '../../../src/content/index.ts';
import { CONTENT, cloneContent } from '../helpers/content.ts';

/*
 * The people who serve in the zones (issue #502, docs/content/quest-places.md, « The people »), on the real world: the shape, the capitals, trainers' subjects, and
 * samples read from the dump (Razor Hill's innkeeper with a stable master and three class trainers near, the Crossroads' with no class trainer), and the validator's refusals.
 */

const zones = CONTENT.zones;
const people = zones.flatMap((z) => (z.people ?? []).map((p) => ({ ...p, zone: z.id })));
const named = (name: string): Person & { zone: string } => people.find((p) => p.name === name)!;
const near = (p: Person & { zone: string }, yards = 150): Array<Person & { zone: string }> => people.filter((q) => q.zone === p.zone && q !== p && Math.hypot(q.at[0] - p.at[0], q.at[1] - p.at[1]) <= yards);
const classes = (list: Person[]): string[] => list.flatMap((q) => (q.trains && typeof q.trains === 'object' && 'class' in q.trains ? [q.trains.class] : []));

describe('the people of the zones', () => {
  it('lists, in each of the 39 zones, whoever the dump flags as a service, in whole yards inside its zone, once each in the order of the roles', () => {
    expect(zones.every((z) => z.people)).toBe(true);
    expect(people).toHaveLength(1511);
    for (const z of zones) {
      const [x0, y0, x1, y1] = z.extent!.box;
      for (const p of z.people!) {
        expect(p.at.every(Number.isInteger), p.name).toBe(true);
        expect(p.at[0] >= x0 - 1 && p.at[0] <= x1 + 1 && p.at[1] >= y0 - 1 && p.at[1] <= y1 + 1, `${z.name} ${p.name}`).toBe(true);
        expect(p.roles.length).toBeGreaterThan(0);
        expect(p.roles.map((r) => PERSON_ROLES.indexOf(r))).toEqual([...p.roles.map((r) => PERSON_ROLES.indexOf(r))].sort((a, b) => a - b));
        expect(!!p.trains, `${p.name}`).toBe(p.trains === undefined ? false : p.roles.includes('trainer'));
      }
      const keys = z.people!.map((p) => [p.entry, ...p.at]);
      expect(keys).toEqual([...keys].sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]));
    }
  });

  it('counts the people by role', () => {
    const count = (r: string) => people.filter((p) => p.roles.includes(r as never)).length;
    expect(Object.fromEntries(PERSON_ROLES.map((r) => [r, count(r)]))).toEqual({ vendor: 855, flight: 61, trainer: 480, innkeeper: 45, banker: 26, guild: 6, tabard: 13, battlemaster: 18, auctioneer: 29, stable: 44, repair: 284 });
  });

  it('puts Razor Hill\'s innkeeper beside a stable master and the Warrior, Hunter and Rogue trainers; the Crossroads\' innkeeper has no class trainer near', () => {
    const grosk = named('Innkeeper Grosk');
    expect(grosk).toMatchObject({ zone: 'zone:14', title: 'Innkeeper', at: [340, -4686], side: 'horde' });
    expect(near(grosk).some((p) => p.roles.includes('stable'))).toBe(true);
    expect(classes(near(grosk))).toEqual(expect.arrayContaining(['Guerrier', 'Chasseur', 'Voleur']));
    const crossroads = named('Innkeeper Boorand Plainswind');
    expect(near(crossroads).some((p) => p.roles.includes('stable'))).toBe(true);
    expect(classes(near(crossroads))).toEqual([]);
  });

  it('gives each capital\'s innkeeper its city, though the capital is no zone: Undercity and Ironforge by the client\'s box, the others by the ground', () => {
    const where: Record<string, string> = { 'Innkeeper Gryshka': 'orgrimmar', 'Innkeeper Norman': 'undercity', 'Innkeeper Pala': 'thunderbluff', 'Innkeeper Allison': 'stormwind', 'Innkeeper Firebrew': 'ironforge', 'Innkeeper Saelienne': 'darnassus' };
    for (const [name, city] of Object.entries(where)) expect(named(name).city, name).toBe(city);
    expect(new Set(people.flatMap((p) => (p.city ? [p.city] : []))).size).toBe(CITIES.length);
    expect(named('Innkeeper Grosk').city).toBeUndefined();
  });

  it('counts the innkeepers by the dump\'s own title: the 45 « Innkeeper » are the innkeepers, and the eight flagged mount sellers and the like are not', () => {
    expect(people.filter((p) => p.title === 'Innkeeper')).toHaveLength(45);
    expect(people.filter((p) => p.roles.includes('innkeeper'))).toHaveLength(45);
    expect(people.filter((p) => p.roles.includes('innkeeper') && p.title !== 'Innkeeper')).toEqual([]);
  });

  it('makes an inn of an innkeeper only: none of the eight flagged mount sellers is one, Durotar\'s inns are Razor Hill\'s and Orgrimmar\'s', () => {
    const eight = [384, 1261, 7955, 4731, 7952, 3685, 4730, 9087];
    for (const z of zones) {
      expect(z.places!.inns.filter((i) => eight.includes(i.entry)), z.name).toEqual([]);
      expect(z.places!.inns.map((i) => i.entry).sort(), z.name).toEqual((z.people ?? []).filter((p) => p.roles.includes('innkeeper')).map((p) => p.entry).sort());
    }
    expect(eight.every((e) => people.some((p) => p.entry === e && !p.roles.includes('innkeeper')))).toBe(true);
    expect(zones.find((z) => z.id === 'zone:14')!.places!.inns.map((i) => i.name)).toEqual(['Innkeeper Grosk', 'Innkeeper Gryshka']);
    expect(zones.reduce((n, z) => n + z.places!.inns.length, 0)).toBe(45);
  });

  it('says what a trainer teaches: a class, a profession of the game, another skill line, pets, riding', () => {
    expect(named('Tarshaw Jaggedscar').trains).toEqual({ class: 'Guerrier' });
    expect(named('Dwukk').trains).toEqual({ profession: 'blacksmithing' });
    expect(named('Krunn').trains).toEqual({ profession: 'mining' });
    expect(named('Rawrk').trains).toEqual({ skill: 129 });
    expect(named('Harruk').trains).toBe('pets');
    expect(people.filter((p) => p.trains === 'riding')).toHaveLength(8);
    expect(people.filter((p) => p.roles.includes('trainer') && !p.trains)).toHaveLength(14);
  });
});

describe('the people\'s validation', () => {
  const broken = (edit: (people: Person[], z: ZoneDef) => void): string[] => {
    const c = cloneContent();
    const z = c.zones.find((q) => q.id === 'zone:14')!;
    edit(z.people!, z);
    return validateContent(c).filter((e) => e.includes('.people'));
  };
  const plain = (list: Person[]): Person => list.find((p) => !p.trains)!;
  const trainer = (list: Person[]): Person => list.find((p) => p.trains && typeof p.trains === 'object' && 'class' in p.trains)!;

  it('accepts the real world', () => {
    expect(validateContent(CONTENT).filter((e) => e.includes('.people'))).toEqual([]);
  });

  it('names a person outside the zone, a number not whole, a role unknown, twice or out of order, and a city unknown', () => {
    expect(broken((l) => void (plain(l).at[0] = 9e5))).toEqual([expect.stringContaining('lies outside the extent of zone:14')]);
    expect(broken((l) => void (plain(l).at[0] = 1.5))).toEqual([expect.stringContaining('.at: expected [x, y] of whole yards')]);
    expect(broken((l) => void (plain(l).roles = ['flying' as never]))).toEqual([expect.stringContaining('.roles: expected one or more of vendor')]);
    expect(broken((l) => void (plain(l).roles = ['vendor', 'vendor']))).toEqual([expect.stringContaining('a role is listed twice')]);
    expect(broken((l) => void (plain(l).roles = ['repair', 'vendor']))).toEqual([expect.stringContaining('expected the order vendor')]);
    expect(broken((l) => void (plain(l).city = 'gilneas' as never))).toEqual([expect.stringContaining('.city: expected one of orgrimmar')]);
  });

  it('refuses trains on someone who is no trainer, and a class or a profession the game does not have', () => {
    expect(broken((l) => void (l.find((p) => !p.roles.includes('trainer'))!.trains = 'pets'))).toEqual([expect.stringContaining('only a trainer trains')]);
    expect(broken((l) => void (trainer(l).trains = { class: 'Gnome' }))).toEqual([expect.stringContaining('unknown class "Gnome"')]);
    expect(broken((l) => void (trainer(l).trains = { profession: 'engineering' }))).toEqual([expect.stringContaining('unknown profession "engineering"')]);
    expect(broken((l) => void (trainer(l).trains = { skill: 0 }))).toEqual([expect.stringContaining('expected a skill line id above 0')]);
  });
});
