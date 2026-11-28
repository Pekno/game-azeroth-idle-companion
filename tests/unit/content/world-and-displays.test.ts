import { describe, expect, it } from 'vitest';
import { BASE, CONTENT, WORLD } from '../helpers/content.ts';
import { buildContent, validateContent } from '../../../src/content/index.ts';
import { durabilityKey, makeItem } from '../../../src/sim/items.ts';
import { canPlay } from '../../../src/sim/hero.ts';
import { Rng } from '../../../src/sim/rng.ts';
import { type Loose, loose } from './shared.ts';

describe('the content', () => {
  it('the base and the world make a valid content; the world’s own id and name are left out', () => {
    const raw = buildContent(BASE, WORLD) as Loose;
    expect(validateContent(raw)).toEqual([]);
    expect(raw).not.toHaveProperty('id');
    expect(raw).not.toHaveProperty('name');
    // The base's default hero, the world's start zones.
    expect(CONTENT.hero).toMatchObject({ defaultRace: 'elfe-de-la-nuit', defaultClass: 'Druide', startZone: { humain: 'zone:12', orc: 'zone:14' } });
    expect(CONTENT.classes).toBe(BASE.classes);
  });

  it('every race has its mounts’ displays, the druid races their forms, every zone both sides’ flyers', () => {
    for (const r of BASE.races) {
      expect(r.mountDisplays, r.id).toHaveLength(2);
      expect(r.mountDisplays.every((d) => Number.isInteger(d) && d > 0), r.id).toBe(true);
      if (canPlay(CONTENT, r.id, 'Druide')) expect(r.forms?.bear && r.forms?.cat, r.id).toBeTruthy();
    }
    expect(BASE.races.filter((r) => r.forms).map((r) => r.id)).toEqual(['elfe-de-la-nuit', 'tauren']);
    const ids = new Set(CONTENT.flyers.map((f) => f.id));
    for (const f of CONTENT.flyers) expect(CONTENT.flyerNames[f.id], f.id).toBeTruthy();
    for (const z of CONTENT.zones) for (const side of ['alliance', 'horde'] as const) expect(ids.has(z.flyers[side]), `${z.id} ${side}`).toBe(true);
    const by = (name: string, side: 'alliance' | 'horde') => CONTENT.zones.find((z) => z.name === name)!.flyers[side];
    expect([by('Elwynn Forest', 'alliance'), by('Darkshore', 'alliance'), by('Tirisfal Glades', 'horde'), by('Durotar', 'horde'), by('Dustwallow Marsh', 'alliance')]).toEqual(['npc:541', 'npc:3837', 'npc:3574', 'npc:2224', 'npc:541']);
  });

  it('draws the road chest from a game object display, which the validation insists on', () => {
    expect(CONTENT.objectDisplays).toEqual({ chest: 259 });
    const a = loose();
    a.objectDisplays.chest = 0;
    expect(validateContent(a).join(' ')).toMatch(/objectDisplays: expected \{ chest \}/);
    const b = loose();
    delete b.objectDisplays;
    expect(validateContent(b).join(' ')).toMatch(/objectDisplays/);
  });

  it('gives the world Classic’s durability: the client’s tables, the items’ points and repair columns, and a procedural kind for every item base and quality, which the validation insists on', () => {
    const d = CONTENT.durability;
    // DurabilityCosts: an item level each (1 to 100), 21 weapon and 8 armor multipliers; DurabilityQuality: the client's floats.
    expect(Object.keys(d.costs)).toHaveLength(100);
    expect(Object.values(d.costs).every((row) => row.length === 29)).toBe(true);
    expect(d.quality).toEqual({ gray: 0.6000000238418579, white: 0.800000011920929, green: 1, blue: 1.25, purple: 2.5 });
    // Every item with points has a repair column and a costs row for its level; the base's item bases × qualities all resolve.
    for (const it of Object.values(CONTENT.items)) if (it.maxDur) expect(d.costs[it.level] && it.dcost !== undefined, it.name).toBeTruthy();
    for (const b of BASE.itemBases) for (const q of ['white', 'green', 'blue', 'purple'] as const) expect(d.proc[durabilityKey(q, b.slot, b.kind, b.typeLabel, b.hand)], `${q} ${b.name}`).toBeDefined();
    // The jewelry and the cloak have no points; a mail chest has Classic's.
    expect(d.proc[durabilityKey('blue', 'ring', 'ring', '')].maxDur).toBe(0);
    expect(d.proc[durabilityKey('blue', 'back', 'cloak', 'Tissu')].maxDur).toBe(0);
    expect(d.proc[durabilityKey('blue', 'chest', 'chest', 'Mailles')]).toMatchObject({ maxDur: 120, dcost: 24 });
    // makeItem gives them, and throws on a kind the world has no durability for.
    const rng = new Rng(3);
    const chests = Array.from({ length: 40 }, () => makeItem(rng, CONTENT, 'blue', { minLevel: 58, maxLevel: 60, itemSuffixes: ['de l’essai'] })).filter((i) => i.slot === 'chest');
    expect(chests.length).toBeGreaterThan(0);
    for (const c of chests) expect([c.maxDur, c.dcost]).toEqual([d.proc[durabilityKey('blue', 'chest', 'chest', c.type)].maxDur, d.proc[durabilityKey('blue', 'chest', 'chest', c.type)].dcost]);
    const broken = loose();
    broken.durability.proc = {};
    expect(() => makeItem(new Rng(3), broken as never, 'blue', { minLevel: 58, maxLevel: 60, itemSuffixes: ['de l’essai'] })).toThrow(/no durability for/);
    // The validation: an item with points needs a repair column and a costs row; a proc entry needs both numbers.
    const a = loose();
    const withDur = Object.values(a.items as Record<string, Loose>).find((i) => i.maxDur)!;
    withDur.dcost = 29;
    expect(validateContent(a).join(' ')).toMatch(/dcost: expected a repair column from 0 to 28/);
    const b = loose();
    const another = Object.values(b.items as Record<string, Loose>).find((i) => i.maxDur)!;
    delete b.durability.costs[another.level];
    expect(validateContent(b).join(' ')).toMatch(/durability.costs has no row for item level/);
    const c = loose();
    c.durability.proc['blue:chest:chest:Mailles:'] = { maxDur: 1.5, dcost: 24 };
    expect(validateContent(c).join(' ')).toMatch(/durability.proc.blue:chest:chest:Mailles:: expected/);
    const e = loose();
    delete e.durability;
    expect(validateContent(e).join(' ')).toMatch(/durability: expected \{ costs, quality, proc \}/);
  });
});
