/*
 * A worker thread of the balance runner (run.ts): builds the Ctx once from the args it is started with (loading the
 * content, ≈ 150 ms and ≈ 100 MB), then plays the units it is sent, one message each, and answers with the raw or the error.
 */
import { parentPort, workerData } from 'node:worker_threads';
import { loadContent } from '../lib/content.ts';
import { makeCtx, type Args } from './lib.ts';
import { runUnit } from './measures.ts';

/** What the runner sends: a unit of a measure. */
export interface UnitMessage {
  id: number;
  measure: string;
  key: string;
}

/** What it answers: the unit's raw and its ms, or the error's stack. */
export type UnitReply = { id: number; ms: number; raw: unknown } | { id: number; error: string };

const ctx = makeCtx(loadContent(), (workerData as { args: Args }).args);

parentPort!.on('message', (m: UnitMessage) => {
  const t = performance.now();
  try {
    const raw = runUnit(ctx, m.measure, m.key);
    parentPort!.postMessage({ id: m.id, ms: performance.now() - t, raw } satisfies UnitReply);
  } catch (e) {
    parentPort!.postMessage({ id: m.id, error: e instanceof Error ? (e.stack ?? e.message) : String(e) } satisfies UnitReply);
  }
});
