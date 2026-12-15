/*
 * `node tools/pipeline/cut.ts`: the « Cut a version » workflow's script (.github/workflows/pipeline-cut.yml), started by the owner. A
 * cut makes ONE version from every fragment the landings left on main (docs/commands/workflow.md); no issue carries it, so its report
 * is the job summary. Inputs, as « true » / « false »: CUT_MAJOR, CUT_LAUNCH, CUT_DRY_RUN, CUT_NO_BALANCE. The job's token does every
 * write but two: the pull request's push and the merge run as the owner's `PIPELINE_TOKEN` (an event the job's token causes starts no
 * CI and no tag), which the script takes out of its environment first and gives only to those calls:
 *   1. `npm run release` (stage 1, the job's token): the next version, the branch `release/vX.Y.Z` and the draft entry; « nothing to cut »
 *      ends the run green;
 *   2. the release editor writes the entry in French and the English title (no token, no shell);
 *   3. `release --finish --title …` (the job's token): the full gate, the full balance report as information, the commit;
 *   4. `release --finish --push` (the owner's token): the branch, the milestone, the pull request;
 *   5. `release --land` (the owner's token): CI, the land lock, the squash-merge, the tag, the carried issues' milestone.
 * A rerun resumes from what GitHub holds (`cutResume`): an open pull request goes straight to step 5, a pushed branch with none to step 4,
 * a merged one is over. With CUT_DRY_RUN every `release` call gets `--dry-run`, the editor does not run and nothing is written anywhere.
 */
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { carriedIssues, foldNotes, parseVersionSubject } from '../workflow/lib.ts';
import { cutArgs, cutDraftFacts, cutResume, cutSummary, flag, foldedFromDiff, landedSection, nothingToCut, tail } from './lib.ts';
import { homeDir, hosted, must, ownEnv, type Ran, releaseEnv, run, runLive, runReleaseEditor, takeReleaseToken } from './pc.ts';

// First thing: the owner's token leaves the environment, so nothing started below (the gate, the editor) inherits it.
const ownerToken = takeReleaseToken();
const home = homeDir();
const dry = flag(process.env.CUT_DRY_RUN);
const noBalance = flag(process.env.CUT_NO_BALANCE);
const args = { major: flag(process.env.CUT_MAJOR), launch: flag(process.env.CUT_LAUNCH), dry };
const own = ownEnv();
const pushEnv = releaseEnv(ownerToken);

const lines: string[] = [];
let branch: string | null = null;
const summaryFile = process.env.GITHUB_STEP_SUMMARY || join(home, '.pipeline', 'cut-summary.md');

/** The job summary, written once at the end whatever happened. The log shows it too. */
function report(failed: string | null, title = 'Cut a version'): never {
  const text = cutSummary({ title, lines, failed, branch, dry });
  mkdirSync(join(home, '.pipeline'), { recursive: true });
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(summaryFile, text);
  else writeFileSync(summaryFile, text);
  console.log(`\n${text}`);
  return process.exit(failed ? 1 : 0);
}
const stop = (why: string, r?: Ran): never => {
  if (r) console.log(`~~~~~\n${tail(`${r.out}\n${r.err}`, 3000)}\n~~~~~`);
  return report(why);
};

if (!pushEnv) stop('the repository secret `PIPELINE_TOKEN` is not set (a fine-grained personal token of the owner: contents, pull requests, issues and actions, read and write). A pull request or a merge made by the job\'s own token starts no CI and no tag, so a cut does not start without it. Nothing was done.');

/** The release tool, its arguments as a list. */
const tool = (a: readonly string[], timeoutMin: number, env: NodeJS.ProcessEnv = own): Ran => runLive(`release ${a.filter((x) => x.startsWith('--')).join(' ') || '(the draft)'}`, process.execPath, ['tools/workflow/release.ts', ...a, ...(dry && !a.includes('--dry-run') ? ['--dry-run'] : [])], home, env, timeoutMin);
const git = (a: readonly string[]): Ran => run('git', a, home);
/** What a dry run's call printed, kept for the summary (a dry run's later calls may refuse: the draft was never written). */
const printed = (what: string, r: Ran): void => {
  lines.push(what);
  if (dry) lines.push(...tail(`${r.out}\n${r.err}`, 1500).split(/\r?\n/).filter(Boolean).map((l) => `    ${l}`));
};

git(['fetch', 'origin', '--tags']);
const heads = must('git ls-remote', git(['ls-remote', '--heads', 'origin', 'refs/heads/release/v*']));
const branches = heads.split(/\r?\n/).map((l) => /\trefs\/heads\/(release\/v\S+)\s*$/.exec(l)?.[1]).filter((b): b is string => typeof b === 'string');
const existing = branches[0] ?? null;
const prOf = (b: string): { number: number; state: 'OPEN' | 'MERGED' | 'CLOSED'; title: string; body: string; url: string } | null => {
  const r = run('gh', ['pr', 'list', '--head', b, '--state', 'all', '--json', 'number,state,title,body,url', '--limit', '1'], home, own);
  if (r.code !== 0) return null;
  return (JSON.parse(r.out) as { number: number; state: 'OPEN' | 'MERGED' | 'CLOSED'; title: string; body: string; url: string }[])[0] ?? null;
};
const existingPr = existing ? prOf(existing) : null;
const resume = cutResume({ branches, pr: existingPr });
if (existing) {
  branch = existing;
  lines.push(`\`${existing}\` is on origin: ${resume === 'done' ? `its pull request #${existingPr?.number} is merged, the cut is over (the branch is stale: \`git push origin --delete ${existing}\`)` : resume === 'land' ? `its pull request #${existingPr?.number} is open: resuming at the landing` : 'it has no open pull request: resuming at the push'}.`);
}
if (resume === 'done') report(null, 'Cut a version: nothing to resume');

let version = '';
let title = '';
if (resume === 'start') {
  // 1. The draft: from origin/main's head (stage 1 refuses anything else).
  const first = tool(cutArgs(args), 10);
  if (first.code !== 0) {
    if (nothingToCut(`${first.out}\n${first.err}`)) {
      lines.push('Nothing to cut: main holds no fragment with a line for the player (landings with no player line wait for one).');
      report(null, 'Cut a version: nothing to cut');
    }
    stop('`npm run release` refused (stage 1).', first);
  }
  const facts = cutDraftFacts(first.out);
  if (!facts) stop('`npm run release` printed no branch: its output could not be read.', first);
  version = facts!.version;
  branch = facts!.branch;
  lines.push(`Version **v${version}**, branch \`${branch}\`.`, `Folded (${facts!.folded.length}): ${facts!.folded.map((f) => `\`${f}\``).join(', ') || 'none'}.`, `Carried issues: ${facts!.carried}.`);
  if (dry) printed('Stage 1 (dry run):', first);

  // 2. The editor: the entry for the player, in French, and the English title. Not in a dry run (it writes files).
  if (dry) lines.push('The release editor does not run in a dry run.');
  else {
    const edited = runReleaseEditor(home, home);
    if (edited.error) stop(`the release editor failed: ${edited.error}`);
    title = edited.title;
    lines.push(`Entry and title written by the release editor: « ${title} ».`);
  }

  // 3. The full gate and the commit, with the job's token: the tests and the e2e run code of the branch.
  const finished = tool(['--finish', '--title', dry ? '<title>' : title, ...(noBalance ? ['--no-balance'] : [])], hosted() ? 240 : 90);
  if (!dry && finished.code !== 0) stop('`release --finish` failed: its gate went red, or the commit did. Nothing is pushed.', finished);
  printed(dry ? 'Stage 2 (dry run):' : noBalance ? 'The full gate passed; the full balance report was skipped (`no_balance`).' : 'The full gate passed (check, every unit test, the full e2e) and the full balance report ran as information.', finished);
} else if (existing) {
  // A rerun: the branch comes back from origin (a fresh clone has only main).
  const have = git(['rev-parse', '--verify', '--quiet', `refs/heads/${existing}`]).code === 0;
  must('git switch', git(have ? ['switch', existing] : ['switch', '-c', existing, '--track', `origin/${existing}`]));
  version = /^release\/v(\d+\.\d+\.\d+)$/.exec(existing)?.[1] ?? '';
  const subject = parseVersionSubject(must('git log', git(['log', '-1', '--format=%s'])));
  title = existingPr ? (parseVersionSubject(existingPr.title)?.title ?? '') : (subject?.title ?? '');
  if (!title) stop(`\`${existing}\` has no commit « vX.Y.Z: <title> » to resume from: drop it (\`git push origin --delete ${existing}\`) and run the workflow again.`);
}

// 4. The branch and its pull request, as the owner. A rerun on a fresh clone has no state of the first run: it is rebuilt from the branch.
if (resume !== 'land') {
  if (resume === 'push') {
    const base = must('git merge-base', git(['merge-base', 'HEAD', 'origin/main']));
    const folded = foldedFromDiff(must('git diff', git(['diff', '--no-renames', '--name-status', `${base}..HEAD`, '--', 'release/next'])));
    const fragments = folded.map((name) => ({ name, changelog: '', notes: git(['show', `${base}:release/next/${name}/notes.md`]).out, hasVault: false }));
    const gitDir = must('git rev-parse', git(['rev-parse', '--path-format=absolute', '--git-dir']));
    if (!dry) {
      writeFileSync(join(gitDir, 'ga-release.json'), `${JSON.stringify({ branch: existing, version, bump: 'minor', folded, carried: carriedIssues(fragments), title })}\n`);
      writeFileSync(join(gitDir, 'ga-release-notes.json'), `${JSON.stringify(foldNotes(fragments))}\n`);
    }
    lines.push(`State rebuilt from the branch: ${folded.length} folded fragment${folded.length === 1 ? '' : 's'} (the balance comparison of the first run is lost).`);
  }
  const pushed = tool(['--finish', '--title', title || '<title>', '--push'], 10, pushEnv!);
  if (!dry && pushed.code !== 0) stop('`release --finish --push` failed: the push or the pull request did. Rerun the workflow to resume here.', pushed);
  printed(dry ? 'Push and pull request (dry run):' : `Pull request opened: \`v${version}: ${title}\`.`, pushed);
  // CI takes a few seconds to report its check on a new pull request, and `--land` reads « none ran » as a failure: wait for it.
  if (!dry) {
    for (let i = 0; i < 30; i++) {
      const checks = run('gh', ['pr', 'checks', branch!], home, own);
      if (!/no checks reported/i.test(`${checks.out}${checks.err}`)) break;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10_000);
    }
  }
}

// 5. CI, the land lock, the merge and the tag, as the owner. No guard: a cut has no issue to stop it from (the workflow's own cancel does).
// CI plus a wait for the land lock, which a landing may hold for up to its TTL before it is taken over.
const landed = tool(['--land', branch!], 90, pushEnv!);
const after = dry ? null : prOf(branch!);
if (!dry && after?.state !== 'MERGED') {
  if (landed.code === 11) stop('the catch-up with `origin/main` stopped on a rebase conflict (the changelog or a fragment): resolve it by hand on the branch, then run the workflow again.', landed);
  stop('`release --land` failed: CI went red, or another version was tagged first, or main moved too far. Nothing is merged: rerun the workflow once the cause is fixed.', landed);
}
printed(dry ? 'Stage 3 (dry run):' : `Landed: ${after!.url} (pull request #${after!.number}), the tag is made by the tag workflow.`, landed);
if (after && !dry) {
  const during = landedSection(after.body);
  if (during) lines.push(during.replace(/\r?\n/g, ' ').trim());
  if (landed.code !== 0) lines.push(`\`release --land\` exited ${landed.code} after the merge (the main checkout, the tag wait or a milestone: look at its log).`);
}
report(null, `Cut a version${version ? ` v${version}` : ''}`);
