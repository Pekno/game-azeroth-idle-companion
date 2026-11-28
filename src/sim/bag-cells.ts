import type { Item } from './types.ts';

/*
 * Where the bag's items sit, as in WoW: an item keeps the cell it was put in (`Item.cell`), and what leaves the bag leaves a
 * hole, which the next item picked up fills. `Player.bag` stays the flat list every rule reads (its order is the order the
 * items came in); the cells are a layer over it, pure and without a random draw. A cell is an index into the room for items
 * (road.ts bagRoom): 0 is the first cell after the stone's and the supplies', across the backpack then the bags worn.
 */

const valid = (cell: unknown, room: number): cell is number => typeof cell === 'number' && Number.isInteger(cell) && cell >= 0 && cell < room;

/**
 * The cells of the bag: for each one, the index into `bag` of the item in it, or null. An item sits in its own `cell` when it
 * has one that is in the room and free; any other (a save from before the cells, a cell lost to a smaller room, two items on
 * one cell) takes the first free cell, in the bag's order. A bag with more items than room (never, once the game stands)
 * gets the cells it takes past the room.
 */
export function bagLayout(bag: readonly Item[], room: number): (number | null)[] {
  const cells: (number | null)[] = Array.from({ length: Math.max(0, room) }, () => null);
  const loose: number[] = [];
  bag.forEach((it, i) => {
    if (valid(it.cell, room) && cells[it.cell] === null) cells[it.cell] = i;
    else loose.push(i);
  });
  let c = 0;
  for (const i of loose) {
    while (c < cells.length && cells[c] !== null) c++;
    cells[c++] = i;
  }
  return cells;
}

/** Writes every item's cell from the layout: after it, each item of the bag has its own cell and stays there. */
export function pinBag(bag: Item[], room: number): void {
  bagLayout(bag, room).forEach((i, cell) => {
    if (i !== null) bag[i].cell = cell;
  });
}

/** The cell a new item takes: `want` when it is in the room and free (the cell of the piece it replaces), else the first free one; -1 in a full bag. */
export function freeCell(bag: readonly Item[], room: number, want?: number): number {
  const cells = bagLayout(bag, room);
  if (valid(want, room) && cells[want] === null) return want;
  return cells.findIndex((i, c) => i === null && c < room);
}
