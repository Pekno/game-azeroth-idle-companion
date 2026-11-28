/*
 * What the runner stages share (docs/commands/pipeline.md): running programs without a shell, reading the issue, starting a persona
 * with `claude -p` and no way to GitHub, and handing over to `stage.ts finish`; a batch's members, the issue's worktree, the release
 * worktree and the merge agent (#282). Used by `qa.ts`, `gate.ts`, `release.ts` and `build.ts`, which run on a GitHub-hosted runner
 * (issue #46): each job starts from a fresh clone, so what a stage needs from the one before (a branch, a worktree) is restored from
 * `origin` here, and nothing is assumed to survive but what was pushed.
 */
import { spawnSync } from 'node:child_process';
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, resolve } from 'node:path';
import { fetchAssets } from '../workflow/lib.ts';
import { agentEnded, agentStarted } from './progress.ts';
import { batchLabel, batchLine, composeMergeBrief, featureOfMessage, foreignIssue, fragmentSubject, trustedComments, type IssueText, latestMarked, MERGER, type MergeSide, type Persona, TRACKER, verdictOf, workName } from './lib.ts';

export interface Ran {
  code: number;
  out: string;
  err: string;
}

/** Runs a program with its arguments as a list (no shell: nothing in an issue's text is ever parsed as a command). */
export function run(cmd: string, args: readonly string[], cwd: string, env: NodeJS.ProcessEnv = process.env, timeoutMin = 10): Ran {
  const r = spawnSync(cmd, args, { cwd, env, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: timeoutMin * 60_000 });
  return { code: r.status ?? 1, out: r.stdout ?? '', err: (r.stderr ?? '') + (r.error ? String(r.error) : '') };
}

/** npm is a `.cmd` on Windows, which only a shell runs; its arguments are fixed words and branch names the pipeline made, never an issue's text. */
export function npm(args: readonly string[], cwd: string, timeoutMin: number): Ran {
  const r = spawnSync(`npm ${args.join(' ')}`, { cwd, shell: true, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: timeoutMin * 60_000 });
  return { code: r.status ?? 1, out: r.stdout ?? '', err: (r.stderr ?? '') + (r.error ? String(r.error) : '') };
}

export function must(what: string, r: Ran): string {
  if (r.code !== 0) {
    console.error(`${what} failed:\n${r.out}\n${r.err}`);
    process.exit(1);
  }
  return r.out.trim();
}

/** The pipeline's own checkout: `PIPELINE_HOME` (the runner workflow sets it to the workspace), else the folder the script runs in. */
export const homeDir = (env: NodeJS.ProcessEnv = process.env, cwd: string = process.cwd()): string => env.PIPELINE_HOME || cwd;

/** Whether this runs in a GitHub Actions job (GitHub sets `GITHUB_ACTIONS`); a session testing a script by hand does not. */
export const hosted = (env: NodeJS.ProcessEnv = process.env): boolean => env.GITHUB_ACTIONS === 'true';

/**
 * The environment of what the workflow's own token may not do (open a pull request on the PC, whose gh login does it): on a hosted
 * runner it is the stage's own (its token is the job's, nothing else is there to use), on a PC the token is taken out so `gh` uses the login.
 */
export function ownEnv(env: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const own = { ...env };
  if (!hosted(env)) {
    delete own.GH_TOKEN;
    delete own.GITHUB_TOKEN;
  }
  delete own.PIPELINE_TOKEN;
  return own;
}

/**
 * The release token (`PIPELINE_TOKEN`, a secret), taken out of the environment at once: nothing the release stage runs afterwards
 * (the checks, the tests, the e2e, an agent) inherits it, only the calls that pass it on purpose (`releaseEnv`).
 */
export function takeReleaseToken(env: NodeJS.ProcessEnv = process.env): string | undefined {
  const token = env.PIPELINE_TOKEN?.trim() || undefined;
  delete env.PIPELINE_TOKEN;
  return token;
}

/**
 * The environment of the release's pushes and merge: the pull request it opens must start CI and its merge must start the tag
 * workflow, which the job's own token cannot do (GitHub starts no workflow from an event that token causes), so on a hosted runner
 * they run as the owner's token. Null when that token is missing (the stage stops before it does anything); on a PC, the gh login.
 */
export function releaseEnv(token: string | undefined, env: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv | null {
  if (!hosted(env)) return ownEnv(env);
  return token ? { ...env, GH_TOKEN: token, GITHUB_TOKEN: token } : null;
}

/**
 * A tool list for the platform the stage runs on: the builder, QA and the merge agent are handed a shell, which is PowerShell beside
 * Bash on the owner's Windows PC and Bash alone on a Linux runner, where a PowerShell entry names no tool. Entries like
 * `PowerShell(git push:*)` go with it.
 */
export function toolsFor(list: readonly string[], platform: string = process.platform): string[] {
  return platform === 'win32' ? [...list] : list.filter((t) => t !== 'PowerShell' && !t.startsWith('PowerShell('));
}

/** What a branch needs to be a local one: nothing (it is), a copy of origin's, or it exists nowhere. */
export type BranchPlan = 'have' | 'track' | 'none';

export function branchPlan(local: boolean, remote: boolean): BranchPlan {
  return local ? 'have' : remote ? 'track' : 'none';
}

/**
 * Has `branch` as a local branch: a hosted job's clone holds only the branch it was started on and `origin/*`, and the stages
 * work on `work/pipe-<n>` and `feat/<topic>` (what a stage before pushed). Returns what it found.
 */
export function restoreBranch(home: string, branch: string): BranchPlan {
  const has = (ref: string): boolean => run('git', ['rev-parse', '--verify', '--quiet', ref], home).code === 0;
  const plan = branchPlan(has(`refs/heads/${branch}`), has(`refs/remotes/origin/${branch}`));
  if (plan === 'track') must(`git branch ${branch}`, run('git', ['branch', '--no-track', branch, `origin/${branch}`], home));
  return plan;
}

/** The ref of a branch to read from (a diff, a log): the local branch when there is one, else origin's. */
export function readableRef(home: string, branch: string): string {
  return run('git', ['rev-parse', '--verify', '--quiet', `refs/heads/${branch}`], home).code === 0 ? branch : `origin/${branch}`;
}

export interface OpenedWork {
  path: string;
  /** `kept`: the worktree was there; `resumed`: made again around the work branch origin holds; `created`: the first run of the issue. */
  state: 'kept' | 'resumed' | 'created';
  error: string | null;
}

/**
 * The issue's worktree on `work/pipe-<n>` and the feature branch it was cut from, whether or not they exist here. On the PC they
 * persisted between two stage runs; on a hosted runner each run starts from nothing, so both come back from `origin` (the build
 * pushes the work after every run, QA pushes the feature). The feature that exists nowhere is made off `origin/main` and pushed
 * when `makeFeature` (the first build of a feature), else it is an error: nothing was built.
 */
export function openWork(home: string, issue: number, branch: string, makeFeature: boolean): OpenedWork {
  const path = worktreeOf(issue, home);
  if (existsSync(path)) return { path, state: 'kept', error: null };
  const work = workName(issue);
  if (restoreBranch(home, branch) === 'none') {
    if (!makeFeature) return { path, state: 'created', error: `the feature branch \`${branch}\` is nowhere (not local, not on origin): nothing was built for #${issue}.` };
    must('git branch', run('git', ['branch', '--no-track', branch, 'origin/main'], home));
    // The feature goes up, so the draft pull request can target it (its diff is then this issue's work alone). Said, never fatal.
    const up = run('git', ['push', 'origin', `${branch}:${branch}`], home);
    if (up.code !== 0) console.log(`The feature ${branch} was not pushed: ${up.err.trim().slice(0, 300)}`);
  }
  const resumed = restoreBranch(home, `work/${work}`) !== 'none';
  // Only the first build starts a work branch: any other stage that finds none has nothing to test, review or release.
  if (!resumed && !makeFeature) return { path, state: 'created', error: `\`work/${work}\` is nowhere (not local, not on origin): nothing was built for #${issue}.` };
  const made = npm(['run', 'worktree:new', '--', work, '--base', branch, ...(resumed ? ['--resume'] : [])], home, 15);
  if (made.code !== 0 || !existsSync(path)) return { path, state: resumed ? 'resumed' : 'created', error: `worktree:new failed:\n${made.out}\n${made.err}` };
  return { path, state: resumed ? 'resumed' : 'created', error: null };
}

/**
 * What a stage with no worktree reads in place of its `.worktree.json` (`featureBranch`): the feature branch the issue's work was cut
 * from, which the work branch's opening commit records (`fragmentMessage`). Null when the work is not there or predates the record.
 */
export function recordedWorktree(home: string, issue: number): string | null {
  const ref = readableRef(home, `work/${workName(issue)}`);
  const log = run('git', ['log', '--format=%B%x00', '--fixed-strings', '--grep', fragmentSubject(issue), `origin/main..${ref}`], home);
  if (log.code !== 0) return null;
  // Oldest first: the opening commit is the last one listed.
  const opening = log.out.split('\0').map((m) => m.trim()).filter(Boolean).at(-1);
  const feature = opening ? featureOfMessage(opening) : null;
  return feature ? JSON.stringify({ base: feature }) : null;
}

/** The stage's inputs, from the workflow's environment (an empty argument does not survive every shell). */
export function inputs(): { issue: number; round: string; qaRound: string; feedback: string } {
  const issue = Number(process.env.PIPE_ISSUE);
  if (!Number.isInteger(issue) || issue <= 0) {
    console.error('PIPE_ISSUE must hold the issue number.');
    process.exit(2);
  }
  return { issue, round: process.env.PIPE_ROUND || '0', qaRound: process.env.PIPE_QA_ROUND || '0', feedback: process.env.PIPE_FEEDBACK ?? '' };
}

interface GhComment {
  url: string;
  author: { login: string };
  body: string;
}

export function loadIssue(issue: number, cwd: string): { text: IssueText; labels: string[] } {
  const raw = JSON.parse(must('gh issue view', run('gh', ['issue', 'view', String(issue), '--json', 'title,body,labels,comments,author'], cwd))) as { title: string; body: string; labels: { name: string }[]; author?: { login: string }; comments: GhComment[] };
  // The owner's text and the pipeline's own, nobody else's (lib.ts trustedAuthor).
  const asked = process.env.GITHUB_REPOSITORY_OWNER ? null : run('gh', ['repo', 'view', '--json', 'owner', '-q', '.owner.login'], cwd);
  const owner = process.env.GITHUB_REPOSITORY_OWNER || (asked && asked.code === 0 ? asked.out.trim() : '');
  const foreign = foreignIssue(raw.author?.login, owner);
  if (foreign) throw new Error(`#${issue}: ${foreign}`);
  const labels = raw.labels.map((l) => l.name);
  return {
    labels,
    text: { number: issue, title: raw.title, body: raw.body, labels, comments: trustedComments(raw.comments.map((c) => ({ id: /(\d+)$/.exec(c.url)?.[1] ?? '', author: c.author.login, body: c.body })), owner) },
  };
}

/** « 📦 batch `topic`, member 2/3, its release on #n » for a member, or the batch's own line for its tracking issue; a failed read says only the batch. */
export function batchWhere(topic: string, issue: number, cwd: string): string {
  const r = run('gh', ['issue', 'list', '--state', 'open', '--label', batchLabel(topic), '--limit', '200', '--json', 'number,labels'], cwd);
  if (r.code !== 0) return batchLine(topic);
  const all = (JSON.parse(r.out) as { number: number; labels: { name: string }[] }[]).map((i) => ({ number: i.number, tracker: i.labels.some((l) => l.name === TRACKER) }));
  const members = all.filter((i) => !i.tracker).map((i) => i.number).sort((a, b) => a - b);
  const index = members.indexOf(issue);
  return index < 0 ? batchLine(topic, { total: members.length }) : batchLine(topic, { member: index + 1, total: members.length, tracker: all.find((i) => i.tracker)?.number });
}

/** The open issues of a batch, its tracking issue aside, oldest first, each with its labels. */
export function batchMembers(topic: string, cwd: string): { number: number; title: string; labels: string[] }[] {
  const raw = JSON.parse(must('gh issue list', run('gh', ['issue', 'list', '--state', 'open', '--label', batchLabel(topic), '--limit', '200', '--json', 'number,title,labels'], cwd))) as { number: number; title: string; labels: { name: string }[] }[];
  return raw
    .map((i) => ({ number: i.number, title: i.title, labels: i.labels.map((l) => l.name) }))
    .filter((i) => !i.labels.includes(TRACKER))
    .sort((a, b) => a.number - b.number);
}

/** An issue as the merge agent reads one side of a conflict: its title, its latest spec and plan. */
export function mergeSide(text: IssueText): MergeSide {
  const bodies = text.comments.map((c) => c.body);
  return { number: text.number, title: text.title, spec: latestMarked(bodies, 'spec'), plan: latestMarked(bodies, 'plan') };
}

/**
 * The release worktree `<checkout>-release-pipe-<n>` on the feature branch, made when missing, with junctions to the main checkout's
 * `node_modules` and `local` (nothing copied, nothing of local/ can be lost). The batch gate makes it, and its release reuses it.
 */
export function releaseWorktree(home: string, branch: string, issue: number): { path: string; error: string | null; detail?: Ran } {
  const main = dirname(must('git rev-parse', run('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], home)));
  const rel = resolve(main, '..', `${basename(main)}-release-${workName(issue)}`);
  if (!existsSync(rel)) {
    // A hosted job starts from a fresh clone: the feature branch is origin's (QA pushed it, and the batch gate its catch-up with main).
    restoreBranch(home, branch);
    const added = run('git', ['worktree', 'add', rel, branch], home);
    if (added.code !== 0) return { path: rel, error: `\`git worktree add\` of \`${branch}\` failed.`, detail: added };
    symlinkSync(join(main, 'node_modules'), join(rel, 'node_modules'), 'junction');
    symlinkSync(join(main, 'local'), join(rel, 'local'), 'junction');
    // Git checks out none of the client's pictures: they come from the private store (tools/assets).
    if (!fetchAssets(rel)) return { path: rel, error: 'The client\'s pictures could not be fetched into the release worktree (`npm run assets:fetch`).' };
  }
  mkdirSync(join(rel, '.pipeline'), { recursive: true });
  return { path: rel, error: null };
}

/** Whether a rebase is stopped in a checkout (a conflict it left for someone to resolve). */
export function rebaseStopped(cwd: string): boolean {
  const r = run('git', ['rev-parse', '--git-path', 'rebase-merge'], cwd);
  if (r.code !== 0) return false;
  const p = r.out.trim();
  const merge = isAbsolute(p) ? p : join(cwd, p);
  return existsSync(merge) || existsSync(merge.replace(/rebase-merge$/, 'rebase-apply'));
}

/** What the merge agent did: `pass` once the rebase is finished and the tree is clean, `question` for the owner, `fail` otherwise. */
export interface MergeResult {
  outcome: 'pass' | 'question' | 'fail';
  /** Its report (or why the pipeline stopped it), for the stage's hand-off. */
  report: string;
  /** What its run cost, for the hand-off: « sonnet, 23 turns, $0.41 ». */
  cost: string;
}

/**
 * The merge agent on a rebase stopped in `cwd` (#282): its brief (the conflicted files, both sides' issues, the owner's answer to an
 * earlier question), its run, then the checks no model makes. Anything but a finished rebase on a clean tree aborts the rebase,
 * so the checkout is left as it was before it, and a rerun starts over.
 */
export function resolveRebase(home: string, cwd: string, o: { branch: string; onto: string; ours: readonly MergeSide[]; theirs: readonly MergeSide[]; answer?: string }): MergeResult {
  const dir = join(cwd, '.pipeline');
  mkdirSync(dir, { recursive: true });
  const out = join(dir, 'merge.md');
  rmSync(out, { force: true });
  const files = run('git', ['diff', '--name-only', '--diff-filter=U'], cwd).out.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const theirsLog = run('git', ['log', '--oneline', '--no-decorate', '-n', '40', `ORIG_HEAD..${o.onto}`], cwd).out;
  writeFileSync(join(dir, 'brief.md'), composeMergeBrief({ worktree: cwd, branch: o.branch, onto: o.onto, files, ours: o.ours, theirs: o.theirs, theirsLog, answer: o.answer, outFile: out }));
  // `git rebase --continue` opens no editor for the agent's shell.
  process.env.GIT_EDITOR = 'true';
  const ran = claudeAgent(home, cwd, MERGER, SHELL_TOOLS, ['Bash(git rebase --abort:*)','PowerShell(git rebase --abort:*)', 'Bash(git rebase --skip:*)', 'PowerShell(git rebase --skip:*)'], true, 60);
  const cost = costLine(ran.out);
  const report = existsSync(out) ? readFileSync(out, 'utf8').trim() : '';
  const abort = (why: string, outcome: 'question' | 'fail'): MergeResult => {
    if (rebaseStopped(cwd)) run('git', ['rebase', '--abort'], cwd);
    return { outcome, report: `${report}\n\n**Stopped by the pipeline:** ${why} The rebase was aborted: the checkout is as it was before it.`.trim(), cost };
  };
  if (ran.error) return abort(ran.error, 'fail');
  const verdict = verdictOf(report);
  if (verdict === 'question') return abort('the merge agent asks the owner (above) before it resolves the conflict.', 'question');
  if (rebaseStopped(cwd)) return abort('the merge agent ended with the rebase still stopped.', 'fail');
  if (verdict !== 'pass') return abort('the merge agent wrote no `VERDICT: pass`.', 'fail');
  const dirty = run('git', ['status', '--porcelain'], cwd).out.trim();
  if (dirty) return abort(`the merge agent left the tree dirty:\n\n~~~~~\n${dirty.slice(0, 1500)}\n~~~~~\n`, 'fail');
  return { outcome: 'pass', report, cost };
}

/** A persona run's cost in a few words, from its JSON result. */
export function costLine(json: string): string {
  try {
    const r = JSON.parse(json) as { num_turns?: number; total_cost_usd?: number };
    return `${MERGER.model}, ${r.num_turns ?? '?'} turns, $${(r.total_cost_usd ?? 0).toFixed(2)}`;
  } catch {
    return `${MERGER.model}, no result`;
  }
}

/** The merge agent's report as a section of a stage's hand-off (one comment a stage run). */
export const mergeSection = (m: MergeResult): string => `\n\n## 🔀 The merge (${MERGER.title}, ${m.cost})\n\n${m.report.replace(/^VERDICT:.*\r?\n?/m, '').replace(/^SUMMARY:[ \t]*/m, '**In short:** ').trim()}\n`;

/** The issue's worktree: beside the main checkout and named after it, wherever the pipeline's code runs from. */
export function worktreeOf(issue: number, home: string): string {
  const main = dirname(must('git rev-parse', run('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], home)));
  return resolve(main, '..', `${basename(main)}-${workName(issue)}`);
}

/** The tools of a persona that edits and runs commands (the builder, the merge agent); `claudeAgent` drops PowerShell off Windows. */
export const SHELL_TOOLS = 'Read,Grep,Glob,Edit,Write,Bash,PowerShell,Skill';

export interface ClaudeRun {
  code: number;
  /** The run's JSON result (the `result` message of its stream). */
  out: string;
  error: string | null;
}

/**
 * Starts a persona in `cwd` on the brief `.pipeline/brief.md` there. Its definition is the pipeline's own (`home`'s agent file, handed
 * over as a file: `cwd` may be cut from an older main), the workflow's token is kept out of its environment, and `git push`, `gh` and
 * sub-agents are refused, with whatever else `deny` names. MCP servers are off and the user's own settings are not loaded.
 */
export function claudeAgent(home: string, cwd: string, p: Persona, tools: string, deny: readonly string[], edits: boolean, timeoutMin: number): ClaudeRun {
  // The run streams its messages to a file as it goes (the owner, 2026-11-28: « building for ages now, with no updates »): the stage's
  // heartbeat (progress.ts) reads its turns and last actions from it into the status comment. The result is its last message.
  const file = readFileSync(join(home, '.claude', 'agents', `${p.agent}.md`), 'utf8').replaceAll('\r\n', '\n');
  const front = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(file);
  if (!front) return { code: 1, out: '', error: `.claude/agents/${p.agent}.md has no frontmatter.` };
  const agents = join(cwd, '.pipeline', 'agents.json');
  writeFileSync(agents, JSON.stringify({ [p.agent]: { description: /^description:[ \t]*(.*)$/m.exec(front[1])?.[1] ?? p.title, prompt: front[2].trim(), model: p.model } }));
  // The persona gets the subscription's login (CLAUDE_CODE_OAUTH_TOKEN on a runner) and no token to GitHub: the git credential helper
  // the workflow sets reads GH_TOKEN, so without it a push is refused whatever the persona tries.
  const env = { ...process.env };
  delete env.GH_TOKEN;
  delete env.GITHUB_TOKEN;
  delete env.PIPELINE_TOKEN;
  const stream = join(cwd, '.pipeline', `${p.agent}-stream.jsonl`);
  mkdirSync(dirname(stream), { recursive: true });
  const issue = Number(process.env.PIPE_PROGRESS_ISSUE);
  const fd = openSync(stream, 'w');
  if (issue > 0) agentStarted(issue, p.title, stream);
  const args = [
      '-p',
      'Read the file .pipeline/brief.md in this folder and do what it says.',
      '--agents',
      agents,
      '--agent',
      p.agent,
      '--model',
      p.model,
      '--max-turns',
      String(p.turns),
      '--output-format',
      'stream-json',
      '--verbose',
      '--strict-mcp-config',
      '--setting-sources',
      'project,local',
      ...(edits ? ['--permission-mode', 'acceptEdits'] : []),
      '--allowedTools',
      toolsFor(tools.split(',')).join(','),
      '--disallowedTools',
      ...toolsFor(['Bash(git push:*)', 'PowerShell(git push:*)', 'Bash(gh:*)', 'PowerShell(gh:*)', 'Agent', ...deny]),
    ];
  const s = spawnSync('claude', args, { cwd, env, stdio: ['ignore', fd, 'pipe'], encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: timeoutMin * 60_000 });
  closeSync(fd);
  if (issue > 0) agentEnded(issue);
  const r: Ran = { code: s.status ?? 1, out: resultOf(existsSync(stream) ? readFileSync(stream, 'utf8') : ''), err: (s.stderr ?? '') + (s.error ? String(s.error) : '') };
  let result: { is_error?: boolean; subtype?: string; result?: string } = {};
  try {
    result = JSON.parse(r.out) as typeof result;
  } catch {
    // No result message: the run died before it; the exit code says so.
  }
  console.log(`The ${p.title} ended: exit ${r.code}, ${result.subtype ?? 'no result'}.`);
  const failed = r.code !== 0 || result.is_error;
  return { code: r.code, out: r.out, error: failed ? `the ${p.title}'s run ended in an error (${result.subtype ?? `exit ${r.code}`}): ${(result.result ?? r.err).slice(0, 400)}` : null };
}

/** A `stream-json` run's result: its last `result` message, as `--output-format json` printed it; '' when it has none. */
export function resultOf(stream: string): string {
  for (const line of stream.split(/\r?\n/).reverse()) {
    if (!line.startsWith('{')) continue;
    try {
      if ((JSON.parse(line) as { type?: string }).type === 'result') return line;
    } catch {
      // a line cut short
    }
  }
  return '';
}

/** Hands over to `stage.ts finish` (the hand-off on the issue, the ledger, the next stage) and ends with its exit code. */
export function stageFinish(home: string, args: readonly string[]): never {
  const r = spawnSync(process.execPath, ['tools/pipeline/stage.ts', 'finish', ...args], { cwd: home, stdio: 'inherit' });
  process.exit(r.status ?? 1);
}
