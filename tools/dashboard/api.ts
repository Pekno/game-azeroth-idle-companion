/*
 * The dashboard's API as a Vite plugin (dev server only: `apply: 'serve'`, so no build ever carries it). Thin by
 * design: it routes requests to the Store (files) and the Jobs (child processes); the sim never runs in this process.
 */
import { execFile } from 'node:child_process';
import { createReadStream, existsSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin } from 'vite';
import { JOB_KINDS, type BalanceList, type ContentIndex, type JobKind, type JobRequest, type MetaResponse, type StreamEvent } from './api-types.ts';
import { JobError, Jobs } from './jobs.ts';
import { repoRoot, Store } from './store.ts';

type Res = ServerResponse;

function send(res: Res, status: number, body: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

/**
 * A JSON body. Only `application/json` is read: a page of another site can't send that without a CORS preflight,
 * which this API never grants, so it can't start a job here.
 */
async function readBody(req: IncomingMessage): Promise<unknown> {
  if (!/^application\/json\b/.test(req.headers['content-type'] ?? '')) throw new JobError(415, 'Send application/json');
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  const text = Buffer.concat(chunks).toString('utf8');
  return text ? JSON.parse(text) : {};
}

const isKind = (k: string | null | undefined): k is JobKind => !!k && (JOB_KINDS as readonly string[]).includes(k);

export function dashboardApi(): Plugin {
  return {
    name: 'dashboard-api',
    apply: 'serve',
    configureServer(server) {
      const root = repoRoot(server.config.root);
      const store = new Store(root);
      const jobs = new Jobs(store);
      // A restart (an edit of this plugin or of what it imports) makes a new Jobs: don't leave the old one's processes running.
      server.httpServer?.once('close', () => jobs.cancelAll());

      /** Runs a CLI that prints one JSON object; { error } when it fails (the other agent's CLI may not be there yet). */
      const cliJson = <T>(args: string[]): Promise<T | { error: string }> =>
        new Promise((ok) => {
          execFile(process.execPath, args, { cwd: root, maxBuffer: 64 << 20, windowsHide: true }, (err, stdout, stderr) => {
            if (err) return ok({ error: (String(stderr).trim() || err.message).slice(0, 4000) });
            try {
              ok(JSON.parse(String(stdout)) as T);
            } catch {
              ok({ error: `Not JSON: ${String(stdout).slice(0, 300)}` });
            }
          });
        });

      let listCache: BalanceList | undefined;
      let indexCache: ContentIndex | undefined;
      const balanceList = async (refresh: boolean): Promise<BalanceList | { error: string }> => {
        if (listCache && !refresh) return listCache;
        const r = await cliJson<BalanceList>(['tools/balance.ts', '--list']);
        if (!('error' in r)) listCache = r;
        return r;
      };
      const contentIndex = async (refresh: boolean): Promise<ContentIndex | { error: string }> => {
        if (indexCache && !refresh) return indexCache;
        const r = await cliJson<ContentIndex>(['tools/balance/sandbox.ts', '--index']);
        if (!('error' in r)) indexCache = r;
        return r;
      };

      const stream = (req: IncomingMessage, res: Res, id: string) => {
        const job = jobs.get(id);
        if (!job) return send(res, 404, { error: 'No such job' });
        res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
        const write = (ev: StreamEvent) => {
          if (!res.writableEnded) res.write(`data: ${JSON.stringify(ev)}\n\n`);
          if (ev.type === 'end') res.end();
        };
        const off = jobs.subscribe(job, write);
        req.on('close', off);
        res.on('error', off);
      };

      const route = async (req: IncomingMessage, res: Res, url: URL): Promise<void> => {
        const parts = url.pathname.split('/').filter(Boolean).map(decodeURIComponent);
        const method = req.method ?? 'GET';
        const [a, b, c, d] = parts;
        const refresh = url.searchParams.has('refresh');

        if (a === 'meta' && method === 'GET') {
          const [git, version, balance, lastBlockMs] = await Promise.all([store.gitInfo(), store.version(), balanceList(refresh), store.lastBlockMs()]);
          const body: MetaResponse = { git, version, cores: availableParallelism(), balance, lastBlockMs };
          return send(res, 200, body);
        }
        if (a === 'content-index' && method === 'GET') return send(res, 200, await contentIndex(refresh));

        if (a === 'jobs') {
          if (!b && method === 'GET') return send(res, 200, jobs.list());
          if (!b && method === 'POST') {
            const body = (await readBody(req)) as JobRequest;
            if (!isKind(body.kind)) return send(res, 400, { error: 'Unknown job kind' });
            return send(res, 200, { id: jobs.start(body.kind, body.params ?? {}).id });
          }
          if (b && c === 'stream' && method === 'GET') return stream(req, res, b);
          if (b && c === 'cancel' && method === 'POST') {
            await readBody(req);
            return send(res, jobs.cancel(b) ? 200 : 404, { ok: jobs.get(b)?.info.state });
          }
        }

        if (a === 'runs') {
          if (!b && method === 'GET') {
            const kind = url.searchParams.get('kind');
            if (!isKind(kind)) return send(res, 400, { error: 'kind=balance|sandbox|test|check|e2e' });
            return send(res, 200, await store.runs(kind));
          }
          if (isKind(b) && c && !d && method === 'GET') {
            const run = await store.readRun(b, c);
            return run ? send(res, 200, run) : send(res, 404, { error: 'No such run' });
          }
          if (isKind(b) && c && !d && method === 'DELETE') return send(res, (await store.deleteRun(b, c)) ? 200 : 404, { ok: true });
          if (b === 'balance' && c && d === 'pin' && method === 'POST') {
            const body = (await readBody(req)) as { label?: string };
            const path = await store.pin(c, body.label?.trim() || undefined);
            return path ? send(res, 200, { path }) : send(res, 404, { error: 'No such run' });
          }
        }

        if (a === 'refs' && method === 'GET') {
          if (!b) return send(res, 200, await store.refs());
          const ref = await store.readRef(b);
          return ref ? send(res, 200, ref) : send(res, 404, { error: 'No such ref' });
        }

        if (a === 'screens' && method === 'GET') {
          if (!b) {
            const run = url.searchParams.get('run') ?? 'latest';
            return send(res, 200, { run, files: await store.screens(run) });
          }
          const file = store.screenPath(b, c ?? '');
          if (!file || !existsSync(file)) return send(res, 404, { error: 'No such screenshot' });
          res.setHeader('Content-Type', 'image/png');
          res.setHeader('Cache-Control', b === 'latest' ? 'no-store' : 'max-age=3600');
          createReadStream(file).pipe(res);
          return;
        }

        send(res, 404, { error: 'Unknown endpoint' });
      };

      server.middlewares.use('/api', (req, res) => {
        const url = new URL(req.url ?? '/', 'http://localhost');
        route(req, res, url).catch((e: unknown) => {
          if (res.headersSent) return res.end();
          if (e instanceof JobError) return send(res, e.status, { error: e.message });
          if (e instanceof SyntaxError) return send(res, 400, { error: 'Bad JSON' });
          send(res, 500, { error: e instanceof Error ? e.message : String(e) });
        });
      });
    },
  };
}
