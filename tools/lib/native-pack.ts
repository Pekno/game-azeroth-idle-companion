import type { ClientAtlas } from '../../src/assets/client.ts';

/*
 * Packs the native twins (tools/lib/pixelize.ts nativeTwin) into atlas pages: shelves, tallest first, no padding (the game
 * cuts each rect out with drawImage, so a neighbour never bleeds in). Pure.
 */

export interface PackItem {
  key: string;
  width: number;
  height: number;
}

/** The pages' sizes and each item's rect (page, x, y, width, height). A page is at most `max` wide and tall, and as tall as its shelves need. */
export function packShelves(items: readonly PackItem[], max = 4096): { pages: Array<{ width: number; height: number }>; rects: Record<string, readonly [page: number, x: number, y: number, width: number, height: number]> } {
  const big = items.find((i) => i.width > max || i.height > max);
  if (big) throw new Error(`${big.key} is ${big.width}×${big.height}: more than a ${max}-px page`);
  const sorted = [...items].sort((a, b) => b.height - a.height || b.width - a.width || (a.key < b.key ? -1 : 1));
  const pages: Array<{ width: number; height: number }> = [];
  const rects: Record<string, [number, number, number, number, number]> = {};
  // The open page's shelves: [y, height, next x].
  let shelves: Array<[number, number, number]> = [];
  let page = -1;
  const open = () => {
    pages.push({ width: max, height: 0 });
    shelves = [];
    page++;
  };
  for (const it of sorted) {
    if (page < 0) open();
    let shelf = shelves.find((s) => it.height <= s[1] && s[2] + it.width <= max);
    if (!shelf) {
      const y = shelves.length ? shelves[shelves.length - 1][0] + shelves[shelves.length - 1][1] : 0;
      if (y + it.height > max) {
        open();
        shelf = [0, it.height, 0];
      } else shelf = [y, it.height, 0];
      shelves.push(shelf);
    }
    rects[it.key] = [page, shelf[2], shelf[0], it.width, it.height];
    shelf[2] += it.width;
    pages[page].height = Math.max(pages[page].height, shelf[0] + it.height);
  }
  // A page needs no more width than its widest shelf.
  pages.forEach((p, i) => {
    p.width = Math.max(1, ...Object.values(rects).filter((r) => r[0] === i).map((r) => r[1] + r[3]));
  });
  return { pages, rects };
}

/** The one atlas page client.json describes (`client.atlas`): every item in a page of at most 4096, or an error when it takes more than one. */
export function atlasOf(items: readonly PackItem[]): ClientAtlas {
  const { pages, rects } = packShelves(items, 4096);
  if (pages.length > 1) throw new Error(`The UI's pictures take ${pages.length} pages of 4096 px: the atlas is one page (src/assets/ui-atlas.png)`);
  const out: ClientAtlas['rects'] = {};
  for (const [key, [, x, y, w, h]] of Object.entries(rects)) out[key] = [x, y, w, h];
  return { width: pages[0]?.width ?? 1, height: pages[0]?.height ?? 1, rects: out };
}
