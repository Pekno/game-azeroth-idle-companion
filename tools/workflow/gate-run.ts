import { existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { baseCommits, compareToRefs, loadMainBefores, loadRefs, readSnapshot } from './compare.ts';
import { balanceParts, e2eParts, fanOut, type PartResult, resultLines, runParts, takeScreens, takeSnapshot, unitParts } from './fanout.ts';
import { ancestorsFor, capture, changelogTop, freePort, git, mainBeforeNotes, NODE_STEPS, readWorktreeInfo, run } from './lib.ts';
import { takeGateLock } from './lock.ts';
import type { Plan } from './scope.ts';

/*
 * The gate a change goes through once it sits on its base: check, the unit tests, the scoped e2e and balance blocks, and the
 * balance comparison. Extracted from integrate.ts so a landing (land.ts) runs the same gate on a feature branch: the caller owns
 * what a failure means (its own `step`, which prints and exits) and where the timings go.
 */

export interface GateOptions {
  /** The tree the gate runs in. */
  dir: string;
  /** What the change touches (`planFor`): the unit scope, the e2e specs, the balance blocks. */
  plan: Plan;
  /** The name the balance snapshot and the report's label take (`integrate`'s work name). */
  name: string;
  /** What the gate lock says this run is for. */
  lockLabel: string;
  /** `--no-lock`: run without waiting for the machine's gate lock. */
  noLock?: boolean;
  /** `--workers n`: the e2e's workers. */
  workers?: string;
  /** `--e2e`'s value, as asked (it only words the « none » line). */
  e2eFlag?: string;
  /** The changed paths (the « none » line says when the e2e was skipped over `src/`). */
  changed: readonly string[];
  /** Runs one labelled step and stops the caller on a non-zero code. */
  step: (label: string, fn: () => number) => void;
  /** Records a part's time in the caller's summary. */
  timing: (label: string, ms: number) => void;
}

/**
 * The gates of a change: check and every unit test, then the scope. On a PC, one heavy job at a time on the machine (lock.ts); in a
 * GitHub job, the long parts each on a runner of their own (fanout.ts, issue #46), which no lock of this machine has to order.
 */
export async function runGate(o: GateOptions): Promise<void> {
  const { dir, plan, name, step } = o;
  const node = (args: readonly string[], env?: Record<string, string>) => run(process.execPath, args, { cwd: dir, env });
  const remote = fanOut();
  if (!remote) takeGateLock(o.lockLabel, { cwd: dir, skip: o.noLock === true });
  step('check (tsc, both configs)', () => node(NODE_STEPS.checkApp) || node(NODE_STEPS.checkSim));
  const unitHere = (): void =>
    step(plan.unit === 'all' ? 'unit tests (vitest, all)' : `unit tests (vitest, ${plan.unit.length} files: docs-only change)`, () => {
      const code = node(NODE_STEPS.test(plan.unit === 'all' ? [] : plan.unit));
      if (code !== 0) console.error('Hint: a timeout while another worktree runs the e2e or a balance is a known cause (the machine is loaded): rerun on a quieter machine before looking for a bug.');
      return code;
    });
  // A docs-only change's few guard files take seconds: never worth a runner.
  if (!remote || plan.unit !== 'all') unitHere();

  if (plan.e2e === 'none') {
    console.log(`\ne2e: none (${o.e2eFlag === 'none' ? 'asked for' : 'the change touches no spec'}).`);
    if (o.e2eFlag === 'none' && o.changed.some((p) => /^(src|tests\/e2e)\//.test(p))) {
      console.log('!!! e2e SKIPPED by flag: only for a branch that cannot change what the game does (docs, notes). !!!');
    }
  }
  if (!plan.blocks.length) console.log('\nbalance: no block to run.');

  const snapshot = join(dir, 'local', 'workflow', `${name}-${git(['rev-parse', '--short=7', 'HEAD'], dir)}.json`);
  /** The balance run against the base's and the refs. Information: nothing here can fail the integration. */
  function compare(): void {
    try {
      // The base's own run first (npm run balance:main, once per version, issue #170), then the committed refs.
      const version = changelogTop(readFileSync(join(dir, 'src', 'ui', 'changelog.ts'), 'utf8')).version;
      const { base, commits } = baseCommits(dir);
      const { befores } = loadMainBefores(join(dir, 'local', 'workflow'), version, commits, plan.blocks);
      const text = compareToRefs(readSnapshot(snapshot), [...befores, ...loadRefs(join(dir, 'balance', 'refs'))]);
      console.log(`\nAgainst ${befores.length ? `the base's run (${befores.map((b) => b.name).join(', ')}), then ` : ''}the committed refs (snapshot: ${snapshot}):\n${text.join('\n')}`);
      // A base run that is missing, stale or legacy: the warning the plan printed, again under the comparison it weakens.
      const notes = mainBeforeNotes(existsSync(join(dir, 'local', 'workflow')) ? readdirSync(join(dir, 'local', 'workflow')) : [], (b) => ancestorsFor(commits, b), version, base, plan.blocks);
      if (notes.length) console.log(`\n${notes.join('\n')}`);
    } catch (e) {
      console.log(`\n(the comparison with the refs could not be made: ${(e as Error).message})`);
    }
  }
  if (plan.blocks.length) mkdirSync(join(dir, 'local', 'workflow'), { recursive: true });

  if (remote) {
    const parts = [...unitParts(plan.unit), ...e2eParts(plan.e2e), ...balanceParts(plan.blocks, `integrate ${name}`)];
    if (parts.length) {
      let results: PartResult[] = [];
      step(`the gates on ${parts.length} of GitHub's runners`, () => {
        try {
          results = runParts(parts, { cwd: dir, keep: join(dir, '.pipeline', 'gate-parts') });
        } catch (e) {
          console.error((e as Error).message);
          return 1;
        }
        console.log(`\n${resultLines(results).join('\n')}`);
        const shots = takeScreens(results, dir);
        if (shots) console.log(`\n${shots} screenshots of the e2e are in test-results/screens/.`);
        return results.every((r) => r.ok) ? 0 : 1;
      });
      for (const r of results) o.timing(`  ${r.part.id}`, r.seconds * 1000);
      if (plan.blocks.length) {
        if (takeSnapshot(results, plan.blocks, snapshot, dir)) compare();
        else console.log('\n(a balance part left no snapshot: nothing to compare)');
      }
    }
  } else {
    if (plan.e2e !== 'none') {
      const info = readWorktreeInfo(dir);
      const port = info?.e2ePort ?? (await freePort(4174));
      const files = plan.e2e === 'all' ? [] : plan.e2e.map((s) => `tests/e2e/${s}\\.spec\\.ts$`);
      step(plan.e2e === 'all' ? `e2e, full (port ${port})` : `e2e: ${plan.e2e.join(', ')} (port ${port})`, () => node([...NODE_STEPS.e2e, ...(o.workers ? [`--workers=${o.workers}`] : []), ...files], { E2E_PORT: String(port) }));
    }
    if (plan.blocks.length) {
      step(`balance: ${plan.blocks.join(', ')}`, () => {
        // The report's own text and its progress lines stay out of the way: the comparison below is what a session reads.
        const r = capture(process.execPath, ['tools/balance.ts', '--blocks', plan.blocks.join(','), '--json', snapshot, '--label', `integrate ${name}`], { cwd: dir });
        if (r.code !== 0) {
          console.error(r.out.split(/\r?\n/).filter((l) => !l.startsWith('::')).join('\n'));
          return r.code;
        }
        compare();
        return 0;
      });
    }
  }
  if (plan.heavySkipped.length) console.log(`\nnot run (heavy): ${plan.heavySkipped.join(', ')} — at release, or \`--blocks ${plan.heavySkipped.join(',')}\``);
}
