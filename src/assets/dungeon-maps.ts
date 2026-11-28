/*
 * The dungeons' and raids' floor pictures (src/assets/dungeon-maps/<map>.webp, written by tools/dungeon-maps): the
 * client's own maps of each instance, 1002×668, named by retail's UiMap id (`LayoutFloor.map`). Drawn at their source
 * resolution, never pixelized. Loaded per run (`loadDungeonMaps`, at the run's start), not at boot; one still loading
 * is not an error (`dungeonMapImage` answers null and the map draws without it that frame), a missing file or a failed
 * load is, like the sheets.
 */

/** A floor picture's size, the frame every one of them shares (a layout's 300×200 is this scaled by 1002/300). */
export const FLOOR_W = 1002;
export const FLOOR_H = 668;

const URLS = import.meta.glob('./dungeon-maps/*.webp', { query: '?url', import: 'default', eager: true }) as Record<string, string>;

const byMap = new Map<number, string>();
for (const [path, url] of Object.entries(URLS)) {
  const m = /\/(\d+)\.webp$/.exec(path);
  if (m) byMap.set(Number(m[1]), url);
}

interface Entry {
  img: HTMLImageElement;
  state: 'loading' | 'ready' | 'failed';
  done: Promise<void>;
}

const cache = new Map<number, Entry>();

/** The URL of a floor picture. Throws on a map id the game has no picture for. */
export function dungeonMapUrl(map: number): string {
  const url = byMap.get(map);
  if (!url) throw new Error(`no dungeon map picture for the UiMap ${map} (src/assets/dungeon-maps/${map}.webp, npm run import:cmangos)`);
  return url;
}

/** The ids of the floor pictures the game has. */
export const dungeonMapIds = (): number[] => [...byMap.keys()].sort((a, b) => a - b);

function entry(map: number): Entry {
  let e = cache.get(map);
  if (e) return e;
  const url = dungeonMapUrl(map);
  const img = new Image();
  const made: Entry = { img, state: 'loading', done: Promise.resolve() };
  made.done = new Promise<void>((resolve) => {
    img.onload = () => {
      made.state = 'ready';
      resolve();
    };
    img.onerror = () => {
      made.state = 'failed';
      resolve();
    };
  });
  img.src = url;
  cache.set(map, made);
  e = made;
  return e;
}

/** Starts loading these floors' pictures and resolves when they are all in. Throws on an unknown id or a load that failed. */
export async function loadDungeonMaps(maps: Iterable<number>): Promise<void> {
  const es = [...maps].map((m) => [m, entry(m)] as const);
  await Promise.all(es.map(([, e]) => e.done));
  for (const [m, e] of es) if (e.state === 'failed') throw new Error(`the dungeon map picture ${m} failed to load (${dungeonMapUrl(m)})`);
}

/** A floor's picture, or null while it is still loading (the load starts on the first ask). Throws on an unknown id or a failed load. */
export function dungeonMapImage(map: number): HTMLImageElement | null {
  const e = entry(map);
  if (e.state === 'failed') throw new Error(`the dungeon map picture ${map} failed to load (${dungeonMapUrl(map)})`);
  return e.state === 'ready' ? e.img : null;
}
