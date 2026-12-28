import { describe, expect, it } from 'vitest';
import { CONTENT, trainedSave } from './helpers/content.ts';
import { sanitizeV4, toSave } from '../../src/save/migrate.ts';
import { bagLayout } from '../../src/sim/bag-cells.ts';
import { Game } from '../../src/sim/game.ts';
import { fingerprint, replay } from '../../src/sim/headless.ts';
import { bagPut, defaultSave } from '../../src/sim/player.ts';
import { bagRoom } from '../../src/sim/road.ts';
import type { Item } from '../../src/sim/types.ts';

/*
 * Gear dragged between the bag and the character window (the `equip` command with a slot, `unequip`, `moveWorn`: sim/player.ts):
 * a piece is put on in the slot it is dropped on, taken off into a cell, swapped with a bag item that goes in its slot, moved
 * to the other finger; and a hero who took their weapon off is not a fresh character.
 */

const save = () => ({ ...trainedSave(CONTENT, { name: 'Testeur', race: 'humain', cls: 'Guerrier' }), level: 60 });

const heroGame = (seed = 5) => {
  const g = new Game({ content: CONTENT, seed, save: { ...save(), bag: [] } });
  g.settings.invitePolicy = 'none';
  g.player.autoEquip = false;
  return g;
};

/** A ring of the world any class wears, its template under the test's own name (a loaded bag reads its items' names from the world). */
const RINGS = Object.values(CONTENT.items).filter((t) => t.slot === 'ring' && !t.only && (t.req ?? 0) <= 60 && !t.set);
['Anneau un', 'Anneau deux', 'Anneau trois'].forEach((name, i) => (RINGS[i].name = name));
const ring = (name: string): Item => structuredClone(RINGS.find((t) => t.name === name)!);
const trash = (name: string): Item => ({ name, quality: 'gray', kind: 'ring', use: [], level: 1, price: 1, stats: [] });

/** The names in the cells, '.' for an empty one, over the first `n` cells. */
const row = (g: Game, n: number): string[] => bagLayout(g.player.bag, bagRoom(g)).slice(0, n).map((i) => (i === null ? '.' : g.player.bag[i].name));
const chat = (g: Game): string[] => g.takeEvents().flatMap((e) => (e.type === 'chat' ? [e.segs.map((s) => (typeof s === 'string' ? s : s.item.name)).join('')] : []));

describe('a bag item dropped on a slot of the doll', () => {
  it('a ring goes on the finger it is dropped on, and the ring it pushes out takes its cell', () => {
    const g = heroGame();
    bagPut(g, ring('Anneau un'));
    bagPut(g, ring('Anneau deux'));
    bagPut(g, ring('Anneau trois'));
    // The second finger first, though the first is free too.
    expect(g.dispatch({ type: 'equip', bagIndex: 0, slot: 'ring2' })).toBeUndefined();
    expect(g.player.equipment.ring2?.name).toBe('Anneau un');
    expect(g.player.equipment.ring).toBeUndefined();
    expect(row(g, 3)).toEqual(['.', 'Anneau deux', 'Anneau trois']);
    // Onto the same finger: the worn ring comes back into the cell the new one left.
    g.dispatch({ type: 'equip', bagIndex: g.player.bag.findIndex((x) => x.name === 'Anneau trois'), slot: 'ring2' });
    expect(g.player.equipment.ring2?.name).toBe('Anneau trois');
    expect(row(g, 3)).toEqual(['.', 'Anneau deux', 'Anneau un']);
  });

  it('a slot the item doesn’t go in refuses it, and says so', () => {
    const g = heroGame();
    bagPut(g, ring('Anneau un'));
    chat(g);
    g.dispatch({ type: 'equip', bagIndex: 0, slot: 'head' });
    expect(g.player.equipment.head?.name).not.toBe('Anneau un');
    expect(row(g, 1)).toEqual(['Anneau un']);
    expect(chat(g)).toContain('Cet objet ne va pas dans cet emplacement.');
    // A slot the game doesn't know is no slot: the item goes where it suits best.
    g.dispatch({ type: 'equip', bagIndex: 0, slot: 'nowhere' as never });
    expect(g.player.equipment.ring?.name).toBe('Anneau un');
  });
});

describe('the unequip command', () => {
  it('takes a worn piece off into the cell it is dropped on, or the first free one', () => {
    const g = heroGame();
    const weapon = g.player.equipment.weapon!;
    const chest = g.player.equipment.feet!;
    bagPut(g, trash('un'));
    chat(g);
    expect(g.dispatch({ type: 'unequip', slot: 'weapon', cell: 6 })).toBe(true);
    expect(g.player.equipment.weapon).toBeUndefined();
    expect(row(g, 7)).toEqual(['un', '.', '.', '.', '.', '.', weapon.name]);
    expect(chat(g).some((l) => l.startsWith(`Tu retires ${weapon.name}.`))).toBe(true);
    expect(g.dispatch({ type: 'unequip', slot: 'feet' })).toBe(true);
    expect(row(g, 2)).toEqual(['un', chest.name]);
    // Nothing worn there any more, or a cell outside the room: nothing happens.
    expect(g.dispatch({ type: 'unequip', slot: 'feet' })).toBe(false);
    expect(g.dispatch({ type: 'unequip', slot: 'legs', cell: bagRoom(g) })).toBe(false);
    expect(g.dispatch({ type: 'unequip', slot: 'nowhere' as never })).toBe(false);
  });

  it('dropped on a bag item that goes in its slot, the two swap; on one that doesn’t, nothing moves', () => {
    const g = heroGame();
    bagPut(g, ring('Anneau un'));
    g.dispatch({ type: 'equip', bagIndex: 0, slot: 'ring' });
    bagPut(g, trash('un'));
    bagPut(g, ring('Anneau deux'));
    g.dispatch({ type: 'moveBagItem', from: 1, to: 4 });
    expect(row(g, 5)).toEqual(['un', '.', '.', '.', 'Anneau deux']);
    g.dispatch({ type: 'unequip', slot: 'ring', cell: 4 });
    expect(g.player.equipment.ring?.name).toBe('Anneau deux');
    expect(row(g, 5)).toEqual(['un', '.', '.', '.', 'Anneau un']);
    chat(g);
    g.dispatch({ type: 'unequip', slot: 'ring', cell: 0 });
    expect(g.player.equipment.ring?.name).toBe('Anneau deux');
    expect(row(g, 5)).toEqual(['un', '.', '.', '.', 'Anneau un']);
    expect(chat(g).length).toBeGreaterThan(0);
  });

  it('a full bag keeps the piece on, and throws nothing away for it', () => {
    const g = heroGame();
    const room = bagRoom(g);
    for (let i = 0; i < room; i++) bagPut(g, trash(`rebut ${i}`));
    expect(g.player.bag.length).toBe(room);
    chat(g);
    expect(g.dispatch({ type: 'unequip', slot: 'weapon' })).toBe(false);
    expect(g.player.equipment.weapon).toBeDefined();
    expect(g.player.bag.length).toBe(room);
    expect(chat(g)).toContain('Ton sac est plein.');
  });
});

describe('the moveWorn command', () => {
  it('moves a ring to the other finger, swaps two rings, and refuses a slot the piece doesn’t go in', () => {
    const g = heroGame();
    bagPut(g, ring('Anneau un'));
    g.dispatch({ type: 'equip', bagIndex: 0, slot: 'ring' });
    expect(g.dispatch({ type: 'moveWorn', from: 'ring', to: 'ring2' })).toBe(true);
    expect([g.player.equipment.ring?.name, g.player.equipment.ring2?.name]).toEqual([undefined, 'Anneau un']);
    bagPut(g, ring('Anneau deux'));
    g.dispatch({ type: 'equip', bagIndex: 0, slot: 'ring' });
    expect(g.dispatch({ type: 'moveWorn', from: 'ring', to: 'ring2' })).toBe(true);
    expect([g.player.equipment.ring?.name, g.player.equipment.ring2?.name]).toEqual(['Anneau un', 'Anneau deux']);
    expect(g.dispatch({ type: 'moveWorn', from: 'ring', to: 'head' })).toBe(false);
    expect(g.dispatch({ type: 'moveWorn', from: 'ring', to: 'ring' })).toBe(false);
    expect(g.dispatch({ type: 'moveWorn', from: 'trinket', to: 'trinket2' })).toBe(false);
    expect([g.player.equipment.ring?.name, g.player.equipment.ring2?.name]).toEqual(['Anneau un', 'Anneau deux']);
  });
});

describe('gear taken off, across a save and a replay', () => {
  it('a hero who took their weapon off is not a fresh character: the load gives no starting outfit back', () => {
    const g = heroGame();
    const weapon = g.player.equipment.weapon!;
    g.dispatch({ type: 'unequip', slot: 'weapon', cell: 3 });
    const s = sanitizeV4(JSON.parse(JSON.stringify(toSave(g.player))), defaultSave(CONTENT));
    const again = new Game({ content: CONTENT, seed: 5, save: s });
    expect(again.player.equipment.weapon).toBeUndefined();
    expect(again.player.bag.map((x) => [x.name, x.cell])).toEqual([[weapon.name, 3]]);
    // Naked with an empty bag is the fresh character the outfit is for.
    const bare = new Game({ content: CONTENT, seed: 5, save: { ...save(), equipment: {}, bag: [] } });
    expect(bare.player.equipment.weapon).toBeDefined();
  });

  it('the three commands are journaled: the session replays to the same game', () => {
    const start = { ...save(), bag: [ring('Anneau un'), ring('Anneau deux')] };
    const g = new Game({ content: CONTENT, seed: 12, save: structuredClone(start) });
    g.player.autoEquip = false;
    g.advance(1000);
    g.dispatch({ type: 'equip', bagIndex: 0, slot: 'ring2' });
    g.advance(1000);
    g.dispatch({ type: 'moveWorn', from: 'ring2', to: 'ring' });
    g.dispatch({ type: 'unequip', slot: 'feet', cell: 9 });
    g.advance(1000);
    const again = replay({ content: CONTENT, seed: 12, save: structuredClone(start) }, g.journal, g.tick);
    expect(fingerprint(again)).toBe(fingerprint(g));
    expect(again.player.equipment.ring?.name).toBe('Anneau un');
    expect(again.player.equipment.feet).toBeUndefined();
  });
});
