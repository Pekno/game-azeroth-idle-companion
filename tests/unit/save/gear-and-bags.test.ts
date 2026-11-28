import { describe, expect, it } from 'vitest';
import { CONTENT, bagNamed } from '../helpers/content.ts';
import { migrateV3, sanitizeV4, toSave } from '../../../src/save/migrate.ts';
import { CONFIG } from '../../../src/sim/config.ts';
import { instantiate } from '../../../src/sim/loot-table.ts';
import { Game } from '../../../src/sim/game.ts';
import { createPlayer } from '../../../src/sim/player.ts';
import { type Item } from '../../../src/sim/types.ts';
import { DEFAULTS } from './shared.ts';

describe('paper doll in the save', () => {
  const ring = { name: 'Anneau test', quality: 'green', kind: 'ring', slot: 'ring', use: ['Voleur'], level: 20, price: 10, stats: [] };
  const blade = { name: 'Lame test', quality: 'green', kind: 'sword', slot: 'weapon', hand: 'one', type: 'Épée', use: ['Voleur'], level: 20, req: 18, price: 10, stats: [], id: 'item:42' };

  it('keeps the second ring, the off-hand blade and the new item fields', () => {
    const s = sanitizeV4({ ...DEFAULTS, cls: 'Voleur', equipment: { ring, ring2: { ...ring, name: 'Autre' }, offhand: blade } }, DEFAULTS);
    expect(s.equipment.ring2?.name).toBe('Autre');
    expect(s.equipment.offhand).toEqual(blade);
  });

  it('drops items from slots they can never fit', () => {
    const s = sanitizeV4({ ...DEFAULTS, equipment: { feet: ring, offhand: { ...blade, hand: 'two' } } }, DEFAULTS);
    expect(s.equipment).toEqual({});
  });

  it('a class without dual wield gets its off-hand blade back in the bag', () => {
    const p = createPlayer(CONTENT, sanitizeV4({ ...DEFAULTS, cls: 'Mage', equipment: { offhand: blade } }, DEFAULTS));
    expect(p.equipment.offhand).toBeUndefined();
    expect(p.bag.map((i) => i.name)).toContain('Lame test');
  });
});

describe('durability and the Forge in the save', () => {
  const chest = { name: 'Plastron test', quality: 'green', kind: 'chest', slot: 'chest', use: ['Druide'], level: 20, price: 900, stats: [] };

  it('keeps each item’s durability in points (maxDur, dcost, dur: whole numbers, whole drops it) and the night’s repair; an older v4 save repairs', () => {
    const dur = { ...chest, maxDur: 100, dcost: 23 };
    const s = sanitizeV4({
      ...DEFAULTS,
      autoRepair: false,
      equipment: { chest: { ...dur, dur: 42 } },
      // Past the maximum, below 0, a fraction, a string, the maximum itself: whole, but a broken one stays broken.
      bag: [{ ...dur, dur: 700 }, { ...dur, dur: -3 }, { ...dur, dur: 'x' }, { ...dur, dur: 0.4217 }, { ...dur, dur: 100 }, { ...dur, dur: 0 }],
    }, DEFAULTS);
    expect(s.autoRepair).toBe(false);
    expect(s.equipment.chest).toMatchObject({ maxDur: 100, dcost: 23, dur: 42 });
    expect(s.bag.map((it) => it.dur)).toEqual([undefined, undefined, undefined, undefined, undefined, 0]);
    // The maximum a positive whole number, the repair column 0..28, the points only with a maximum.
    const bad = sanitizeV4({ ...DEFAULTS, bag: [{ ...chest, maxDur: 0, dcost: 29, dur: 3 }, { ...chest, maxDur: 12.5, dcost: -1, dur: 3 }, { ...chest, maxDur: 40, dcost: 28, dur: 3 }, { ...chest, dur: 5 }] }, DEFAULTS);
    expect(bad.bag.map((it) => [it.maxDur, it.dcost, it.dur])).toEqual([[undefined, undefined, undefined], [undefined, undefined, undefined], [40, 28, 3], [undefined, undefined, undefined]]);
    const old: Record<string, unknown> = { ...DEFAULTS };
    delete old.autoRepair;
    expect(sanitizeV4(old, DEFAULTS).autoRepair).toBe(true);
    expect(DEFAULTS.autoRepair).toBe(true);
    // Through the player and back.
    const p = createPlayer(CONTENT, s);
    expect(p.autoRepair).toBe(false);
    expect(toSave(p)).toMatchObject({ autoRepair: false, equipment: { chest: { maxDur: 100, dcost: 23, dur: 42 } } });
    const g = new Game({ content: CONTENT, seed: 3, save: s });
    g.dispatch({ type: 'setAutoRepair', on: true });
    expect(toSave(g.player).autoRepair).toBe(true);
  });

  it('a world item takes its points from its template when the save is read: the world is the truth, the points left kept within its maximum', () => {
    // Dreamwalker Armor: 120 points, column 24, a piece the warrior wears (a class that can't wear it puts it in the bag). A save from another world's numbers.
    const tpl = CONTENT.items['item:13123'];
    const save = (over: Record<string, unknown>) => createPlayer(CONTENT, sanitizeV4({ ...DEFAULTS, cls: 'Guerrier', race: 'humain', level: 60, equipment: { chest: { ...tpl, ...over } } }, DEFAULTS)).equipment.chest!;
    expect(save({ maxDur: 50, dcost: 3, dur: 40 })).toMatchObject({ maxDur: 120, dcost: 24, dur: 40 });
    // More points left than the new maximum: whole.
    expect(save({ maxDur: 200, dur: 150 }).dur).toBeUndefined();
    // An item saved with none gets the template's, whole.
    const bare = save({ maxDur: undefined, dcost: undefined });
    expect([bare.maxDur, bare.dcost, bare.dur]).toEqual([120, 24, undefined]);
  });
});

describe('the bags worn in the save', () => {
  const bag = (name: string): Item => bagNamed(name);
  const ring = { name: 'Anneau', quality: 'green', kind: 'ring', slot: 'ring', use: [], level: 1, price: 1, stats: [] };

  it('round-trip: the bags worn are written as a copy and read back, a new hero wears none', () => {
    const worn = [bag('Small Red Pouch'), null, bag('Large Red Sack'), null];
    const g = new Game({ content: CONTENT, seed: 1, save: { ...DEFAULTS, bags: worn } });
    const saved = toSave(g.player);
    expect(saved.bags).toEqual(worn);
    expect(saved.bags![0]).not.toBe(g.player.bags[0]);
    const json = JSON.parse(JSON.stringify(saved));
    const back = sanitizeV4(json, DEFAULTS, CONTENT);
    expect(back.bags).toEqual(worn);
    expect(new Game({ content: CONTENT, seed: 2, save: back }).player.bags.map((b) => b?.name ?? null)).toEqual(['Small Red Pouch', null, 'Large Red Sack', null]);
    expect(DEFAULTS.bags).toEqual(Array(CONFIG.bags.slots).fill(null));
  });

  it('drops what is no bag, a bag with no cells, and keeps exactly CONFIG.bags.slots places', () => {
    const noCells = { ...bag('Small Red Pouch'), slots: undefined };
    const s = sanitizeV4({ bags: [ring, noCells, { ...bag('Small Red Pouch'), slots: 2.5 }, 'x', bag('Red Leather Bag'), bag('Large Red Sack')] }, DEFAULTS);
    expect(s.bags).toHaveLength(CONFIG.bags.slots);
    // Four places: the ring, the cell-less bag, the fractional one and a string are nulls; the later bags don't fit in.
    expect(s.bags).toEqual(Array(CONFIG.bags.slots).fill(null));
    expect(sanitizeV4({ bags: [null, bag('Red Leather Bag'), { ...bag('Large Red Sack'), slots: 400 }] }, DEFAULTS).bags!.map((b) => b?.name ?? null)).toEqual([null, 'Red Leather Bag', null, null]);
    for (const junk of [undefined, null, 'no', 7, {}]) expect(sanitizeV4({ bags: junk }, DEFAULTS).bags, String(junk)).toEqual(Array(CONFIG.bags.slots).fill(null));
  });

  it('an older v4 save has none: no bag worn, the backpack alone', () => {
    const { bags: _, ...old } = DEFAULTS;
    expect(sanitizeV4(old, DEFAULTS).bags).toEqual(Array(CONFIG.bags.slots).fill(null));
    expect(createPlayer(CONTENT, old as typeof DEFAULTS).bags).toEqual(Array(CONFIG.bags.slots).fill(null));
    expect(migrateV3(old as never, DEFAULTS).bags).toEqual(Array(CONFIG.bags.slots).fill(null));
  });

  it('the bag is capped at the backpack’s cells and the worn bags’', () => {
    const it = { name: 'X', quality: 'green', kind: 'ring', slot: 'ring', use: [], level: 1, price: 1, stats: [] };
    const room = (bags: unknown[]) => sanitizeV4({ bag: Array(100).fill(it), bags }, DEFAULTS).bag.length;
    expect(room([])).toBe(CONFIG.player.bagSize);
    expect(room([bag('Small Red Pouch'), null, bag('Large Red Sack')])).toBe(CONFIG.player.bagSize + 6 + 10);
    expect(room(Array(4).fill(bag('Onyxia Hide Backpack')))).toBe(CONFIG.player.bagSize + 4 * 18);
  });

  it('createPlayer takes a bag’s kind and cells from the world: a bag saved as junk (before the bags) heals, a worn one with other cells follows the template', () => {
    const pouch = bag('Small Red Pouch');
    const old = { ...pouch, kind: 'junk' as const };
    delete old.slots;
    const p = createPlayer(CONTENT, { ...DEFAULTS, bag: [old], bags: [{ ...pouch, slots: 20 }, null, null, null] });
    expect(p.bag[0]).toMatchObject({ id: 'item:805', kind: 'bag', slots: 6 });
    expect(p.bags[0]).toMatchObject({ id: 'item:805', kind: 'bag', slots: 6 });
    // A bag of an older world (an id the world lacks) is still a bag, without the id.
    const gone = createPlayer(CONTENT, { ...DEFAULTS, bags: [{ ...pouch, id: 'item:99999999' }, null, null, null] });
    expect(gone.bags[0]).toMatchObject({ name: 'Small Red Pouch', slots: 6 });
    expect(gone.bags[0]!.id).toBeUndefined();
  });
});

describe('what an item’s template owns survives a reload', () => {
  const roundTrip = (ids: string[]) => {
    const g = new Game({ seed: 1, content: CONTENT });
    const items = ids.map((id) => instantiate(CONTENT, id)!);
    const raw = { ...toSave(g.player), bag: JSON.parse(JSON.stringify(items)) as Item[] };
    const s = sanitizeV4(JSON.parse(JSON.stringify(raw)), DEFAULTS, CONTENT);
    return { before: items, after: createPlayer(CONTENT, s).bag };
  };

  it('keeps the resistances and other equip numbers (`combat`), a shield’s block and a shirt’s slot', () => {
    const ids = Object.keys(CONTENT.items).filter((id) => CONTENT.items[id].combat?.resist).slice(0, 3);
    ids.push(...Object.keys(CONTENT.items).filter((id) => CONTENT.items[id].block).slice(0, 2));
    ids.push(...Object.keys(CONTENT.items).filter((id) => CONTENT.items[id].slot === 'shirt').slice(0, 1));
    expect(ids.length).toBe(6);
    const { before, after } = roundTrip(ids);
    for (let i = 0; i < ids.length; i++) {
      expect(after[i].combat, ids[i]).toEqual(before[i].combat);
      expect(after[i].block, ids[i]).toEqual(before[i].block);
      expect(after[i].slot, ids[i]).toEqual(before[i].slot);
    }
  });

  it('takes them from the template, so a save that lost them (or a re-import) gets the world’s numbers', () => {
    const id = Object.keys(CONTENT.items).find((k) => CONTENT.items[k].combat?.resist)!;
    const g = new Game({ seed: 1, content: CONTENT });
    const bare = { ...instantiate(CONTENT, id)! };
    delete bare.combat;
    const s = sanitizeV4(JSON.parse(JSON.stringify({ ...toSave(g.player), bag: [bare] })), DEFAULTS, CONTENT);
    expect(createPlayer(CONTENT, s).bag[0].combat).toEqual(CONTENT.items[id].combat);
  });

  it('an item the world lacks keeps a sanitized `combat` and `block`', () => {
    const g = new Game({ seed: 1, content: CONTENT });
    const raw = { name: 'Bouclier perdu', quality: 'blue', kind: 'shield', slot: 'offhand', use: [], level: 40, price: 1, stats: [], block: 33, combat: { resist: { fire: 12, bogus: 5 }, ap: 'x', dodge: 2 } };
    const s = sanitizeV4(JSON.parse(JSON.stringify({ ...toSave(g.player), bag: [raw] })), DEFAULTS, CONTENT);
    const it = createPlayer(CONTENT, s).bag[0];
    expect(it.block).toBe(33);
    expect(it.combat).toEqual({ resist: { fire: 12 }, dodge: 2 });
  });
});

describe('the shirt and tabard slots in the save (#72)', () => {
  const shirt = Object.values(CONTENT.items).find((i) => i.slot === 'shirt')!;

  it('round-trips a shirt in its own slot, the doll’s two cosmetic slots kept', () => {
    const g = new Game({ seed: 1, content: CONTENT });
    g.player.equipment.shirt = { ...shirt };
    const s = sanitizeV4(JSON.parse(JSON.stringify(toSave(g.player))), DEFAULTS, CONTENT);
    expect(s.equipment.shirt?.id).toBe(shirt.id);
    expect(s.equipment.shirt?.slot).toBe('shirt');
    expect(createPlayer(CONTENT, s).equipment.shirt?.id).toBe(shirt.id);
    // A shirt can't go in another slot, nor a chest piece in the shirt's.
    const chest = Object.values(CONTENT.items).find((i) => i.slot === 'chest')!;
    expect(sanitizeV4({ ...DEFAULTS, equipment: { chest: { ...shirt } } }, DEFAULTS).equipment).toEqual({ shirt: expect.objectContaining({ slot: 'shirt' }) });
    expect(sanitizeV4({ ...DEFAULTS, equipment: { shirt: { ...chest } } }, DEFAULTS).equipment.shirt).toBeUndefined();
  });

  it('an older save’s starting shirt, worn in the chest with a `shirt` flag, moves to the shirt slot; a bag one takes the slot too', () => {
    const old = { name: 'Chemise de recrue', quality: 'white', kind: 'chest', slot: 'chest', use: ['Guerrier'], level: 1, price: 1, stats: [], shirt: true };
    const s = sanitizeV4({ ...DEFAULTS, cls: 'Guerrier', equipment: { chest: old }, bag: [old] }, DEFAULTS);
    expect(s.equipment.chest).toBeUndefined();
    expect(s.equipment.shirt?.name).toBe('Chemise de recrue');
    expect(s.equipment.shirt?.slot).toBe('shirt');
    expect(s.equipment.shirt).not.toHaveProperty('shirt');
    expect(s.bag[0].slot).toBe('shirt');
    expect(s.bag[0]).not.toHaveProperty('shirt');
    // A real chest piece worn beside it stays where it is.
    const both = sanitizeV4({ ...DEFAULTS, cls: 'Guerrier', equipment: { chest: old, shirt: { ...old, name: 'Autre', shirt: undefined, slot: 'shirt' } } }, DEFAULTS);
    expect(both.equipment.shirt?.name).toBe('Autre');
  });

  it('an old item of the world takes its kind, slot and `use` from the template (a thrown weapon, a shirt, a shaman’s two-hander)', () => {
    const thrown = Object.values(CONTENT.items).find((i) => i.kind === 'thrown')!;
    const axe = Object.values(CONTENT.items).find((i) => i.slot === 'weapon' && i.hand === 'two' && i.kind === 'axe')!;
    const stale = [
      { ...thrown, kind: 'dagger' },
      { ...shirt, slot: 'chest', shirt: true },
      { ...axe, use: [...axe.use, 'Chaman'] },
    ];
    const bag = createPlayer(CONTENT, sanitizeV4({ ...DEFAULTS, bag: stale }, DEFAULTS)).bag;
    expect(bag[0].kind).toBe('thrown');
    expect(bag[1].slot).toBe('shirt');
    expect(bag[1]).not.toHaveProperty('shirt');
    expect(bag[2].use).not.toContain('Chaman');
  });

  it('a conjured stone keeps its use and held proc through a save, and the percent its maker\'s talent gave it', () => {
    const hs = CONTENT.items['item:5509'];
    const fire = CONTENT.items['item:1254'];
    const bag = [{ ...hs, cast: { ...hs.cast!, pct: 20 } }, { ...fire }];
    const p = createPlayer(CONTENT, sanitizeV4(JSON.parse(JSON.stringify({ ...DEFAULTS, cls: 'Démoniste', bag })), DEFAULTS, CONTENT));
    expect(p.bag[0].cast).toEqual({ ...hs.cast, pct: 20 });
    expect(p.bag[1].heldProc).toEqual(fire.heldProc);
    // A forged percent is dropped; the use itself is the template's.
    const forged = sanitizeV4({ ...DEFAULTS, bag: [{ ...hs, cast: { spell: hs.cast!.spell, pct: 900 } }] }, DEFAULTS);
    expect(forged.bag[0].cast).toEqual({ spell: hs.cast!.spell });
  });

  it('a worn two-hander the hero can no longer wield goes to the bag when the save is read', () => {
    const axe = Object.values(CONTENT.items).find((i) => i.slot === 'weapon' && i.hand === 'two' && i.kind === 'axe' && !i.only)!;
    const p = createPlayer(CONTENT, sanitizeV4({ ...DEFAULTS, cls: 'Chaman', race: 'orc', level: 60, equipment: { weapon: { ...axe } } }, DEFAULTS, CONTENT));
    expect(p.equipment.weapon).toBeUndefined();
    expect(p.bag.some((i) => i.id === axe.id)).toBe(true);
  });
});
