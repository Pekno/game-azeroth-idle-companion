import { readFileSync } from 'node:fs';
import { PNG } from 'pngjs';
import { assertContent, BASE, buildContent, dungeonById, type Content, type DungeonDef } from '../../../src/content/index.ts';
import type { SaveV4 } from '../../../src/save/schema.ts';
import { CONFIG } from '../../../src/sim/config.ts';
import { Game } from '../../../src/sim/game.ts';
import { defaultSave, newSave } from '../../../src/sim/player.ts';
import type { Item } from '../../../src/sim/types.ts';
import { loadClient, loadWalkGrids, loadWorld } from '../../../tools/lib/content.ts';

/*
 * The unit tests play the game's own content: the base (src/content/base.json) and the world (src/content/world.json,
 * the CMaNGOS import), read from disk and validated once per test file (≈ 0.1 s), like the tools do.
 */

export { BASE };

/** src/content/world.json, unchecked. */
export const WORLD: unknown = loadWorld();

/** src/assets/client.json (the client's pictures), unchecked. */
export const CLIENT: unknown = loadClient();

/** src/assets/walk-grids.bin.gz (the zones' walkable grids, issue #286), parsed. */
export const GRIDS = loadWalkGrids();

/** The base, the world and its walk grids, validated: what the game plays. Shared by the whole file: never mutate it (cloneContent). */
export const CONTENT: Content = assertContent(buildContent(BASE, WORLD, GRIDS));

/** The default save, with `over` laid on it. */
/** The default settings of a test's hero: he stays where the test put him (automatic travel is on for a real new hero, #339; a test of it turns it on). */
const staying = (save: SaveV4): SaveV4 => ({ ...save, settings: { ...save.settings, autoTravel: false } });

/** The default save, with `over` laid on it; its hero stays in his zone (`staying`) unless `over.settings` says otherwise. */
export const saveWith = (over: Partial<SaveV4> = {}): SaveV4 => ({ ...staying(defaultSave(CONTENT)), ...over });

/**
 * The save of a character just made (player.ts newSave) that knows every spell rank its level allows: a test's hero is
 * set to a level without going through the class trainer, and fights with the ranks that level has.
 */
export const trainedSave = (content: Content, choice: Parameters<typeof newSave>[1]): SaveV4 => ({ ...staying(newSave(content, choice)), spells: null });

/** A game on the real content; with `save`, the default save with those fields over it. */
export const game = (seed: number, save?: Partial<SaveV4>): Game => new Game({ seed, content: CONTENT, save: saveWith(save) });

/** A bag of the world by name (a copy of its template): « Small Brown Pouch », « Onyxia Hide Backpack »… */
export const bagNamed = (name: string): Item => {
  const it = Object.values(CONTENT.items).find((x) => x.kind === 'bag' && x.name === name);
  if (!it) throw new Error(`The world has no bag named "${name}"`);
  return structuredClone(it);
};

/**
 * Every bag slot worn with the world's biggest bag (the Onyxia Hide Backpack, 18 cells): none of the goods vendor's bags adds
 * cells, so his news does not open the Town window, which a test of the innkeeper's night counts on staying shut.
 */
export const bigBags = (): Item[] => Array.from({ length: CONFIG.bags.slots }, () => bagNamed('Onyxia Hide Backpack'));

/** A deep copy of the content, for the tests that change it (≈ 0.1 s each); the walk grids, which no test changes (30 MB of planes), stay shared. */
export const cloneContent = (): Content => {
  const { walkGrids, ...rest } = CONTENT;
  return { ...structuredClone(rest), walkGrids } as Content;
};

/** A dungeon of the real content by id. */
export const dj = (id: string): DungeonDef => dungeonById(CONTENT, id);


/**
 * Opens the raids' quest doors (CONFIG.reputation.questDoors) for the hero's side by setting the boss kills they ask: for the tests that
 * start a raid behind a door (Molten Core, Blackwing Lair, Onyxia), where the door is not what is tested. Naxxramas's attunement is not touched.
 */
export function openDoors(g: Game): Game {
  for (const door of Object.values(CONFIG.reputation.questDoors)) {
    for (const s of door[g.hero.race.faction].steps) {
      const at = g.content.dungeons.find((d) => d.id === s.inst)!.bosses.findIndex((b) => b.id === s.boss);
      const list = (g.player.bossKills[s.inst] ??= []);
      while (list.length <= at) list.push(0);
      list[at] = Math.max(1, list[at]);
    }
  }
  return g;
}

/** One twin of the UI atlas, cut from src/assets/ui-atlas.png: `width × height` RGBA pixels, row by row. */
export interface Rgba { width: number; height: number; data: Uint8Array }

let atlasPage: PNG | null = null;

/** The atlas's twin under `key` (`art:endcap`, `ui:tank`…), at its own resolution (N × the picture's size). */
export function atlasTwin(key: string): Rgba {
  const rects = (CLIENT as { atlas: { rects: Record<string, readonly [number, number, number, number]> } }).atlas.rects;
  const r = rects[key];
  if (!r) throw new Error(`No atlas rect "${key}"`);
  atlasPage ??= PNG.sync.read(readFileSync(new URL('../../../src/assets/ui-atlas.png', import.meta.url)));
  const [x, y, w, h] = r;
  const data = new Uint8Array(w * h * 4);
  for (let row = 0; row < h; row++) {
    const from = ((y + row) * atlasPage.width + x) * 4;
    data.set(atlasPage.data.subarray(from, from + w * 4), row * w * 4);
  }
  return { width: w, height: h, data };
}
