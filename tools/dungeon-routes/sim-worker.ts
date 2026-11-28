import { readFileSync } from 'node:fs';
import { parentPort, workerData } from 'node:worker_threads';
import { BASE, buildContent, type Content } from '../../src/content/index.ts';
import type { DungeonDef, RaidDef } from '../../src/content/types.ts';
import { simulateInstance, type SimOptions } from './simulate.ts';
import { patchInstance, type World } from './store.ts';

/*
 * The workshop's « Simulate » (api.ts POST /api/dungeon-sim) off the dev server's thread: the world on disk, with the route
 * being edited built in (`def`, the importer's build of the editor's entry; none: the world's own), played by simulate.ts.
 * Unchecked: a step cut to nothing shifts pack indexes the set pieces name, which the import recomputes.
 */

const job = workerData as { world: string; id: string; def?: DungeonDef | RaidDef; options: SimOptions };
try {
  const world = JSON.parse(readFileSync(job.world, 'utf8')) as World;
  if (job.def) patchInstance(world, job.id, job.def);
  parentPort!.postMessage({ ok: true, result: simulateInstance(buildContent(BASE, world) as Content, job.id, job.options) });
} catch (e) {
  parentPort!.postMessage({ ok: false, error: (e as Error).message });
}
