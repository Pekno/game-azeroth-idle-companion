import { statSync } from 'node:fs';
import { buildWorld } from '../import-cmangos/build.ts';
import type { DungeonInput } from '../import-cmangos/dungeons.ts';
import { prepareImport } from '../import-cmangos/inputs.ts';

/*
 * What the importer's dungeon pass is given (spawns with their shares, the creatures, the triggers, the maps), captured from the
 * real build (build.ts `onDungeonInput`) once per server run, and again when the import's config.json or the dungeon maps
 * (local/client/dungeon-maps/maps.json, `npm run dungeon-maps -- export`) change: the build is
 * stopped right after it, a few seconds. The workshop's endpoints rebuild one instance from it (store.ts) without running the
 * import again.
 */

const STOP = new Error('input captured');
let captured: Promise<DungeonInput> | null = null;
/**
 * The import config's and the dungeon maps' times when the input was captured: a change (a wing merged, a boss pinned, a floor
 * added) captures it again.
 */
let configAt = '';
const mtime = (file: string): number => {
  try {
    return statSync(file).mtimeMs;
  } catch {
    return 0;
  }
};
const configTime = (root: string): string => `${mtime(`${root}tools/import-cmangos/config.json`)}:${mtime(`${root}local/client/dungeon-maps/maps.json`)}`;

export function capturedInput(root: string): Promise<DungeonInput> {
  const at = configTime(root);
  if (at !== configAt) {
    captured = null;
    configAt = at;
  }
  captured ??= (async () => {
    const inp = await prepareImport({ dir: `${root}local/cmangos`, bosses: `${root}tools/import-cmangos/bosses`, routes: `${root}tools/import-cmangos/routes.json`, talents: `${root}tools/import-cmangos/talents` });
    let got: DungeonInput | null = null;
    try {
      buildWorld(inp.tables, inp.config, inp.from, inp.art, inp.client, {
        ...inp.options,
        onDungeonInput: (i) => {
          got = i;
          throw STOP;
        },
      });
    } catch (e) {
      if (e !== STOP) throw e;
    }
    if (!got) throw new Error('the build never reached the dungeons');
    return got;
  })().catch((e) => {
    captured = null;
    throw e;
  });
  return captured;
}

/** Forgets the captured input (the config, the maps or the dump changed). */
export function resetCapture(): void {
  captured = null;
}
