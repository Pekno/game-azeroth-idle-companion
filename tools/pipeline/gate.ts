/*
 * The batch gate (#282, docs/commands/pipeline.md « Batches »): the `qa` stage on a batch's tracking issue, run by `qa.ts` once every
 * member is approved. Each member's own gates ran no balance block; this runs them once for the whole batch:
 *   1. the release worktree on `feat/<topic>` (`releaseWorktree`, which the batch's release reuses), caught up with `origin/main`;
 *      a conflict goes to the merge agent;
 *   2. every balance block the batch's paths call for (`planFor`, the climb included, the heavy ones listed as not run), under the
 *      gate lock that `tools/balance.ts` takes, compared with main's own run of the version (`npm run balance:main`), then the refs;
 *      in a GitHub job, the blocks main has no run of are measured on `origin/main` in the same run, side by side, and kept as its base;
 *   3. QA reads that against each member's own report, and writes the Measured table and a verdict; with no block to run, the
 *      pipeline writes a pass itself and no model runs;
 *   4. `stage.ts finish` on the tracking issue: the owner's turn (`/go` releases the batch), or blocked for him.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { baseCommits, compareToRefs, loadMainBefores, loadRefs, readSnapshot } from '../workflow/compare.ts';
import { balanceParts, fanOut, resultLines, resultsOf, runSides, takeSnapshot, type Side } from '../workflow/fanout.ts';
import { ancestorsFor, changelogTop, mainBeforeName, mainBeforeNotes, mainBeforeSets } from '../workflow/lib.ts';
import { planFor } from '../workflow/scope.ts';
import { at, begin, settle, stopped } from './progress.ts';
import { answerOf, batchLine, batchOf, composeBatchGateBrief, type IssueText, latestMarked, type MemberText, ownerWords, type Persona, tail, verdictOf } from './lib.ts';
import { batchMembers, claudeAgent, loadIssue, type MergeResult, mergeSection, mergeSide, must, readableRef, rebaseStopped, releaseWorktree, resolveRebase, restoreBranch, run, stageFinish } from './pc.ts';

/**
 * The paths a member's own work changed: its work branch from the commit that opens it (« The fragment of #n's work », which
 * `build.ts` makes first) to its head. The feature's earlier commits sit below that one once the work is rebased on it.
 */
export function ownPaths(home: string, issue: number): string[] {
  // A member's work is on a runner only as origin's copy (QA pushed it).
  const work = readableRef(home, `work/pipe-${issue}`);
  const first = run('git', ['log', '--format=%H', '--fixed-strings', '--grep', `The fragment of #${issue}'s work`, `origin/main..${work}`], home).out.trim().split(/\r?\n/).filter(Boolean).at(-1);
  const from = first ? `${first}^` : `origin/main...${work}`;
  const r = run('git', first ? ['diff', '--name-only', from, work] : ['diff', '--name-only', from], home);
  return r.code === 0 ? r.out.split(/\r?\n/).map((p) => p.trim()).filter(Boolean) : [];
}

export function runBatchGate(home: string, issue: number, text: IssueText, labels: readonly string[], persona: Persona, rounds: readonly string[], feedback: string): never {
  const topic = batchOf(labels);
  if (!topic) throw new Error(`#${issue} is a tracking issue with no batch:<topic> label.`);
  const branch = `feat/${topic}`;
  const outDir = join(home, '.pipeline');
  mkdirSync(outDir, { recursive: true });
  const handoff = join(outDir, `gate-${issue}.md`);
  const execution = join(outDir, `gate-${issue}.json`);
  rmSync(handoff, { force: true });
  rmSync(execution, { force: true });
  const finish = (outcome: 'pass' | 'fail' | 'blocked'): never => stageFinish(home, ['--issue', String(issue), '--stage', 'qa', '--out', handoff, '--execution', execution, '--outcome', outcome, ...rounds]);
  const members = batchMembers(topic, home);
  // The status comment shows these as they go (#287).
  begin(
    issue,
    'qa',
    [
      { key: 'gate-catch-up', label: 'the batch caught up with `origin/main`' },
      { key: 'gate-balance', label: 'balance blocks the whole batch calls for, once' },
      { key: 'gate-qa', label: "QA reads them against each member's report" },
    ],
    batchLine(topic, { total: members.length }),
    { mirror: true },
  );
  const stop = (why: string, detail = ''): never => {
    stopped(issue, why);
    writeFileSync(handoff, `VERDICT: changes\nSUMMARY: The batch gate stopped: ${why}\n\n**The batch gate stopped:** ${why}${detail ? `\n\n~~~~~\n${tail(detail, 4000)}\n~~~~~` : ''}\n\n\`/go\` reruns it.\n`);
    return finish('blocked');
  };

  // 1. The release worktree on the feature, holding origin/main.
  must('git fetch', run('git', ['fetch', 'origin'], home));
  // The feature is origin's copy on a runner (every member's QA pushed its integration there).
  if (restoreBranch(home, branch) === 'none') stop(`the batch's branch \`${branch}\` does not exist (not local, not on origin): no member was integrated yet.`);
  const wt = releaseWorktree(home, branch, issue);
  if (wt.error) stop(wt.error, wt.detail ? `${wt.detail.out}\n${wt.detail.err}` : '');
  const rel = wt.path;
  let merged: MergeResult | null = null;
  if (run('git', ['merge-base', '--is-ancestor', 'origin/main', 'HEAD'], rel).code !== 0) {
    const rebased = run('git', ['rebase', 'origin/main'], rel);
    if (rebased.code !== 0) {
      if (!rebaseStopped(rel)) stop('the rebase on `origin/main` failed before any conflict.', `${rebased.out}\n${rebased.err}`);
      const answer = answerOf(text.comments, feedback);
      merged = resolveRebase(home, rel, { branch, onto: 'origin/main', ours: members.map((m) => mergeSide(loadIssue(m.number, home).text)), theirs: [], answer });
      if (merged.outcome !== 'pass') {
        stopped(issue, 'the batch does not rebase cleanly on `origin/main` and the merge agent did not resolve it');
        writeFileSync(handoff, `VERDICT: ${merged.outcome === 'question' ? 'question' : 'changes'}\nSUMMARY: The batch does not rebase cleanly on \`origin/main\`, and the merge agent did not resolve it.${mergeSection(merged)}\n\`/go\` reruns the gate (its merge agent starts over), or catch the branch up by hand in \`${rel}\` (the catch-up skill), then \`/go\`.\n`);
        finish('blocked');
      }
    }
    // The caught-up feature goes up, a conflict's resolution with it: the release is another job on another machine, and would
    // otherwise rebase again (and ask the merge agent again). A lease on what origin holds, which this branch was cut from.
    const up = run('git', ['push', '--force-with-lease', 'origin', `${branch}:${branch}`], rel);
    if (up.code !== 0) stop(`the batch's branch \`${branch}\`, caught up with \`origin/main\`, could not be pushed.`, `${up.out}\n${up.err}`);
  }

  // 2. The blocks the whole batch calls for, once.
  at(issue, 1);
  const changed = must('git diff', run('git', ['diff', '--name-only', 'origin/main...HEAD'], rel)).split(/\r?\n/).filter((p) => p.trim() !== '');
  const plan = planFor(changed, {}, (s) => existsSync(join(rel, 'tests', 'e2e', `${s}.spec.ts`)));
  const notRun = plan.heavySkipped.length > 0 ? `\nNot run (heavy): ${plan.heavySkipped.join(', ')}.` : '';
  if (plan.blocks.length === 0) {
    writeFileSync(handoff, `VERDICT: pass\nSUMMARY: Nothing the batch changed calls for a balance block (${changed.length} paths), so no simulation ran and no model was asked.\n\n## Measured\nNo block to run.${notRun}${merged ? mergeSection(merged) : ''}\n`);
    settle(issue);
    finish('pass');
  }
  const sha = must('git rev-parse', run('git', ['rev-parse', '--short=7', 'HEAD'], rel));
  const snapshot = join(rel, 'local', 'workflow', `batch-${topic}-${sha}.json`);
  mkdirSync(join(rel, 'local', 'workflow'), { recursive: true });
  console.log(`The batch gate: ${plan.blocks.join(', ')} on ${branch} (${changed.length} paths).`);
  // In a GitHub job the blocks go to runners of their own (the climb on one, the light ones on others: fanout.ts, #46); on a PC, here.
  let balance: { code: number; out: string; err: string };
  let baseNote = '';
  if (fanOut()) {
    try {
      // The base: the caught-up batch is on origin/main's version, so main's own run of these blocks is its « before ». A job's
      // local/workflow/ comes from a cache that loses it (#54, 2026-11-29: the first batch gate had no run of main at all, and
      // compared the climb with a ref six versions old and the light blocks with one fifty versions old). Whatever is missing is
      // measured here, on origin/main, beside the batch's own blocks: it costs runners, not time. A base that fails is only missing.
      const version = changelogTop(readFileSync(join(rel, 'src', 'ui', 'changelog.ts'), 'utf8')).version;
      const baseDir = join(rel, 'local', 'workflow');
      const { commits } = baseCommits(rel);
      const sets = mainBeforeSets(existsSync(baseDir) ? readdirSync(baseDir) : [], (b) => ancestorsFor(commits, b), version, plan.blocks);
      const mainSha = run('git', ['rev-parse', 'origin/main'], rel).out.trim();
      const head = must('git rev-parse', run('git', ['rev-parse', 'HEAD'], rel));
      const sides: Side[] = [{ name: 'batch', sha: head, parts: balanceParts(plan.blocks, `batch ${topic}`) }];
      if (sets.length > 0 && mainSha !== '') sides.push({ name: 'main', sha: mainSha, parts: balanceParts(sets.flat(), `main v${version}`) });
      at(issue, 1, `balance blocks: ${plan.blocks.join(', ')}${sides.length > 1 ? `; and on \`main\`, which had no run of them: ${sets.flat().join(', ')}` : ''}`);
      const results = runSides(sides, { cwd: rel, keep: join(rel, '.pipeline', 'gate-parts'), timeoutMin: 120 });
      const lines = resultLines(results).join('\n');
      console.log(lines);
      const mine = resultsOf(results, 'batch');
      const ok = mine.length > 0 && mine.every((r) => r.ok) && takeSnapshot(mine, plan.blocks, snapshot, rel);
      if (sides.length > 1) {
        const theirs = resultsOf(results, 'main');
        const kept: string[] = [];
        const lost: string[] = [];
        for (const set of sets) {
          const of = theirs.filter((r) => r.part.args.every((b) => set.includes(b)));
          const name = mainBeforeName(version, mainSha, set);
          if (of.length > 0 && of.every((r) => r.ok) && takeSnapshot(of, set, join(baseDir, name))) kept.push(name);
          else lost.push(set.join(', '));
        }
        baseNote = [
          kept.length > 0 ? `Main had no run of ${sets.flat().join(', ')} for v${version}: measured in this run on origin/main (${mainSha.slice(0, 7)}), same seeds, and kept as ${kept.join(', ')}.` : '',
          lost.length > 0 ? `Main's run of ${lost.join('; ')} failed: no base for ${lost.length === 1 ? 'it' : 'them'}.` : '',
        ].filter(Boolean).join('\n');
        console.log(baseNote);
      }
      balance = { code: ok ? 0 : 1, out: `${lines}\n\n${mine.map((r) => `--- ${r.part.id} ---\n${r.log}`).join('\n\n')}`, err: '' };
    } catch (e) {
      balance = { code: 1, out: '', err: (e as Error).message };
    }
  } else {
    at(issue, 1, `balance blocks: ${plan.blocks.join(', ')}`);
    balance = run(process.execPath, ['tools/balance.ts', '--blocks', plan.blocks.join(','), '--json', snapshot, '--label', `batch ${topic}`], rel, process.env, 120);
  }
  if (balance.code !== 0) stop(`the balance run (${plan.blocks.join(', ')}) failed.`, `${balance.out}\n${balance.err}`);
  let comparison: string;
  try {
    const version = changelogTop(readFileSync(join(rel, 'src', 'ui', 'changelog.ts'), 'utf8')).version;
    const { base, commits } = baseCommits(rel);
    const { befores } = loadMainBefores(join(rel, 'local', 'workflow'), version, commits, plan.blocks);
    const lines = compareToRefs(readSnapshot(snapshot), [...befores, ...loadRefs(join(rel, 'balance', 'refs'))]);
    const baseDir = join(rel, 'local', 'workflow');
    const missing = mainBeforeNotes(existsSync(baseDir) ? readdirSync(baseDir) : [], (b) => ancestorsFor(commits, b), version, base, plan.blocks);
    comparison = [`Against ${befores.length ? `main's own run of v${version} (${befores.map((b) => b.name).join(', ')}), then ` : ''}the committed refs (snapshot: ${snapshot}):`, ...lines, ...(missing.length ? ['', ...missing] : []), ...(baseNote ? ['', baseNote] : [])].join('\n');
  } catch (e) {
    comparison = `(the comparison could not be made: ${(e as Error).message})`;
  }
  const gatesLog = join(rel, '.pipeline', 'gates.log');
  writeFileSync(gatesLog, `# The batch gate of ${topic}\n\nBlocks run: ${plan.blocks.join(', ')}.${notRun}\nWhy: ${plan.reasons.join('; ')}\n\n## The comparison\n\n${comparison}\n\n## The balance run's own output\n\n${tail(balance.out.split(/\r?\n/).filter((l) => !l.startsWith('::')).join('\n'), 60_000)}\n`);

  // 3. QA reads it against each member's own report.
  at(issue, 2);
  const texts: MemberText[] = members.map((m) => {
    const t = loadIssue(m.number, home).text;
    const paths = ownPaths(home, m.number);
    return { number: m.number, title: m.title, qa: latestMarked(t.comments.map((c) => c.body), 'qa'), paths };
  });
  const brief = join(rel, '.pipeline', 'brief.md');
  writeFileSync(brief, composeBatchGateBrief(text, topic, texts, rel, gatesLog, handoff, ownerWords(text, process.env.GITHUB_REPOSITORY_OWNER ?? '')));
  const head = must('git rev-parse', run('git', ['rev-parse', 'HEAD'], rel));
  const ran = claudeAgent(home, rel, persona, 'Read,Grep,Glob,Write,Bash,PowerShell,Skill', [], false, 40);
  writeFileSync(execution, ran.out);
  const moved = must('git rev-parse', run('git', ['rev-parse', 'HEAD'], rel)) !== head || run('git', ['status', '--porcelain'], rel).out.trim() !== '';
  const problem = ran.error ?? (moved ? 'QA changed the release worktree, which it must not: look at it by hand.' : !existsSync(handoff) ? 'QA wrote no report.' : null);
  if (problem) {
    stopped(issue, problem);
    writeFileSync(handoff, `${existsSync(handoff) ? readFileSync(handoff, 'utf8').trim() : ''}\n\n**Stopped by the pipeline:** ${problem}\n`.trimStart());
    finish('blocked');
  }
  let report = readFileSync(handoff, 'utf8');
  if (merged) {
    report += mergeSection(merged);
    writeFileSync(handoff, report);
  }

  // 4. The owner's turn, or blocked for him.
  const verdict = verdictOf(report);
  settle(issue);
  return finish(verdict === 'pass' ? 'pass' : verdict === 'blocked' ? 'blocked' : 'fail');
}
