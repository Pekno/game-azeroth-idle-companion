import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Baker } from './index.ts';
import { characterData, readHeroes, readNpcs } from './characters.ts';
import { BAKE_DIR, PICK, displayInfo, gltfIn, heldOf, HEROES_DIR, itemDir, listModels, MOBS_DIR, modelByName, modelFile, NPCS_DIR, OBJECTS_DIR, weaponsOfModel, type Model } from './models.ts';
import { floraEntries, floraModel, floraSetNames, floraTextureDir, floraTextures } from './flora.ts';
import { glueEntries } from './glues.ts';
import { townEntries } from './town.ts';
import { transportEntries } from './transports.ts';
import { exportCharacter, exportCreature, exportItem, exportM2, exportNpc, exportRaw, exportTexture, exportWmo, inspectInstance, readAttachments, readSequences, start, stop, type InstanceInspect } from './wowexport.ts';

/*
 * `npm run bake:export`: exports the models of tools/bake-models/models.ts from the cloned wow.export (wowexport.ts),
 * each into its own folder, and bakes what it exported:
 *  - a hero of heroes.json into local/client/heroes/<race>.<Class>.<g>/ (character/…, item/…, attachments.json);
 *  - a plain creature display into local/client/mobs/m<model>-<skin>/ (creature/…, attachment-points.json), once for all
 *    the displays that share the model and the skin (they differ in scale only); the weapons it holds (models.ts heldOf)
 *    each into local/client/items/i<item>/ (item/…, item.json), once for every creature that holds it;
 *  - a humanoid display (an NPC: a character's body, baked skin and armour) into local/client/mobs/npc<displayId>/,
 *    holding the weapons of the first game creature that wears it;
 *  - a steed (a race's mount, a flight master's flyer) like a plain creature, with its attachment-points.json (its seat);
 *    its riders are baked from it and their hero's export.
 *  - a game object (the road chest) like a plain creature, into local/client/objects/g<displayId>/, without a skin: its M2
 *    carries its textures;
 *  - a game person (an NPC key of npcs.json: the Town's people, the quest giver, the escortee) like a hero, from its look,
 *    into local/client/npcs/<key>/.
 * By default only those not exported yet. wow.export starts hidden on its own profile and quits at the end.
 *
 * Flags: `--only <name>[,<name>…]` (heroes or display ids, `object.<id>`, `node.<id>`, `npc.<key>`), `--heroes` / `--monsters` / `--steeds` / `--objects` / `--nodes` / `--npcs` (one kind; the
 * steeds' riders baked with them), `--force` (export again),
 * `--town` (the Town's pieces of tools/bake-models/town.json instead of the models above: `--only <style>.<piece>|<style>`; a WMO
 * building with its doodads, an M2 prop, into local/client/town/<style>/<piece>/, nothing baked here),
 * `--transports` (the boats' and zeppelins' WMOs of tools/bake-models/transports.json: `--only <displayId>`, each with its doodads into
 * local/client/transports/<displayId>/, nothing baked here),
 * `--glues` (the login and character select scenes of tools/bake-models/glues.json, `--only <scene>`: each M2 into
 * local/client/glues-scenes/<scene>/, nothing baked here), `--flora` (the zones' vegetation of flora.json, likewise),
 * `--instances-inspect` (what each dungeon's and raid's map really places, into local/import/instances.json: nothing exported or baked; `--only <map id>,…`),
 * `--sequences` (the clips' durations and speeds of every model, into local/bake/sequences.json: the bake's timing; with `--only` or
 * a kind, only those models', merged into what is there),
 * `--pick` (the mining pick the heroes and NPCs swing on their `mine` row, models.ts PICK, into local/client/props/pick/),
 * `--no-bake`, `--show` (its window visible), `--debug` (DevTools, CDP on 9229), `--keep` (leave it running: the next run
 * reuses it). A failure is reported and the run goes on; the exit code is 1 if any failed.
 */

export { gltfIn, HEROES_DIR, MOBS_DIR, NPCS_DIR, OBJECTS_DIR };

/**
 * The clips' durations and speeds of every model the sheets play (heroes' character models, creatures', steeds', game
 * objects'), read from the client by wow.export into local/bake/sequences.json: the bake's timing (index.ts timingOf)
 * needs them, and a glTF drops them. They are merged into the file's content, so a few models can be added without
 * reading the 2,000 others again. wow.export must be started.
 */
export async function dumpSequences(models: Model[]): Promise<number> {
  const files = [...new Set(models.map(modelFile))];
  const file = join(BAKE_DIR, 'sequences.json');
  const out: Record<string, unknown> = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
  for (let i = 0; i < files.length; i += 150) Object.assign(out, await readSequences(files.slice(i, i + 150)));
  const missing = files.filter((f) => !out[f]);
  if (missing.length) throw new Error(`no sequences for models ${missing.join(', ')}`);
  writeFileSync(file, JSON.stringify(out));
  // The character models' attachment points too (the pick's hand), merged likewise.
  const pointsFile = join(BAKE_DIR, 'attachments.json');
  const points: Record<string, unknown> = existsSync(pointsFile) ? JSON.parse(readFileSync(pointsFile, 'utf8')) : {};
  const people = [...new Set(models.filter((m) => m.kind === 'hero' || m.kind === 'npc').map(modelFile))];
  for (let i = 0; i < people.length; i += 150) Object.assign(points, await readAttachments(people.slice(i, i + 150)));
  const lacking = people.filter((f) => !points[f]);
  if (lacking.length) throw new Error(`no attachments for models ${lacking.join(', ')}`);
  writeFileSync(pointsFile, JSON.stringify(points));
  return files.length;
}

/** Exports one model into its folder (wow.export must be started); the files written. */
export async function exportModel(m: Model): Promise<string[]> {
  if (m.kind === 'hero') {
    const hero = readHeroes()[m.out];
    if (!hero) throw new Error(`${m.out} is not in heroes.json`);
    return (await exportCharacter(m.out, characterData(hero), m.dir)).files;
  }
  if (m.kind === 'npc') {
    const key = m.out.slice(4);
    const look = readNpcs()[key];
    if (!look) throw new Error(`${key} is not in npcs.json`);
    return (await exportCharacter(m.out, characterData(look), m.dir)).files;
  }
  if (m.npc) return (await exportNpc(m.display!, weaponsOfModel(m), m.dir)).files;
  if (m.kind === 'object' || m.kind === 'node') return (await exportCreature(modelFile(m), [], m.dir)).files;
  const { model, textures } = displayInfo(m.display!);
  return (await exportCreature(model, textures, m.dir)).files;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const argv = process.argv.slice(2);
  const flag = (name: string) => argv.includes(`--${name}`);
  const i = argv.indexOf('--only');
  const only = i >= 0 ? argv[i + 1] : undefined;
  if (flag('instances-inspect')) {
    // Each instance's map once (wings share one), by Map.csv's Directory: the placements that decide flora.json's instance sets.
    const ROOT = resolve(fileURLToPath(import.meta.url), '../../..');
    const dirs = new Map(readFileSync(join(ROOT, 'local/client/Map.csv'), 'utf8').split(/\r?\n/).slice(1).map((line) => line.split(';')).map(([id, dir]) => [id, dir] as const));
    const world = JSON.parse(readFileSync(join(ROOT, 'src/content/world.json'), 'utf8')) as { dungeons: Array<{ id: string }>; raids: Array<{ id: string }> };
    const ids = [...new Set([...world.dungeons, ...world.raids].map((d) => d.id.split(':')[1]))].filter((id) => !only || only.split(',').includes(id));
    const out: Record<string, InstanceInspect | { error: string }> = {};
    await start({ show: flag('show'), debug: flag('debug') });
    let bad = 0;
    try {
      for (const id of ids) {
        const dir = dirs.get(id);
        try {
          if (!dir) throw new Error('not in Map.csv');
          const r = await inspectInstance(dir);
          out[id] = r;
          console.log(`ok    ${id} ${dir}: ${r.tiles} tiles, ${r.m2s.length} M2s, ${r.wmos.length} WMOs`);
        } catch (err) {
          bad++;
          out[id] = { error: (err as Error).message };
          console.log(`fail  ${id} ${dir}: ${(err as Error).message}`);
        }
      }
    } finally {
      if (!flag('keep')) await stop();
    }
    // Merged, so that a map can be read again alone (wow.export can die on many maps in a row: one process a map then).
    const file = join(ROOT, 'local/import/instances.json');
    mkdirSync(join(ROOT, 'local/import'), { recursive: true });
    writeFileSync(file, JSON.stringify({ ...(existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {}), ...out }, null, 1));
    console.log('-> local/import/instances.json');
    process.exit(bad ? 1 : 0);
  }
  if (flag('town')) {
    // The Town's pieces of town.json (`--only human.inn`, or a style), each into local/client/town/<style>/<piece>/; the
    // bake is `npm run bake:models -- --town`.
    const entries = townEntries(only);
    await start({ show: flag('show'), debug: flag('debug') });
    let bad = 0;
    try {
      for (const e of entries) {
        const t = Date.now();
        try {
          if (e.def.wmo) {
            const r = await exportWmo(e.def.wmo, e.dir, e.def.doodadSet ?? 0);
            console.log(`ok    ${e.key}  ${r.files.length} files, ${r.doodads} doodads (sets: ${r.sets.join(', ')})  ${((Date.now() - t) / 1000).toFixed(1)} s`);
          } else if (e.def.m2) {
            console.log(`ok    ${e.key}  ${(await exportM2(e.def.m2, e.dir)).files.length} files  ${((Date.now() - t) / 1000).toFixed(1)} s`);
          } else throw new Error('neither a wmo nor an m2');
        } catch (err) {
          bad++;
          console.log(`fail  ${e.key}  ${(err as Error).message}`);
        }
      }
    } finally {
      if (!flag('keep')) await stop();
    }
    process.exit(bad ? 1 : 0);
  }
  if (flag('transports')) {
    // The transports' models of transports.json (`--only 3015`), each WMO with its doodads into local/client/transports/<displayId>/; the
    // bake is `npm run bake:models -- --transports`.
    const entries = transportEntries(only);
    await start({ show: flag('show'), debug: flag('debug') });
    let bad = 0;
    try {
      for (const e of entries) {
        const t = Date.now();
        try {
          if (e.def.wmo) {
            const r = await exportWmo(e.def.wmo, e.dir, e.def.doodadSet ?? 0);
            console.log(`ok    ${e.key}  ${r.files.length} files, ${r.doodads} doodads (sets: ${r.sets.join(', ')})  ${((Date.now() - t) / 1000).toFixed(1)} s`);
          } else if (e.def.m2) {
            console.log(`ok    ${e.key}  ${(await exportM2(e.def.m2, e.dir)).files.length} files  ${((Date.now() - t) / 1000).toFixed(1)} s`);
          } else throw new Error('neither a wmo nor an m2');
        } catch (err) {
          bad++;
          console.log(`fail  ${e.key}  ${(err as Error).message}`);
        }
      }
    } finally {
      if (!flag('keep')) await stop();
    }
    process.exit(bad ? 1 : 0);
  }
  if (flag('glues')) {
    // The glue scenes of glues.json (`--only mainmenu` or `ui_orc`), each M2 into local/client/glues-scenes/<scene>/; the bake is
    // `npm run bake:models -- --glues`. A path the client lacks is reported and the others go on.
    const entries = glueEntries(only);
    await start({ show: flag('show'), debug: flag('debug') });
    let bad = 0;
    try {
      for (const e of entries) {
        const t = Date.now();
        try {
          const { files } = await exportM2(e.def.m2, e.dir, true);
          // The M2 itself beside it: its camera table, which the glTF drops (glues.ts readM2Camera).
          await exportRaw(e.def.m2, e.dir);
          console.log(`ok    ${e.scene}  ${files.length} files  ${((Date.now() - t) / 1000).toFixed(1)} s`);
        } catch (err) {
          bad++;
          console.log(`fail  ${e.scene}  ${(err as Error).message}`);
        }
      }
    } finally {
      if (!flag('keep')) await stop();
    }
    process.exit(bad ? 1 : 0);
  }
  if (flag('flora')) {
    // The zones' vegetation of flora.json (`--only elwynn` or `elwynn.bush04`), each M2 into local/client/flora/<set>/<piece>/ (a
    // landmark's WMO with its doodads, as the Town's buildings); the bake is `npm run bake:models -- --flora`. A path the client
    // lacks is reported and the others go on.
    const entries = floraEntries(only);
    await start({ show: flag('show'), debug: flag('debug') });
    let bad = 0;
    try {
      for (const e of entries) {
        const t = Date.now();
        try {
          const files = e.def.wmo ? (await exportWmo(e.def.wmo, e.dir, e.def.doodadSet ?? 0)).files : (await exportM2(floraModel(e.def), e.dir)).files;
          console.log(`ok    ${e.key}  ${files.length} files  ${((Date.now() - t) / 1000).toFixed(1)} s`);
        } catch (err) {
          bad++;
          console.log(`fail  ${e.key}  ${(err as Error).message}`);
        }
      }
      // An interior set's wall and floor, the client's textures beside its pieces.
      for (const set of floraSetNames(only)) {
        for (const tex of floraTextures(set)) {
          try {
            await exportTexture(tex.path, floraTextureDir(set));
            console.log(`ok    ${set}.${tex.part}  ${tex.path}`);
          } catch (err) {
            bad++;
            console.log(`fail  ${set}.${tex.part}  ${(err as Error).message}`);
          }
        }
      }
    } finally {
      if (!flag('keep')) await stop();
    }
    process.exit(bad ? 1 : 0);
  }
  if (flag('pick')) {
    await start({ show: flag('show'), debug: flag('debug') });
    try {
      console.log(`ok    pick  ${(await exportCreature(PICK.model, [], PICK.dir)).files.length} files`);
    } finally {
      if (!flag('keep')) await stop();
    }
    process.exit(0);
  }
  let models = listModels();
  if (flag('heroes')) models = models.filter((m) => m.kind === 'hero');
  if (flag('monsters')) models = models.filter((m) => m.kind === 'monster');
  if (flag('steeds')) models = models.filter((m) => m.kind === 'steed' || m.kind === 'rider');
  if (flag('objects')) models = models.filter((m) => m.kind === 'object');
  if (flag('nodes')) models = models.filter((m) => m.kind === 'node');
  if (flag('npcs')) models = models.filter((m) => m.kind === 'npc');
  if (only) {
    models = only.split(',').map((name) => {
      const m = modelByName(name);
      if (!m) throw new Error(`--only ${name}: not a hero of heroes.json, an npc.<key> of npcs.json (npm run bake:characters [-- --npcs] adds the missing ones) nor a display of world.json`);
      return m;
    });
  }
  // The displays that share an export are exported once per run; each is still baked.
  const exported = new Set<string>();
  if (flag('sequences')) {
    await start({ show: flag('show'), debug: flag('debug') });
    try {
      // Everything, unless a model or a kind was asked for.
      console.log(`sequences of ${await dumpSequences(only || ['heroes', 'monsters', 'steeds', 'objects', 'nodes', 'npcs'].some(flag) ? models : listModels())} models written to local/bake/sequences.json`);
    } finally {
      if (!flag('keep')) await stop();
    }
    process.exit(0);
  }
  // A plain creature's weapons hang at its attachment points: an export older than its attachment-points.json is done again.
  const held = new Map<Model, number[]>();
  for (const m of models) {
    const items = (await heldOf(m)).map((w) => w.item);
    if (items.length) held.set(m, items);
  }
  const todo = models.filter((m) => flag('force') || !gltfIn(m.dir) || (held.has(m) && !existsSync(join(m.dir, 'attachment-points.json'))));
  const items = [...new Set([...held.values()].flat())].filter((item) => flag('force') || !existsSync(join(itemDir(item), 'item.json')));
  if (!todo.length && !items.length) {
    console.log('nothing to export (--force exports again)');
    process.exit(0);
  }

  let failed = 0;
  const t0 = Date.now();
  const baker = flag('no-bake') ? undefined : new Baker();
  console.log(`wow.export: starting (${todo.length} to export, ${items.length} held items)`);
  await start({ show: flag('show'), debug: flag('debug') });
  console.log(`wow.export: ready in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  try {
    // The weapons first: a creature is baked holding them.
    for (const item of items) {
      try {
        const { files } = await exportItem(item, itemDir(item));
        console.log(`ok    item.${item}  ${files.length} files`);
      } catch (e) {
        failed++;
        console.log(`fail  item.${item}  ${(e as Error).message}`);
      }
    }
    for (const m of todo) {
      const t = Date.now();
      try {
        if (exported.has(m.dir)) console.log(`same  ${m.out}  (export shared with an earlier display)`);
        else {
          const files = await exportModel(m);
          exported.add(m.dir);
          console.log(`ok    ${m.out}  ${files.length} files  ${((Date.now() - t) / 1000).toFixed(1)} s`);
        }
        if (baker && !(await baker.bake(m))) failed++;
      } catch (e) {
        failed++;
        console.log(`fail  ${m.out}  ${(e as Error).message}`);
      }
    }
  } finally {
    await baker?.close();
    if (!flag('keep')) await stop();
  }
  console.log(`${todo.length + items.length - failed}/${todo.length + items.length} done in ${((Date.now() - t0) / 60_000).toFixed(1)} min`);
  process.exit(failed ? 1 : 0);
}
