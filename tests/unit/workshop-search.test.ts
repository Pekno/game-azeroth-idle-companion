import { describe, expect, it } from 'vitest';
import { creatureDisplays, nodeDisplays } from '../../src/content/displays.ts';
import { playableClasses } from '../../src/sim/hero.ts';
import { CLASS_EN, RACE_EN } from '../../src/workshop/labels.ts';
import { buildIndex, countByKind, findEntry, norm, search } from '../../src/workshop/search.ts';
import { CONTENT } from './helpers/content.ts';

const monsters = creatureDisplays(CONTENT);
const nodes = nodeDisplays(CONTENT);
const index = buildIndex({
  content: CONTENT,
  monsters,
  nodes,
  flora: {
    sets: [{ name: 'elwynn', pieces: ['elwynn.tree01', 'elwynn.bush02'] }, { name: 'barrens', pieces: ['barrens.rock01'] }],
    zones: [['zone:12', 'elwynn']],
    instances: [],
  },
  icons: ['tank', 'coin'],
  frames: ['playerFrame', 'worldMap'],
});

const firstCreature = CONTENT.zones[0].mobs[0];
const names = (q: string, kind?: Parameters<typeof search>[2]) => search(index, q, kind).map((e) => e.name);

describe('workshop asset search', () => {
  it('indexes every baked creature display and node display once', () => {
    expect(index.byKind.creature.length).toBe(monsters.length);
    expect(index.byKind.node.length).toBe(nodes.length);
    expect(index.byKind.item.length).toBe(Object.keys(CONTENT.items).length);
    expect(index.byKind.spell.length).toBe(Object.keys(CONTENT.spells).length);
  });

  it('finds a creature by name', () => {
    const hits = search(index, 'murloc', 'creature');
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.every((e) => e.words.some((w) => norm(w).includes('murloc')))).toBe(true);
  });

  it('finds a creature by its display id, its npc id and its bare entry', () => {
    const e = findEntry(index, 'creature', String(firstCreature.display))!;
    expect(e).toBeTruthy();
    expect(search(index, String(firstCreature.display), 'creature')[0]).toBe(e);
    expect(search(index, firstCreature.id, 'creature')).toContain(e);
    expect(search(index, firstCreature.id.replace('npc:', ''), 'creature')).toContain(e);
  });

  it('finds a node by name, and by display id', () => {
    const n = CONTENT.zones.flatMap((z) => z.nodes)[0];
    const hits = search(index, n.name, 'node');
    expect(hits.map((e) => e.id)).toContain(String(n.display));
    expect(search(index, String(n.display), 'node')[0].id).toBe(String(n.display));
  });

  it('finds an item by item:<id> and by name', () => {
    const [key, item] = Object.entries(CONTENT.items)[0];
    expect(search(index, key, 'item')[0].id).toBe(key);
    expect(search(index, key.replace('item:', ''), 'item').map((e) => e.id)).toContain(key);
    expect(search(index, item.name, 'item').map((e) => e.id)).toContain(key);
  });

  it('finds a spell by name', () => {
    const s = Object.values(CONTENT.spells).find((x) => x.name === 'Frostbolt')!;
    expect(s).toBeTruthy();
    expect(search(index, 'frostbolt', 'spell').map((e) => e.id)).toContain(String(s.id));
    expect(search(index, String(s.id), 'spell')[0].id).toBe(String(s.id));
  });

  it('ranks an exact id before name matches', () => {
    // "12" is the display id of some creature and the zone:12 scene's number, but also part of many names.
    const d = firstCreature.display;
    const all = search(index, String(d));
    expect(all[0].nids).toContain(String(d));
    // An exact name beats a name that only contains the query.
    const hits = names('copper');
    const starts = hits.findIndex((n) => norm(n).startsWith('copper'));
    const contains = hits.findIndex((n) => !norm(n).startsWith('copper') && norm(n).includes('copper'));
    if (starts >= 0 && contains >= 0) expect(starts).toBeLessThan(contains);
  });

  it('puts a name that starts with the query before a name that merely contains it', () => {
    const e = index.byKind.item.find((x) => x.name.length > 6)!;
    const q = norm(e.name.slice(0, 5));
    const hits = search(index, q, 'item');
    const firstContain = hits.findIndex((h) => !h.nwords.some((w) => w.startsWith(q)) && !h.tokens.some((t) => t.startsWith(q)));
    const lastStart = hits.map((h, i) => (h.nwords.some((w) => w.startsWith(q)) ? i : -1)).reduce((a, b) => Math.max(a, b), -1);
    if (firstContain >= 0) expect(lastStart).toBeLessThan(firstContain);
  });

  it('filters by kind and counts per kind', () => {
    const all = search(index, 'murloc');
    const counts = countByKind(index, 'murloc');
    expect(counts.creature).toBe(search(index, 'murloc', 'creature').length);
    expect(Object.values(counts).reduce((a, b) => a + b, 0)).toBe(all.length);
    expect(search(index, 'murloc', 'creature').every((e) => e.kind === 'creature')).toBe(true);
    // An empty query lists the kind in index order.
    expect(search(index, '', 'node')).toEqual(index.byKind.node);
    expect(search(index, '').length).toBe(index.entries.length);
  });

  it('ignores case and accents', () => {
    const accented = Object.values(CONTENT.items).find((i) => /[éèêàâîôûç]/i.test(i.name));
    if (accented) {
      const plain = norm(accented.name);
      expect(search(index, plain, 'item').map((e) => e.name)).toContain(accented.name);
    }
    expect(search(index, 'MURLOC', 'creature').length).toBe(search(index, 'murloc', 'creature').length);
    expect(norm('Prêtre')).toBe('pretre');
  });

  it('finds flora by piece, by set and by the zone that wears the set', () => {
    expect(search(index, 'elwynn.tree01', 'flora')[0].id).toBe('elwynn.tree01');
    expect(search(index, 'elwynn', 'flora').map((e) => e.id)).toEqual(['elwynn.tree01', 'elwynn.bush02']);
    expect(search(index, 'zone:12', 'flora').map((e) => e.id)).toEqual(['elwynn.tree01', 'elwynn.bush02']);
    const z = CONTENT.zones.find((x) => x.id === 'zone:12');
    if (z) expect(search(index, z.name.slice(0, 5), 'flora').map((e) => e.id)).toContain('elwynn.bush02');
  });

  it('finds icons and frames by id', () => {
    expect(search(index, 'tank', 'icon')[0].id).toBe('tank');
    expect(search(index, 'playerframe', 'frame')[0].id).toBe('playerFrame');
  });
});

describe('workshop labels', () => {
  it('cover every playable class, every race and every NPC race', () => {
    for (const c of playableClasses(CONTENT)) expect(CLASS_EN[c], `class ${c}`).toBeTruthy();
    for (const r of CONTENT.races) expect(RACE_EN[r.id], `race ${r.id}`).toBeTruthy();
    for (const r of CONTENT.npcRaces) expect(RACE_EN[r.id], `npc race ${r.id}`).toBeTruthy();
  });
});

describe('workshop asset search, by look', () => {
  const d = CONTENT.zones[0].mobs[0].display;
  const looked = buildIndex({ content: CONTENT, monsters: [`${d}.123.0`, `${d}.123.456`, 999999] });

  it('indexes one creature entry per look key, labelled with it', () => {
    expect(looked.byKind.creature.map((e) => e.id)).toEqual([`${d}.123.0`, `${d}.123.456`, '999999']);
    expect(looked.byKind.creature[0].sub).toBe(`look ${d}.123.0`);
    expect(looked.byKind.creature[2].sub).toBe('display 999999');
  });

  it('finds a creature by any of its looks, by key or by display', () => {
    expect(search(looked, `${d}.123.456`, 'creature').map((e) => e.id)).toContain(`${d}.123.456`);
    expect(search(looked, String(d), 'creature').length).toBe(2);
  });

  it('opens a bare display link on its first look when only weapon looks exist', () => {
    expect(findEntry(looked, 'creature', String(d))?.id).toBe(`${d}.123.0`);
    expect(findEntry(looked, 'creature', '12345678')).toBeUndefined();
  });
});
