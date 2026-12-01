/*
 * The workshop's bake API as a Vite plugin (dev server only: `apply: 'serve'`, so no build ever carries it). It queues
 * the exports (wow.export, started on the first job and left running) and the bakes (a Baker, the same), one job at a
 * time, and streams their progress as server-sent events. The look editor's data (customization options) comes from
 * the client's tables in local/client.
 */
import { existsSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { join } from 'node:path';
import type { Plugin } from 'vite';
import { readHeroes, readNpcs, SLOT_OF_TYPE, table, writeHeroes, writeNpcs, type Hero } from './characters.ts';
import { optionsOf, type Option } from './looks.ts';
import { parseLookKey } from '../../src/content/displays.ts';
import { gltfIn, mobModel, modelByName, riderModels, SHEETS_DIR, worldLookNames, type Model } from './models.ts';

/** Look keys in display order, then by key. */
const byLook = (a: string, b: string): number => parseLookKey(a).display - parseLookKey(b).display || (a < b ? -1 : a > b ? 1 : 0);

type Res = ServerResponse;
type Rows = Array<Record<string, string>>;

class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function send(res: Res, status: number, body: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

/** A JSON body; only `application/json` is read, which a page of another site can't send without a CORS preflight. */
async function readBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  if (!/^application\/json\b/.test(req.headers['content-type'] ?? '')) throw new HttpError(415, 'Send application/json');
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  const text = Buffer.concat(chunks).toString('utf8');
  return text ? JSON.parse(text) : {};
}

/* ---------- the queue ---------- */

export interface BakeJob {
  id: number;
  /** The model's out name (`troll.Mage.m`, `monster.123`). */
  name: string;
  /** Whether it exports before it bakes. */
  export: boolean;
  state: 'queued' | 'running' | 'done' | 'failed';
  /** What a running job is doing. */
  step?: 'start' | 'export' | 'bake';
  error?: string;
}
type Listener = (job: BakeJob) => void;

class Queue {
  private jobs: BakeJob[] = [];
  private pending: Array<{ job: BakeJob; model: Model }> = [];
  private listeners = new Set<Listener>();
  private running = false;
  private nextId = 1;
  private baker?: import('./index.ts').Baker;
  private wowexport?: typeof import('./wowexport.ts');

  list = () => this.jobs.slice(-30);
  subscribe(on: Listener): () => void {
    this.listeners.add(on);
    return () => this.listeners.delete(on);
  }
  get busy() {
    return this.running || this.pending.length > 0;
  }

  add(model: Model, exportFirst: boolean): BakeJob {
    // The same model queued twice is one job: the second would redo the first.
    const dup = this.pending.find((p) => p.model.out === model.out && p.job.export === exportFirst);
    if (dup) return dup.job;
    const job: BakeJob = { id: this.nextId++, name: model.out, export: exportFirst, state: 'queued' };
    this.jobs.push(job);
    this.pending.push({ job, model });
    this.emit(job);
    if (!this.running) void this.run();
    return job;
  }

  private emit(job: BakeJob) {
    for (const on of this.listeners) on({ ...job });
  }
  private set(job: BakeJob, patch: Partial<BakeJob>) {
    Object.assign(job, patch);
    this.emit(job);
  }

  private async run(): Promise<void> {
    this.running = true;
    for (let next = this.pending[0]; next; next = this.pending[0]) {
      const { job, model } = next;
      try {
        if (job.export) {
          this.set(job, { state: 'running', step: 'start' });
          const wx = (this.wowexport ??= await import('./wowexport.ts'));
          await wx.start();
          this.set(job, { step: 'export' });
          const { exportModel } = await import('./export.ts');
          await exportModel(model);
        }
        this.set(job, { state: 'running', step: 'bake' });
        const { Baker } = await import('./index.ts');
        this.baker ??= new Baker();
        if (!(await this.baker.bake(model))) throw new Error(`no export of ${model.out} to bake`);
        this.set(job, { state: 'done', step: undefined });
      } catch (e) {
        this.set(job, { state: 'failed', step: undefined, error: (e as Error).message });
      }
      this.pending.shift();
    }
    this.running = false;
  }

  async stop(): Promise<void> {
    this.pending = [];
    await this.baker?.close().catch(() => undefined);
    await this.wowexport?.stop().catch(() => undefined);
  }
}

/* ---------- the look editor's data (the options of a model: looks.ts) ---------- */

let itemSlots: Map<number, number> | undefined;
/** The slot a client item goes to (Item.csv InventoryType through wow.export's table), undefined when it has none. */
function slotOfItem(id: number): number | undefined | null {
  itemSlots ??= new Map((table('Item').rows as Rows).map((r) => [Number(r.ID), SLOT_OF_TYPE[Number(r.InventoryType)]]));
  return itemSlots.has(id) ? itemSlots.get(id) : null;
}

let itemNamesCache: Record<string, string> | undefined;
/**
 * The client's name of every item a slot takes (ItemSparse.csv), ≈ 14 000: the starting outfits are mostly items the
 * game's world doesn't have.
 */
function itemNames(): Record<string, string> {
  if (!itemNamesCache) {
    itemNamesCache = {};
    for (const r of table('ItemSparse').rows as Rows) if (slotOfItem(Number(r.ID)) != null) itemNamesCache[r.ID] = r.Display_lang;
  }
  return itemNamesCache;
}

/** A hero's new look from a request body, each choice and item checked against the client's tables. */
function validLook(hero: Hero, body: Record<string, unknown>): Pick<Hero, 'choices' | 'equipment'> {
  const options = optionsOf(hero.model_id);
  const choices = body.choices;
  if (!Array.isArray(choices)) throw new HttpError(400, 'choices: [{ optionID, choiceID }]');
  const seen = new Set<number>();
  for (const c of choices as Array<{ optionID?: number; choiceID?: number }>) {
    const option = options.find((o) => o.id === c?.optionID);
    if (!option) throw new HttpError(400, `option ${c?.optionID} is not one of model ${hero.model_id}`);
    if (!option.choices.some((k) => k.id === c.choiceID)) throw new HttpError(400, `choice ${c.choiceID} is not one of option ${option.id}`);
    if (seen.has(option.id)) throw new HttpError(400, `option ${option.id} twice`);
    seen.add(option.id);
  }
  const equipment: Record<string, number> = {};
  for (const [slot, raw] of Object.entries((body.equipment ?? {}) as Record<string, unknown>)) {
    const id = Number(raw);
    if (!raw || !id) continue; // empty: the slot is bare
    const of = slotOfItem(id);
    if (of === null) throw new HttpError(400, `item ${id} is not in local/client/Item.csv`);
    if (of === undefined) throw new HttpError(400, `item ${id} is not one wow.export dresses a character in`);
    if (String(of) !== slot) throw new HttpError(400, `item ${id} goes in slot ${of}, not ${slot}`);
    equipment[slot] = id;
  }
  return { choices: choices as Hero['choices'], equipment };
}

/* ---------- the plugin ---------- */

export function bakeApi(): Plugin {
  return {
    name: 'bake-api',
    apply: 'serve',
    configureServer(server) {
      const queue = new Queue();
      // A restart of the dev server (or an edit of this plugin) must not leave wow.export and Chromium running.
      server.httpServer?.once('close', () => void queue.stop());

      const events = (req: IncomingMessage, res: Res) => {
        res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
        const write = (job: BakeJob) => {
          if (!res.writableEnded) res.write(`data: ${JSON.stringify(job)}\n\n`);
        };
        for (const job of queue.list()) write(job);
        const off = queue.subscribe(write);
        req.on('close', off);
        res.on('error', off);
      };

      /** A hero by name, a display of the world by id, a steed or a rider by out name, a 404 when it isn't in the lists. */
      const model = (name: string): Model => {
        const m = modelByName(name);
        if (!m) throw new HttpError(404, `${name}: no such hero, npc, display, steed, rider, object or node`);
        return m;
      };
      /** A hero's job, then its rider sheets baked again behind it (its look rides too). */
      const withRiders = (m: Model, exp: boolean) => {
        const job = queue.add(m, exp);
        if (m.kind === 'hero') for (const r of riderModels().filter((x) => x.rider === m.out)) queue.add(r, false);
        return job;
      };

      const route = async (req: IncomingMessage, res: Res, url: URL): Promise<void> => {
        const parts = url.pathname.split('/').filter(Boolean).map(decodeURIComponent);
        const method = req.method ?? 'GET';
        const [, , a, b] = parts; // api / bake / a / b

        // The displays' names too: the workshop labels its monster sheets with them (src/ never imports the tools).
        if (a === 'status' && method === 'GET') {
          const mobs = Object.fromEntries([...worldLookNames()].map(([key, names]) => [key, names[0]]));
          return send(res, 200, { ok: true, busy: queue.busy, jobs: queue.list(), mobs });
        }
        if (a === 'events' && method === 'GET') return events(req, res);

        if (a === 'heroes') {
          if (!b && method === 'GET') {
            const heroes = readHeroes();
            const npcs = readNpcs();
            const options: Record<number, Option[]> = {};
            for (const h of [...Object.values(heroes), ...Object.values(npcs)]) options[h.model_id] ??= optionsOf(h.model_id);
            return send(res, 200, { heroes, npcs, options, items: itemNames() });
          }
          if (b && method === 'PUT') {
            const heroes = readHeroes();
            const hero = heroes[b];
            if (!hero) return send(res, 404, { error: `${b}: not in heroes.json` });
            heroes[b] = { ...hero, ...validLook(hero, await readBody(req)) };
            writeHeroes(heroes);
            return send(res, 200, { job: withRiders(model(b), true), hero: heroes[b] });
          }
        }

        // A game person (npcs.json), by sheet key: the same edit as a hero's, and no riders.
        if (a === 'npcs' && b && method === 'PUT') {
          const npcs = readNpcs();
          const npc = npcs[b];
          if (!npc) return send(res, 404, { error: `${b}: not in npcs.json` });
          npcs[b] = { ...npc, ...validLook(npc, await readBody(req)) };
          writeNpcs(npcs);
          return send(res, 200, { job: queue.add(model(`npc.${b}`), true), hero: npcs[b] });
        }

        if (a === 'regenerate' && b && method === 'POST') {
          await readBody(req).catch(() => ({}));
          return send(res, 200, { job: withRiders(model(b), url.searchParams.get('export') === '1') });
        }

        // The game's creatures by name (zone mobs, bosses and packs of world.json) and the displays they wear.
        if (a === 'mobs' && !b && method === 'GET') {
          const q = (url.searchParams.get('q') ?? '').trim().toLowerCase();
          if (q.length < 2) return send(res, 200, []);
          const found = new Map<string, Set<string>>();
          for (const [key, names] of worldLookNames()) {
            for (const name of names) if (name.toLowerCase().includes(q)) found.set(name, (found.get(name) ?? new Set()).add(key));
          }
          // Each look by its key (`<display>[.<mh>.<oh>]`), in display order.
          const out = [...found]
            .sort(([x], [y]) => x.localeCompare(y))
            .slice(0, 60)
            .map(([name, keys]) => ({
              name,
              displays: [...keys].sort(byLook).map((id) => ({ id, baked: existsSync(join(SHEETS_DIR, mobModel(id).sheet)), exported: !!gltfIn(mobModel(id).dir) })),
            }));
          return send(res, 200, out);
        }
        send(res, 404, { error: 'No such endpoint' });
      };

      server.middlewares.use('/api/bake', (req, res, next) => {
        const url = new URL(req.url ?? '/', 'http://localhost');
        // connect strips the mount path: put it back for the router.
        url.pathname = `/api/bake${url.pathname === '/' ? '' : url.pathname}`;
        route(req, res, url).catch((e) => {
          if (e instanceof HttpError) return send(res, e.status, { error: e.message });
          if (res.headersSent) return next(e);
          send(res, 500, { error: (e as Error).message });
        });
      });
    },
  };
}
