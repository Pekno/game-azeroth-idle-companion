import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { BASE, buildContent, type Content } from '../../src/content/index.ts';
import { frameToWorld, stepPacks, type Region, type RouteEntry } from '../../src/content/route-steps.ts';
import { capturedInput } from './input.ts';
import { simulateInstance, type SimResult } from './simulate.ts';
import { buildInstance, patchInstance, readRoutes, writeRoutes, type World } from './store.ts';
import type { DungeonInput } from '../import-cmangos/dungeons.ts';

/*
 * `npm run dungeon-trim -- <id,id…|dungeons> [--runs 10] [--lock 2] [--max 30] [--write]` (the owner, 2026-11-24: « if after the
 * simulation some are harder, and groups are locked on specific encounters, edit the dungeons path's node to remove some
 * monster »): plays each instance's authored route (simulate.ts) and, while a stop makes `--lock` of the runs give up, takes
 * one monster out of it and plays it again: a step drops the monster of its pull farthest from its point, a boss its add
 * farthest from it. A monster dropped is no step's (a later step that would claim it drops it too): it is not fought, as
 * the trash no step reaches. With --write, routes.json gets the trimmed entries (then the import, as after a workshop save).
 */

const ROOT = new URL('../../', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const ROUTES = `${ROOT}tools/import-cmangos/routes.json`;
const WORLD = `${ROOT}src/content/world.json`;

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { runs: { type: 'string' }, lock: { type: 'string' }, max: { type: 'string' }, write: { type: 'boolean', default: false } },
});
const runs = Number(values.runs ?? 10);
const lock = Number(values.lock ?? 2);
const maxCuts = Number(values.max ?? 30);

const input = await capturedInput(ROOT);
const routes = readRoutes(ROUTES);
const world = JSON.parse(readFileSync(WORLD, 'utf8')) as World;
const which = positionals[0] ?? 'dungeons';
const ids = which === 'dungeons' ? world.dungeons.map((d) => d.id) : which.split(',');

/**
 * The instance played with `entry`: the world with its build patched in, then the simulation. Unchecked: a step cut to
 * nothing shifts the packs' indexes the set pieces' drop places name, which the import recomputes.
 */
function play(id: string, entry: RouteEntry): { sim: SimResult; wing: ReturnType<typeof buildInstance>['wing'] } {
  const built = buildInstance(input, id, entry);
  const w = structuredClone(world);
  patchInstance(w, id, built.def, input.skinOf);
  return { sim: simulateInstance(buildContent(BASE, w) as Content, id, { runs }), wing: built.wing };
}

/** The floors' world boxes of a wing's layout (the importer's `regions`). */
function regionsOf(inp: DungeonInput, id: string, wing: ReturnType<typeof buildInstance>['wing']): Region[] {
  const maps = inp.maps.maps[String(wing.map)];
  return wing.layout.floors.map((fl) => {
    const f = maps.floors.find((x) => x.uiMap === fl.map);
    if (!f) throw new Error(`${id}: floor ${fl.map} not in the dungeon maps`);
    return f.region as Region;
  });
}

/** Takes one monster out of the entry's point `k` (a step's farthest pulled, a boss's farthest add); false when it has none. */
function cut(entry: RouteEntry, k: number, wing: ReturnType<typeof buildInstance>['wing'], regions: Region[]): string | false {
  const assist = entry.assist ?? input.cfg.dungeonMap.assist ?? 10;
  const p = entry.route[k];
  const packs = stepPacks(entry, wing.trash, regions, assist);
  const mine = packs.per.get(k) ?? [];
  if (!mine.length) return false;
  const at = frameToWorld(regions[p.f], p.x, p.y);
  const byGuid = new Map(wing.trash.map((t) => [t.guid, t] as const));
  const far = [...mine].sort((a, b) => {
    const ta = byGuid.get(a)!;
    const tb = byGuid.get(b)!;
    return Math.hypot(tb.wx - at.x, tb.wy - at.y) - Math.hypot(ta.wx - at.x, ta.wy - at.y);
  })[0];
  // Out of this point, then out of any later point that would claim it instead.
  const drop = (q: (typeof entry.route)[number]) => {
    if (q.add?.includes(far)) q.add = q.add.filter((g) => g !== far);
    else q.drop = [...new Set([...(q.drop ?? []), far])].sort((a, b) => a - b);
  };
  drop(p);
  for (let guard = 0; guard < entry.route.length; guard++) {
    const owner = stepPacks(entry, wing.trash, regions, assist).owner.get(far);
    if (owner === undefined) break;
    drop(entry.route[owner]);
  }
  const t = byGuid.get(far)!;
  return `npc:${t.entry} (guid ${far})`;
}

/** The entry's point a simulated stop stands for: the step or boss point at its place. */
const pointOf = (entry: RouteEntry, s: SimResult['stops'][number]): number =>
  entry.route.findIndex((p) => (p.k === 'step' || p.k === 'boss') && (p.k === 'boss') === (s.t === 'boss') && p.f === s.f && Math.abs(p.x - s.x) < 0.05 && Math.abs(p.y - s.y) < 0.05);

const report = (s: SimResult): string => `${s.done}/${s.runs} cleared, ${s.gaveUp} given up, ${s.wipes.toFixed(1)} wipes a run`;

for (const id of ids) {
  const entry = structuredClone(routes[id]);
  if (!entry) {
    console.log(`${id}: no authored route, skipped`);
    continue;
  }
  let { sim, wing } = play(id, entry);
  const before = report(sim);
  const regions = regionsOf(input, id, wing);
  const cuts: string[] = [];
  const skip = new Set<number>();
  for (let n = 0; n < maxCuts; n++) {
    const worst = [...sim.stops].filter((s) => s.gaveUp >= lock && !skip.has(s.i)).sort((a, b) => b.gaveUp - a.gaveUp || b.wipes - a.wipes)[0];
    if (!worst) break;
    const k = pointOf(entry, worst);
    const took = k >= 0 && cut(entry, k, wing, regions);
    if (!took) {
      // A lone boss: nothing to take out; the next stop that locks is trimmed still.
      cuts.push(`#${worst.i} ${worst.name}: nothing left to take out`);
      skip.add(worst.i);
      continue;
    }
    cuts.push(`#${worst.i} ${worst.name}: ${took}`);
    ({ sim, wing } = play(id, entry));
  }
  if (!cuts.length) {
    console.log(`${sim.name}: ${before}, untouched`);
    continue;
  }
  console.log(`${sim.name}: ${before} → ${report(sim)} after ${cuts.length} cuts`);
  for (const c of cuts) console.log(`  ${c}`);
  for (const s of sim.stops) if (s.gaveUp) console.log(`  still: #${s.i} ${s.name} ${s.gaveUp} given up`);
  routes[id] = entry;
}
if (values.write) {
  writeRoutes(ROUTES, routes);
  console.log(`Wrote ${ROUTES}: run the import (npm run import:cmangos -- build).`);
}
