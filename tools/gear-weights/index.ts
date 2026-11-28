import { cpus } from 'node:os';
import { writeFileSync } from 'node:fs';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { loadContent } from '../lib/content.ts';
import { classRoles } from '../../src/sim/hero.ts';
import type { ClassId, Role } from '../../src/sim/types.ts';
import { representativeDoll } from './doll.ts';
import { weightsOfCell, type Cell } from './measure.ts';
import { renderTable } from './render.ts';

/*
 * npm run gear:weights [-- --seeds 60 --jobs 8 --levels 20,30,40,50,60 --only Mage:dps,Prêtre:heal --print]
 *
 * Measures, for each class in each role the game plays and each level bracket, what one more of each stat is worth, by simulation
 * (Pawn's recommended way): the class in a representative doll (doll.ts) fights a fixed target (measure.ts), then again with a little more of
 * ONE stat; the gain of the measure per point, over the spec's main stat's, is the weight. Writes src/sim/config/weights.ts (--print: to the
 * terminal only). Deterministic: the same code, the same world and the same options give the same table (the seeds are 1..n of the engine's
 * own Rng, the doll is a pure choice among the world's items, the work is split by cell and put back in order).
 */

const BRACKETS = [20, 30, 40, 50, 60];

export interface Job {
  cls: ClassId;
  role: Role;
  level: number;
  seeds: number;
}

/**
 * A spec's brackets share one unit, so the weights can be interpolated between them: the main stat most of its cells have, whatever a cell
 * used (see measure.ts), and a cell whose unit stat has a weight of its own is divided by it (a cell that sees none keeps its own).
 */
function unify(jobs: Job[], cells: Cell[]): void {
  const by = new Map<string, number[]>();
  jobs.forEach((j, i) => by.set(`${j.cls}:${j.role}`, [...(by.get(`${j.cls}:${j.role}`) ?? []), i]));
  for (const idx of by.values()) {
    const count = new Map<string, number>();
    for (const i of idx) count.set(cells[i].main, (count.get(cells[i].main) ?? 0) + 1);
    const unit = [...count].sort((a, b) => b[1] - a[1])[0][0] as Cell['main'];
    for (const i of idx) {
      const c = cells[i];
      const k = c.w[unit] ?? 0;
      if (c.main === unit || k < 0.1) continue;
      for (const key of Object.keys(c.w) as Array<keyof Cell['w']>) c.w[key] = c.w[key]! / k;
      c.main = unit;
    }
  }
}

function runJob(job: Job, content = loadContent()): Cell {
  const doll = representativeDoll(content, job.cls, job.role, job.level);
  return weightsOfCell(content, { cls: job.cls, role: job.role, level: job.level }, doll, job.seeds);
}

if (!isMainThread && workerData?.gearWeights) {
  const content = loadContent();
  parentPort!.on('message', (job: Job & { n: number }) => {
    parentPort!.postMessage({ n: job.n, cell: runJob(job, content) });
  });
} else if (process.argv[1]?.replace(/\\/g, '/').endsWith('tools/gear-weights/index.ts')) {
  const args = new Map<string, string>();
  const argv = process.argv.slice(2);
  for (let i = 0; i < argv.length; i++) if (argv[i].startsWith('--')) args.set(argv[i].slice(2), argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : '1');
  const seeds = Number(args.get('seeds') ?? 60);
  const levels = (args.get('levels') ?? BRACKETS.join(',')).split(',').map(Number);
  const only = args.get('only')?.split(',');
  const jobsN = Math.max(1, Number(args.get('jobs') ?? Math.max(1, cpus().length - 1)));
  const content = loadContent();
  const jobs: Job[] = [];
  for (const cls of Object.keys(content.classes) as ClassId[]) {
    if (!content.classes[cls].hero) continue;
    for (const role of classRoles(content, cls)) {
      if (only && !only.includes(`${cls}:${role}`)) continue;
      for (const level of levels) jobs.push({ cls, role, level, seeds });
    }
  }
  const t0 = Date.now();
  const cells: Cell[] = new Array(jobs.length);
  let next = 0;
  let done = 0;
  const pool: Worker[] = [];
  await new Promise<void>((resolve, reject) => {
    const n = Math.min(jobsN, jobs.length);
    if (n === 0) return resolve();
    for (let w = 0; w < n; w++) {
      const worker = new Worker(new URL(import.meta.url), { workerData: { gearWeights: true } });
      pool.push(worker);
      const feed = (): void => {
        if (next >= jobs.length) return void worker.terminate();
        const k = next++;
        worker.postMessage({ ...jobs[k], n: k });
      };
      worker.on('message', (m: { n: number; cell: Cell }) => {
        cells[m.n] = m.cell;
        done++;
        process.stderr.write(`\r${done}/${jobs.length} cells, ${Math.round((Date.now() - t0) / 1000)} s`);
        if (done === jobs.length) resolve();
        else feed();
      });
      worker.on('error', reject);
      feed();
    }
  });
  process.stderr.write('\n');
  const seconds = Math.round((Date.now() - t0) / 1000);
  unify(jobs, cells);
  const text = renderTable(jobs.map((j, i) => ({ job: j, cell: cells[i] })), { seeds, levels, seconds, jobs: jobsN });
  if (args.has('print') || only) console.log(text);
  else {
    writeFileSync(new URL('../../src/sim/config/weights.ts', import.meta.url), text);
    console.log(`Wrote src/sim/config/weights.ts: ${jobs.length} cells in ${seconds} s (${seeds} seeds, ${jobsN} workers).`);
  }
  process.exit(0);
}
