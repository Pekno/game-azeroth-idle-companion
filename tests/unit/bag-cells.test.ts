import { describe, expect, it } from 'vitest';
import { CONTENT, trainedSave } from './helpers/content.ts';
import { sanitizeV4, toSave } from '../../src/save/migrate.ts';
import { bagLayout, freeCell, pinBag } from '../../src/sim/bag-cells.ts';
import { Game } from '../../src/sim/game.ts';
import { fingerprint, replay } from '../../src/sim/headless.ts';
import { bagPut, countOf, defaultSave, equip, stackSize } from '../../src/sim/player.ts';
import { bagRoom } from '../../src/sim/road.ts';
import type { Item } from '../../src/sim/types.ts';

/*
 * The bag's cells (sim/bag-cells.ts) and the drag that moves an item between them (the `moveBagItem` command): an item keeps the
 * cell it was put in, what leaves the bag leaves a hole the next item fills, and a drop moves, tops up a stack or swaps.
 */

const item = (name: string, cell?: number): Item => ({ name, quality: 'gray', kind: 'ring', use: [], level: 1, price: 1, stats: [], ...(cell === undefined ? {} : { cell }) });

const heroGame = (seed = 3) => {
  const save = trainedSave(CONTENT, { name: 'Testeur', race: 'humain', cls: 'Guerrier' });
  const g = new Game({ content: CONTENT, seed, save: { ...save, bag: [] } });
  g.settings.invitePolicy = 'none';
  g.player.autoEquip = false;
  return g;
};

/** Gray trash of the world that stacks, and one that doesn't share its stack. */
const trash = (): [Item, Item] => {
  const all = Object.values(CONTENT.items).filter((t) => t.quality === 'gray' && (t.stack ?? 1) >= 5 && t.kind !== 'bag');
  return [structuredClone(all[0]), structuredClone(all[1])];
};

/** The names in the cells, '.' for an empty one, over the first `n` cells. */
const row = (g: Game, n: number): string[] => bagLayout(g.player.bag, bagRoom(g)).slice(0, n).map((i) => (i === null ? '.' : g.player.bag[i].name));

describe('the bag’s cells', () => {
  it('a bag from before the cells sits in its own order; an item with a cell sits there, the others around it', () => {
    expect(bagLayout([item('a'), item('b'), item('c')], 5)).toEqual([0, 1, 2, null, null]);
    expect(bagLayout([item('a'), item('b', 3), item('c')], 5)).toEqual([0, 2, null, 1, null]);
    expect(bagLayout([item('a', 1), item('b', 0)], 3)).toEqual([1, 0, null]);
  });

  it('a cell past the room, taken twice or not a whole number is no cell: the item takes the first free one', () => {
    expect(bagLayout([item('a', 9), item('b', 1)], 3)).toEqual([0, 1, null]);
    expect(bagLayout([item('a', 2), item('b', 2)], 3)).toEqual([1, null, 0]);
    expect(bagLayout([item('a', 1.5), item('b', -1)], 3)).toEqual([0, 1, null]);
    // More items than room (never, once the game stands): every item still has a cell.
    expect(bagLayout([item('a'), item('b'), item('c')], 2)).toEqual([0, 1, 2]);
  });

  it('pinBag writes the cells, after which an item leaving moves no other', () => {
    const bag = [item('a'), item('b'), item('c')];
    pinBag(bag, 5);
    expect(bag.map((x) => x.cell)).toEqual([0, 1, 2]);
    bag.splice(0, 1);
    expect(bagLayout(bag, 5)).toEqual([null, 0, 1, null, null]);
    expect(freeCell(bag, 5)).toBe(0);
    expect(freeCell(bag, 5, 3)).toBe(3);
    // A wanted cell that is taken: the first free one.
    expect(freeCell(bag, 5, 1)).toBe(0);
    expect(freeCell([item('a', 0), item('b', 1)], 2)).toBe(-1);
  });
});

describe('items in the bag keep their cell', () => {
  it('each new stack takes the first free cell; what is sold leaves a hole, which the next item fills', () => {
    const g = heroGame();
    for (const n of ['un', 'deux', 'trois']) bagPut(g, item(n));
    expect(row(g, 4)).toEqual(['un', 'deux', 'trois', '.']);
    expect(g.player.bag.map((x) => x.cell)).toEqual([0, 1, 2]);
    g.player.bag.splice(1, 1);
    expect(row(g, 4)).toEqual(['un', '.', 'trois', '.']);
    bagPut(g, item('quatre'));
    expect(row(g, 4)).toEqual(['un', 'quatre', 'trois', '.']);
    // The item handed in is not the bag's: it keeps no cell.
    const given = item('cinq');
    bagPut(g, given);
    expect(given.cell).toBeUndefined();
  });

  it('a piece equipped from the bag leaves its cell to the piece it replaces; a worn piece has no cell', () => {
    const g = heroGame();
    const worn = g.player.equipment.legs!;
    const better: Item = { ...structuredClone(worn), name: 'Plastron d’essai', level: worn.level + 20 };
    bagPut(g, item('un'));
    bagPut(g, item('deux'));
    bagPut(g, better);
    g.dispatch({ type: 'moveBagItem', from: 2, to: 7 });
    expect(row(g, 8)).toEqual(['un', 'deux', '.', '.', '.', '.', '.', 'Plastron d’essai']);
    expect(equip(g, g.player.bag[2], true)).toBe(true);
    expect(g.player.equipment.legs!.name).toBe('Plastron d’essai');
    expect(g.player.equipment.legs!.cell).toBeUndefined();
    expect(row(g, 8)).toEqual(['un', 'deux', '.', '.', '.', '.', '.', worn.name]);
  });
});

describe('the moveBagItem command', () => {
  it('onto an empty cell: the item moves there, the others stay', () => {
    const g = heroGame();
    for (const n of ['un', 'deux', 'trois']) bagPut(g, item(n));
    expect(g.dispatch({ type: 'moveBagItem', from: 0, to: 5 })).toBe(true);
    expect(row(g, 6)).toEqual(['.', 'deux', 'trois', '.', '.', 'un']);
    // The bag's own order, which the rules read, has not changed.
    expect(g.player.bag.map((x) => x.name)).toEqual(['un', 'deux', 'trois']);
    // The last cell of the room is a cell too.
    const last = bagRoom(g) - 1;
    expect(g.dispatch({ type: 'moveBagItem', from: 5, to: last })).toBe(true);
    expect(bagLayout(g.player.bag, bagRoom(g))[last]).toBe(0);
  });

  it('onto another item: the two swap cells', () => {
    const g = heroGame();
    for (const n of ['un', 'deux', 'trois']) bagPut(g, item(n));
    expect(g.dispatch({ type: 'moveBagItem', from: 0, to: 2 })).toBe(true);
    expect(row(g, 3)).toEqual(['trois', 'deux', 'un']);
  });

  it('onto a stack of the same item: it tops the stack up, and what doesn’t fit stays where it was', () => {
    const g = heroGame();
    const [a, b] = trash();
    const max = stackSize(g, a);
    bagPut(g, a, max - 2);
    bagPut(g, b, 1);
    // A second stack of the first item, in its own cell (bagPut would have topped the first one up).
    g.player.bag.push({ ...a, count: 5, cell: 4 });
    expect(g.dispatch({ type: 'moveBagItem', from: 4, to: 0 })).toBe(true);
    expect(g.player.bag.map((x) => [x.name, countOf(x), x.cell])).toEqual([[a.name, max, 0], [b.name, 1, 1], [a.name, 3, 4]]);
    // A full stack takes no more: the two swap.
    expect(g.dispatch({ type: 'moveBagItem', from: 4, to: 0 })).toBe(true);
    expect(g.player.bag.map((x) => [countOf(x), x.cell])).toEqual([[max, 4], [1, 1], [3, 0]]);
    // A stack that fits whole leaves the bag's list.
    g.player.bag[0].count = 2;
    expect(g.dispatch({ type: 'moveBagItem', from: 0, to: 4 })).toBe(true);
    expect(g.player.bag.map((x) => [x.name, countOf(x), x.cell])).toEqual([[a.name, 5, 4], [b.name, 1, 1]]);
  });

  it('nothing to move: an empty cell, the same cell, a cell outside the room, a number that is not a cell', () => {
    const g = heroGame();
    bagPut(g, item('un'));
    const room = bagRoom(g);
    for (const [from, to] of [[3, 0], [0, 0], [0, room], [-1, 0], [0, 1.5], [Number.NaN, 0]]) expect(g.dispatch({ type: 'moveBagItem', from, to }), `${from} → ${to}`).toBe(false);
    expect(row(g, 2)).toEqual(['un', '.']);
  });

  it('is journaled: a session with moves replays to the same game', () => {
    const save = { ...trainedSave(CONTENT, { name: 'Testeur', race: 'humain', cls: 'Guerrier' }), bag: [item('un'), item('deux'), item('trois')] };
    const g = new Game({ content: CONTENT, seed: 11, save: structuredClone(save) });
    g.advance(2000);
    g.dispatch({ type: 'moveBagItem', from: 0, to: 6 });
    g.advance(2000);
    g.dispatch({ type: 'moveBagItem', from: 6, to: 1 });
    g.advance(1000);
    const again = replay({ content: CONTENT, seed: 11, save: structuredClone(save) }, g.journal, g.tick);
    expect(fingerprint(again)).toBe(fingerprint(g));
    expect(again.player.bag.map((x) => [x.name, x.cell])).toEqual(g.player.bag.map((x) => [x.name, x.cell]));
    expect(g.player.bag.find((x) => x.name === 'un')!.cell).toBe(1);
    expect(g.player.bag.find((x) => x.name === 'deux')!.cell).toBe(6);
  });
});

describe('the cells in the save', () => {
  it('a bag item keeps its cell through the save; a bad one is dropped, and worn gear and worn bags keep none', () => {
    const g = heroGame();
    for (const n of ['un', 'deux']) bagPut(g, item(n));
    g.dispatch({ type: 'moveBagItem', from: 1, to: 9 });
    const s = sanitizeV4(JSON.parse(JSON.stringify(toSave(g.player))), defaultSave(CONTENT));
    expect(s.bag.map((x) => [x.name, x.cell])).toEqual([['un', 0], ['deux', 9]]);
    const raw = JSON.parse(JSON.stringify(toSave(g.player)));
    raw.bag[0].cell = -3;
    raw.bag[1].cell = 'neuf';
    raw.equipment.legs.cell = 4;
    const bad = sanitizeV4(raw, defaultSave(CONTENT));
    expect(bad.bag.map((x) => x.cell)).toEqual([undefined, undefined]);
    expect(bad.equipment.legs!.cell).toBeUndefined();
    // Loaded, every item has a cell again: in the bag's order.
    const again = new Game({ content: CONTENT, seed: 3, save: bad });
    expect(again.player.bag.map((x) => [x.name, x.cell])).toEqual([['un', 0], ['deux', 1]]);
    // And a saved cell is where the item stands after a load.
    const back = new Game({ content: CONTENT, seed: 3, save: s });
    expect(back.player.bag.map((x) => [x.name, x.cell])).toEqual([['un', 0], ['deux', 9]]);
  });
});
