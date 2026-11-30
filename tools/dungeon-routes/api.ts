/*
 * The workshop's route-authoring API as a Vite plugin (dev server only: `apply: 'serve'`, so no build ever carries it):
 * GET /api/dungeon-routes (the authored entries of tools/import-cmangos/routes.json), GET/POST/DELETE /api/dungeon-routes/drafts
 * (unchecked drafts in local/dungeon-routes/drafts.json, never patched into the world), POST {id, entry} (a save: rebuilds that
 * instance with the importer's own pass and patches src/content/world.json, store.ts) and DELETE {id} (back to the automatic
 * layout and packs), and GET /api/dungeon-spawns?id= (what the editor needs of an instance: the monsters' spawns on its floors,
 * the trash a step may pull with its shares and world places, the floors' world boxes, the default radius, the real patrols with their paths). Vite would reload
 * the page on the world's change: the one a save writes is held back (the tab already shows what it saved). A save the patch
 * can't reach (`patched: false`) starts the full import (import-run.ts, GET /api/dungeon-routes/import for its state).
 * POST /api/dungeon-sim {id, entry?, runs?, level?} plays the instance's route headless (simulate.ts, in a worker thread so the
 * server keeps answering): the editor's entry when it sends one (saved or not), else the world's; the run is kept in
 * local/dungeon-routes/sims.json and answered as that entry. GET /api/dungeon-sim?id= answers the runs kept of the instance and
 * main's run of it (history.ts: the balance report's routes block in the newest local/workflow/main-vNN-routes.json).
 * GET /api/dungeon-scores answers every instance's completion score, the share of its runs cleared from its newest result
 * (history.ts scoresOf: the Dungeons tab colours its list with it).
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';
import type { Plugin } from 'vite';
import type { Region, RouteEntry } from '../../src/content/route-steps.ts';
import type { SimResult } from './simulate.ts';
import { addHistory, historyOf, mainRun, scoresOf, type SimEntry } from './history.ts';
import { importState, startImport } from './import-run.ts';
import { capturedInput } from './input.ts';
import { wingDots } from './spawns.ts';
import { buildInstance, readRoutes, RouteError, saveDraft, saveEntry, type RoutePaths } from './store.ts';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
export const ROUTE_PATHS: RoutePaths = { world: `${ROOT}src/content/world.json`, routes: `${ROOT}tools/import-cmangos/routes.json`, drafts: `${ROOT}local/dungeon-routes/drafts.json` };
/** The simulations kept, and where main's runs of every route are (npm run balance:main). */
const SIMS_FILE = `${ROOT}local/dungeon-routes/sims.json`;
const MAIN_RUNS_DIR = `${ROOT}local/workflow`;

function send(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

/** A JSON body; only `application/json` is read, which a page of another site can't send without a CORS preflight. */
async function readBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  if (!/^application\/json\b/.test(req.headers['content-type'] ?? '')) throw new RouteError(415, 'Send application/json');
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  const text = Buffer.concat(chunks).toString('utf8');
  return text ? JSON.parse(text) : {};
}

/** The most runs one simulation plays (a raid's run takes seconds of compute). */
const SIM_MAX_RUNS = 50;

/** simulate.ts on a worker thread: the world file, with `def` built in when given. */
function simulateOff(world: string, id: string, def: unknown, options: { runs: number; level?: number }): Promise<SimResult> {
  return new Promise((done, fail) => {
    const w = new Worker(new URL('./sim-worker.ts', import.meta.url), { workerData: { world, id, def, options } });
    w.once('message', (m: { ok: boolean; result?: SimResult; error?: string }) => (m.ok ? done(m.result!) : fail(new RouteError(409, m.error ?? 'the simulation failed'))));
    w.once('error', fail);
  });
}

export function dungeonRoutesApi(paths: RoutePaths = ROUTE_PATHS): Plugin {
  let holdUntil = 0;
  const norm = (f: string) => f.replace(/\\/g, '/').toLowerCase();
  return {
    name: 'dungeon-routes-api',
    apply: 'serve',
    handleHotUpdate(ctx) {
      if (Date.now() < holdUntil && norm(ctx.file) === norm(paths.world)) return [];
    },
    configureServer(server) {
      server.middlewares.use('/api/dungeon-spawns', (req, res) => {
        void (async () => {
          try {
            if (req.method !== 'GET') throw new RouteError(405, 'GET');
            const id = new URL(req.url ?? '/', 'http://localhost').searchParams.get('id') ?? '';
            const input = await capturedInput(ROOT);
            // The automatic build: its layout's floors and the wing's trash are what an authored entry is built on.
            const { def, wing } = buildInstance(input, id);
            const maps = input.maps.maps[id.split(':')[1]];
            const regions = def.layout.floors.map((fl) => maps.floors.find((x) => x.uiMap === fl.map)!.region as Region);
            const dots = wingDots(input, id, def.layout.floors);
            // The wing's real patrols (issue #37): each def's path and fights within reach, with the dump's guids and the walker's rank.
            const patrols = (def.patrols ?? []).map((p, i) => ({
              leader: wing.patrols[i].leader,
              guids: wing.patrols[i].guids,
              name: p.name,
              level: p.level,
              rank: dots.find((d) => d.guid === wing.patrols[i].leader)?.rank ?? 0,
              path: p.path,
              near: p.near,
            }));
            send(res, 200, { dots, patrols, trash: wing.trash, regions, floors: def.layout.floors, assist: input.cfg.dungeonMap.assist ?? 10, bossAdds: wing.bossAdds });
          } catch (e) {
            send(res, e instanceof RouteError ? e.status : 500, { error: (e as Error).message });
          }
        })();
      });
      // (Its own path: connect matches '/api/dungeon-sim' as a prefix, so '/api/dungeon-sim/…' would land in the handler below.)
      server.middlewares.use('/api/dungeon-scores', (req, res) => {
        if (req.method !== 'GET') return send(res, 405, { error: 'GET' });
        try {
          send(res, 200, scoresOf(SIMS_FILE, MAIN_RUNS_DIR));
        } catch (e) {
          send(res, 500, { error: (e as Error).message });
        }
      });
      server.middlewares.use('/api/dungeon-sim', (req, res) => {
        void (async () => {
          try {
            if (req.method === 'GET') {
              const id = new URL(req.url ?? '/', 'http://localhost').searchParams.get('id') ?? '';
              return send(res, 200, { history: historyOf(SIMS_FILE, id), main: mainRun(MAIN_RUNS_DIR, id) });
            }
            if (req.method !== 'POST') throw new RouteError(405, 'GET or POST');
            const body = await readBody(req);
            if (typeof body.id !== 'string') throw new RouteError(400, 'expected { id, entry?, runs?, level? }');
            const runs = Math.max(1, Math.min(SIM_MAX_RUNS, Math.round(Number(body.runs ?? 10)) || 10));
            const level = typeof body.level === 'number' && body.level > 0 ? Math.round(body.level) : undefined;
            // The editor's route, saved or not: the importer's own build of it (a kind the world lacks needs the full import first).
            const def = body.entry && typeof body.entry === 'object' ? buildInstance(await capturedInput(ROOT), body.id, body.entry as RouteEntry).def : undefined;
            const entry: SimEntry = { at: new Date().toISOString(), edited: !!def, result: await simulateOff(paths.world, body.id, def, { runs, level }) };
            addHistory(SIMS_FILE, entry);
            send(res, 200, entry);
          } catch (e) {
            send(res, e instanceof RouteError ? e.status : 500, { error: (e as Error).message });
          }
        })();
      });
      server.middlewares.use('/api/dungeon-routes', (req, res) => {
        void (async () => {
          try {
            if (req.method === 'GET' && (req.url ?? '').startsWith('/import')) return send(res, 200, importState());
            if ((req.url ?? '').startsWith('/drafts')) {
              // Drafts: unchecked entries between passes, never patched into the world.
              const file = paths.drafts;
              if (!file) throw new RouteError(404, 'no drafts file');
              if (req.method === 'GET') return send(res, 200, readRoutes(file));
              if (req.method !== 'POST' && req.method !== 'DELETE') throw new RouteError(405, 'GET, POST or DELETE');
              const body = await readBody(req);
              if (typeof body.id !== 'string' || (req.method === 'POST' && (typeof body.entry !== 'object' || body.entry === null))) throw new RouteError(400, 'expected { id, entry }');
              saveDraft(file, body.id, req.method === 'POST' ? (body.entry as RouteEntry) : null);
              return send(res, 200, { ok: true });
            }
            if (req.method === 'GET') return send(res, 200, readRoutes(paths.routes));
            if (req.method !== 'POST' && req.method !== 'DELETE') throw new RouteError(405, 'GET, POST or DELETE');
            const body = await readBody(req);
            if (typeof body.id !== 'string') throw new RouteError(400, 'expected { id, entry }');
            if (req.method === 'POST' && (typeof body.entry !== 'object' || body.entry === null)) throw new RouteError(400, 'expected { id, entry }');
            const input = await capturedInput(ROOT);
            holdUntil = Date.now() + 5000;
            const result = saveEntry(paths, input, body.id, req.method === 'POST' ? (body.entry as RouteEntry) : null);
            // A world the patch can't reach (a creature kind it lacks): the full import runs by itself, the page reloads when it ends.
            if (!result.patched) startImport(ROOT, body.id);
            return send(res, 200, { ...result, importing: !result.patched });
          } catch (e) {
            send(res, e instanceof RouteError ? e.status : 500, { error: (e as Error).message });
          }
        })();
      });
    },
  };
}
