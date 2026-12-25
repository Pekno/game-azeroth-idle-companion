/*
 * The workshop's hand points API as a Vite plugin (dev server only: `apply: 'serve'`, so no build ever carries it):
 * GET /api/hand-points answers the table of src/render/hand-points.json as it is on disk, and POST {key, cast, staff, heal, shield}
 * replaces one race × gender's entry and writes the file. Vite would reload the page on that write: it is held back (the
 * tab already shows what it saved).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';
import type { HandTable } from '../../src/render/hand-points.ts';
import { formatTable, setEntry, TableError } from './table.ts';

const FILE = fileURLToPath(new URL('../../src/render/hand-points.json', import.meta.url));

class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function send(res: ServerResponse, status: number, body: unknown): void {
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

const readTable = (file: string): HandTable => JSON.parse(readFileSync(file, 'utf8')) as HandTable;

export function handPointsApi(file: string = FILE): Plugin {
  let holdUntil = 0;
  const norm = (f: string) => f.replace(/\\/g, '/').toLowerCase();
  return {
    name: 'hand-points-api',
    apply: 'serve',
    handleHotUpdate(ctx) {
      if (Date.now() < holdUntil && norm(ctx.file) === norm(file)) return [];
    },
    configureServer(server) {
      server.middlewares.use('/api/hand-points', (req, res) => {
        void (async () => {
          try {
            if (req.method === 'GET') return send(res, 200, { ok: true, table: readTable(file) });
            if (req.method !== 'POST') throw new HttpError(405, 'GET or POST');
            const body = await readBody(req);
            const table = setEntry(readTable(file), body.key, body);
            holdUntil = Date.now() + 5000;
            writeFileSync(file, formatTable(table));
            send(res, 200, { ok: true });
          } catch (e) {
            const status = e instanceof HttpError ? e.status : e instanceof TableError ? 400 : 500;
            send(res, status, { error: (e as Error).message });
          }
        })();
      });
    },
  };
}
