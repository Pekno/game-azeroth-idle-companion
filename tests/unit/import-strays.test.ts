import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { planNodeStrays, planStrays, type PlaceSpawn, type PlacesConfig } from '../../tools/import-cmangos/places.ts';
import { CONTENT } from './helpers/content.ts';

/*
 * The copies filed under the wrong zone (#317, the owner, 2026-12-14, option A): `config.json` `positions.strays` names the monsters, npcs and nodes the
 * importer filed under `zone` that the client's terrain puts in `of`, and the importer drops them there, failing when the claim is untrue or matches nothing.
 */

const config = JSON.parse(readFileSync(new URL('../../tools/import-cmangos/config.json', import.meta.url), 'utf8')) as { positions: { strays: NonNullable<PlacesConfig['strays']> } };
const strays = config.positions.strays;

const spawn = (x: number, entry: number): PlaceSpawn => ({ map: 1, x, y: 0, zone: 16, entries: [[entry, 100]] });
// A fake terrain: x >= 1000 is Frostwhisper Gorge (a child of Winterspring 618), x < 0 is Orgrimmar (1637, no parent), the rest Azshara 16.
const chain = (_map: number, x: number): number[] => (x >= 1000 ? [2255, 618] : x < 0 ? [1637] : [16]);
const never = (): boolean => false;
const always = (): boolean => true;
const list = (...xs: Array<[PlaceSpawn, number | null]>) => xs.map(([s, zone]) => ({ spawn: s, zone }));

describe('the monsters and npcs filed under the wrong zone', () => {
  const entry = [{ zone: 16, of: 618, monsters: [7], why: 'x' }];

  it('names the spawn points to leave out of the zone, only those of the entry filed in it', () => {
    const a = spawn(1100, 7);
    const b = spawn(1200, 7);
    const other = { ...spawn(1300, 7), zone: 17 };
    const unrelated = spawn(1400, 8);
    const out = planStrays(entry, list([a, 16], [b, 16], [other, 17], [unrelated, 16]), chain, always);
    expect([...out.keys()]).toEqual([a, b]);
    expect([...out.get(a)!]).toEqual([7]);
  });

  it('fails when a point stands in the zone itself, or in no area of `of`', () => {
    expect(() => planStrays(entry, list([spawn(1100, 7), 16], [spawn(500, 7), 16]), chain, always)).toThrow(/stands in areas \[16\].*the claim is untrue/);
    expect(() => planStrays([{ zone: 16, of: 618, monsters: [7], why: 'x' }], list([spawn(-5, 7), 16]), chain, always)).toThrow(/claim is untrue/);
  });

  it('fails when `of` holds no place of the monster', () => {
    expect(() => planStrays(entry, list([spawn(1100, 7), 16]), chain, never)).toThrow(/holds no place of monster 7/);
  });

  it('an entry or a creature that matches nothing fails', () => {
    expect(() => planStrays(entry, list([spawn(1100, 8), 16]), chain, always)).toThrow(/creature 7 has no place filed under zone:16.*matches nothing/);
    expect(() => planStrays([{ zone: 16, of: 618, why: 'x' }], [], chain, always)).toThrow(/names no monster, no npc and no node/);
    expect(() => planStrays(entry, list([spawn(1100, 7), 16]), undefined, always)).toThrow(/no terrain/);
  });

  it('an npc is checked against the area alone: a town that is no zone of the world', () => {
    const inn = [{ zone: 16, of: 1637, npcs: [9], why: 'x' }];
    const s = spawn(-100, 9);
    expect([...planStrays(inn, list([s, 16]), chain, never).keys()]).toEqual([s]);
    expect(() => planStrays(inn, list([spawn(100, 9), 16]), chain, never)).toThrow(/claim is untrue/);
  });
});

describe('the node places filed under the wrong zone', () => {
  const entry = [{ zone: 16, of: 618, nodes: [5], why: 'x' }];
  const entriesOf = (): readonly number[] => [5, 6];

  it('drops only the points the terrain puts in `of`, and keeps the zone’s own', () => {
    const gone = spawn(1100, 5);
    const mine = spawn(500, 6);
    const out = planNodeStrays(entry, entriesOf, () => list([gone, 16], [mine, 16]), chain, always);
    expect([...out.keys()]).toEqual([gone]);
    expect([...out.get(gone)!]).toEqual([5]);
  });

  it('a point in neither area stops the import, and so does a node `of` does not hold or an entry that drops nothing', () => {
    expect(() => planNodeStrays(entry, entriesOf, () => list([spawn(-5, 5), 16]), chain, always)).toThrow(/in neither/);
    expect(() => planNodeStrays(entry, entriesOf, () => list([spawn(1100, 5), 16]), chain, never)).toThrow(/holds no place of the node/);
    expect(() => planNodeStrays(entry, entriesOf, () => list([spawn(500, 5), 16]), chain, always)).toThrow(/matches nothing/);
    expect(() => planNodeStrays(entry, () => undefined, () => [], chain, always)).toThrow(/has no node:5/);
  });
});

describe('the authored list in config.json', () => {
  it('says why, and names the Hederines, the Rich Thorium Vein and Ogunaro Wolfrunner under Azshara', () => {
    expect(strays).toHaveLength(2);
    for (const s of strays) expect(s.why.length).toBeGreaterThan(80);
    expect(strays[0]).toMatchObject({ zone: 16, of: 618, monsters: [7461, 7462, 7463], nodes: [175404] });
    expect(strays[1]).toMatchObject({ zone: 16, of: 1637, npcs: [3362] });
  });

  const zone = (n: number) => CONTENT.zones.find((z) => z.id === `zone:${n}`)!;

  it('Azshara holds no place of the three Hederines and no innkeeper Ogunaro; Winterspring still holds the Hederines', () => {
    for (const id of [7461, 7462, 7463]) {
      const azshara = zone(16).mobs.find((m) => m.id === `npc:${id}@16`);
      expect(azshara?.at ?? [], `npc:${id}@16`).toHaveLength(0);
      expect(zone(618).mobs.find((m) => m.id === `npc:${id}@618`)?.at?.length, `npc:${id}@618`).toBeGreaterThan(9);
    }
    expect(zone(16).places!.inns).toEqual([]);
    expect(zone(16).places!.inns.some((i) => i.entry === 3362)).toBe(false);
    expect(zone(14).places!.inns.length).toBeGreaterThan(0);
  });

  it('Azshara keeps its Rich Thorium Vein places except the two that stand in Winterspring’s gorges', () => {
    const at = zone(16).nodes.find((n) => n.id === 'node:175404@16')!.at!;
    expect(at.reduce((n, s) => n + s[3], 0)).toBe(25);
    expect(at.some((s) => Math.hypot(s[0] - 4312, s[1] + 4113) <= 2 || Math.hypot(s[0] - 4448, s[1] + 4533) <= 2)).toBe(false);
    expect(zone(618).nodes.find((n) => n.id === 'node:175404@618')!.at!.length).toBeGreaterThan(10);
  });
});
