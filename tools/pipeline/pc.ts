/*
 * What the PC's stages share (docs/commands/pipeline.md): running programs without a shell, reading the issue, starting a persona
 * with `claude -p` and no way to GitHub, and handing over to `stage.ts finish`; a batch's members, the release worktree and the merge
 * agent (#282). Used by `qa.ts`, `gate.ts`, `release.ts` and `build.ts`.
 */
import { spawnSync } from 'node:child_process';
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, resolve } from 'node:path';
import { fetchAssets } from '../workflow/lib.ts';
import { agentEnded, agentStarted } from './progress.ts';
import { batchLabel, batchLine, composeMergeBrief, foreignIssue, trustedComments, type IssueText, latestMarked, MERGER, type MergeSide, type Persona, TRACKER, verdictOf, workName } from './lib.ts';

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

/** The stage's inputs, from the workflow's environment (PowerShell drops an empty argument). */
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
  const ran = claudeAgent(home, cwd, MERGER, 'Read,Grep,Glob,Edit,Write,Bash,PowerShell,Skill', ['Bash(git rebase --abort:*)', 'PowerShell(git rebase --abort:*)', 'Bash(git rebase --skip:*)', 'PowerShell(git rebase --skip:*)'], true, 60);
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
  const env = { ...process.env };
  delete env.GH_TOKEN;
  delete env.GITHUB_TOKEN;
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
      tools,
      '--disallowedTools',
      'Bash(git push:*)',
      'PowerShell(git push:*)',
      'Bash(gh:*)',
      'PowerShell(gh:*)',
      'Agent',
      ...deny,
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
