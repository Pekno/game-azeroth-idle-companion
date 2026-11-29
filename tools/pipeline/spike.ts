/*
 * `node tools/pipeline/spike.ts` (PIPE_ISSUE, PIPE_FEEDBACK: the id of the comment that asked it): one spike (`spikes.ts`), on a
 * GitHub-hosted runner. docs/commands/pipeline.md, « Spikes ».
 *   1. the question, from the ask comment; the spike's branch `spike/<issue>-<k>` cut from the issue's work when it has one, else its
 *      feature, else main, in a worktree of its own with the pictures;
 *   2. the spiker (`claude -p --agent spiker`), time-boxed, which builds the least that answers and leaves screenshots and a report;
 *      a balance measure it asks for (`measure.ts`) runs on the runners, then the spiker again with the numbers;
 *   3. its commits and screenshots pushed to the spike's branch (the issue shows them from there), never anywhere else;
 *   4. `stage.ts spiked`: the report on the issue, the ledger's row, and the one who asked goes on.
 * A failure anywhere still ends in `spiked`, with the reason as an inconclusive report: the one who asked is never left waiting.
 */
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fanOut } from '../workflow/fanout.ts';
import { fetchAssets, junction } from '../workflow/lib.ts';
import { knownBlocks, MEASURE_FILE, MEASURED_FILE, parseMeasure, runMeasure } from './measure.ts';
import { claudeAgent, homeDir, loadIssue, readableRef, run, SHELL_TOOLS } from './pc.ts';
import { activeStage, branchOf, mark, workName } from './lib.ts';
import { at, begin, settle } from './progress.ts';
import { composeSpikeBrief, MAX_SHOT_BYTES, MAX_SHOTS, MOCK_MINUTES, parseAsk, SHOTS_DIR, SPIKE_AGAIN_MINUTES, SPIKE_MINUTES, SPIKE_WORK, spikeBranch, SPIKER } from './spikes.ts';

const issue = Number(process.env.PIPE_ISSUE ?? '');
const askId = process.env.PIPE_FEEDBACK ?? '';
if (!Number.isInteger(issue) || issue <= 0 || !/^\d+$/.test(askId)) {
  console.error('spike: PIPE_ISSUE and PIPE_FEEDBACK (the ask comment\'s id) are required.');
  process.exit(2);
}
const home = homeDir();
const git = (args: readonly string[], cwd = home) => run('git', args, cwd);

/** The report and the hand-back, whatever happened: `stage.ts spiked` posts it and moves on. */
function spiked(report: string, o: { branch?: string; shots?: readonly string[]; execution?: string } = {}): never {
  const out = join(home, '.pipeline', `spike-${issue}.md`);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, report);
  const args = ['tools/pipeline/stage.ts', 'spiked', '--issue', String(issue), '--feedback', askId, '--out', out];
  if (o.branch) args.push('--branch', o.branch);
  if (o.shots?.length) args.push('--shots', o.shots.join(','));
  if (o.execution && existsSync(o.execution)) args.push('--execution', o.execution);
  const r = spawnSync(process.execPath, args, { cwd: home, stdio: 'inherit' });
  process.exit(r.status ?? 1);
}

function failed(why: string, detail = ''): never {
  return spiked(`ANSWER: inconclusive\nCONFIDENCE: low\nSUMMARY: The spike could not run: ${why.replace(/\s+/g, ' ').slice(0, 160)}.\n\n**Stopped by the pipeline:** ${why}.${detail.trim() ? `\n\n~~~~~\n${detail.trim().slice(-1500)}\n~~~~~` : ''}\n`);
}

// 1. The question and the branch.
const { text, labels } = loadIssue(issue, home);
const askComment = text.comments.find((c) => c.id === askId);
const ask = askComment ? parseAsk(askComment.body) : null;
if (!ask) failed(`the comment ${askId} is no spike's question`);
const stage = activeStage(labels) ?? 'plan';
const mock = ask.by === 'refine';
begin(issue, stage, [
  { key: 'worktree', label: `${mock ? 'mock' : `spike ${ask.k}`}: branch and worktree` },
  { key: 'spiker', label: mock ? 'the window drawn, before and after' : 'spiker at work' },
  { key: 'push', label: `${mock ? 'pictures' : 'evidence'} pushed to the spike's branch` },
]);
const branch = spikeBranch(issue, ask.k);
if (git(['fetch', 'origin']).code !== 0) failed('`git fetch` failed');
const planComment = text.comments.findLast((c) => c.body.trimStart().startsWith(mark('plan')));
const work = readableRef(home, `work/${workName(issue)}`);
const feature = branchOf(planComment?.body ?? null, issue, labels);
// A mock comes before any build: a work branch left by an earlier, stopped one is not the window as it is (#53's was), so a mock
// starts from the feature or main.
const onWork = !mock && git(['rev-parse', '--verify', '--quiet', work]).code === 0;
const base = onWork ? work : git(['rev-parse', '--verify', '--quiet', `refs/remotes/origin/${feature}`]).code === 0 ? `origin/${feature}` : 'origin/main';
const mainCheckout = dirname(git(['rev-parse', '--path-format=absolute', '--git-common-dir']).out.trim());
const worktree = resolve(mainCheckout, '..', `${basename(mainCheckout)}-${branch.replace('/', '-')}`);
const added = git(['worktree', 'add', '-B', branch, worktree, base]);
if (added.code !== 0) failed(`the worktree of \`${branch}\` could not be made off \`${base}\``, added.err);
for (const link of ['node_modules', 'local']) if (existsSync(join(home, link)) && !existsSync(join(worktree, link))) junction(join(home, link), join(worktree, link));
if (!fetchAssets(worktree)) failed('the client\'s pictures could not be fetched into the spike\'s worktree');
const scratch = join(worktree, SPIKE_WORK);
const shotsAt = join(scratch, 'shots');
mkdirSync(shotsAt, { recursive: true });
const report = join(scratch, 'report.md');
const execution = join(scratch, 'execution.json');
console.log(`Spike ${ask.k} on ${branch}, off ${base}: ${ask.question.slice(0, 120)}`);

// 2. The spiker, time-boxed; a measure it asks for, then the spiker once more with the numbers.
at(issue, 1);
const brief = join(worktree, '.pipeline', 'brief.md');
const job = { worktree, base, outFile: `${SPIKE_WORK}/report.md`, shots: `${SPIKE_WORK}/shots` };
writeFileSync(brief, composeSpikeBrief(text, ask, job));
const runs: string[] = [];
let ran = claudeAgent(home, worktree, SPIKER, SHELL_TOOLS, [], true, mock ? MOCK_MINUTES : SPIKE_MINUTES);
runs.push(ran.out);
const request = join(worktree, '.pipeline', MEASURE_FILE);
if (!mock && !ran.error && existsSync(request)) {
  const known = knownBlocks(worktree);
  const parsed = known ? parseMeasure(readFileSync(request, 'utf8'), known) : { request: null, error: 'the balance script could not list its blocks' };
  const measured = !parsed.request ? `# Not measured\n\n${parsed.error}\n` : !fanOut() ? '# Not measured\n\nMeasures run on GitHub\'s runners only.\n' : runMeasure(worktree, parsed.request, base, 1, false).report;
  writeFileSync(join(worktree, '.pipeline', MEASURED_FILE), measured);
  writeFileSync(brief, composeSpikeBrief(text, ask, { ...job, measured }));
  at(issue, 1, 'spiker again, with the measure');
  ran = claudeAgent(home, worktree, SPIKER, SHELL_TOOLS, [], true, SPIKE_AGAIN_MINUTES);
  runs.push(ran.out);
}
writeFileSync(execution, runs.at(-1) ?? '');

// 3. The evidence on the spike's branch: its commits, and the screenshots (the largest and the extra ones left out, and said so).
at(issue, 2);
const notes: string[] = [];
if (ran.error) notes.push(`the spiker's run ended in an error (${ran.error.slice(0, 200)}): what it left is below`);
const pngs = existsSync(shotsAt) ? readdirSync(shotsAt).filter((f) => f.toLowerCase().endsWith('.png')).sort() : [];
const kept = pngs.filter((f) => statSync(join(shotsAt, f)).size <= MAX_SHOT_BYTES).slice(0, MAX_SHOTS);
if (pngs.length > kept.length) notes.push(`${pngs.length - kept.length} screenshot(s) left out (more than ${MAX_SHOTS}, or over ${MAX_SHOT_BYTES / 1024 / 1024} MB)`);
mkdirSync(join(worktree, SHOTS_DIR), { recursive: true });
for (const f of kept) copyFileSync(join(shotsAt, f), join(worktree, SHOTS_DIR, f));
git(['add', '-A'], worktree);
if (git(['diff', '--cached', '--quiet'], worktree).code !== 0) git(['commit', '-m', `Spike ${ask.k} of #${issue}: its evidence`], worktree);
const pushed = git(['push', '--force', '-u', 'origin', branch], worktree);
if (pushed.code !== 0) notes.push(`the spike's branch could not be pushed (\`git push\`: ${pushed.err.trim().slice(0, 200)}): its screenshots are not shown`);
const content = existsSync(report) ? readFileSync(report, 'utf8') : 'ANSWER: inconclusive\nCONFIDENCE: low\nSUMMARY: The spiker wrote no report.\n';
settle(issue);
spiked(notes.length ? `${content.trim()}\n\n**The pipeline:** ${notes.join('; ')}.\n` : content, { branch, shots: pushed.code === 0 ? kept.map((f) => `${SHOTS_DIR}/${f}`) : [], execution });
