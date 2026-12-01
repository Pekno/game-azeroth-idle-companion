/**
 * The one module that writes an issue comment (docs/commands/pipeline.md, « What a comment carries »): a new comment or an edit of one
 * goes through here, so the body leaves with the link to the run (or job) that wrote it as its last line, and with nothing added
 * off a runner. A guard test fails on any other file that calls `gh` for a comment. Neither function throws: each caller keeps its
 * own failure handling.
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { commentBody, pickJob } from './lib.ts';

export interface CommentOptions {
  dry?: boolean;
  cwd?: string;
  env?: NodeJS.ProcessEnv;
}

export interface CommentResult {
  ok: boolean;
  /** The comment's URL (a new comment only), '' when unknown or on a dry run. */
  url: string;
  error: string;
}

/** A body goes to `gh` through a file: quotes, backticks and a leading slash survive every shell. */
function bodyFile(text: string): string {
  const file = join(mkdtempSync(join(tmpdir(), 'ga-pipe-')), 'body.md');
  writeFileSync(file, text);
  return file;
}

function run(args: readonly string[], o: CommentOptions): CommentResult {
  console.log(`$ gh ${args.join(' ')}`);
  if (o.dry) return { ok: true, url: '', error: '' };
  const r = spawnSync('gh', args, { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, ...(o.cwd ? { cwd: o.cwd } : {}), ...(o.env ? { env: o.env } : {}) });
  if (r.status !== 0) return { ok: false, url: '', error: r.stderr || r.stdout || String(r.error ?? '') };
  return { ok: true, url: r.stdout.trim().split(/\s+/).findLast((w) => w.startsWith('https://')) ?? '', error: '' };
}

/**
 * The job that is writing, looked up once per process when no workflow passed it (no workflow file carries it): the run's jobs,
 * the in-progress one on this runner. Any failure (no `actions: read`, no match, off a runner) sets nothing and says nothing:
 * the link is then the run's.
 */
let jobLooked = false;
function lookUpJob(env: NodeJS.ProcessEnv): void {
  if (jobLooked || env !== process.env || env.PIPELINE_JOB_ID || !env.GITHUB_RUN_ID || !env.GITHUB_REPOSITORY) return;
  jobLooked = true;
  try {
    const attempt = env.GITHUB_RUN_ATTEMPT || '1';
    const r = spawnSync('gh', ['api', `repos/${env.GITHUB_REPOSITORY}/actions/runs/${env.GITHUB_RUN_ID}/attempts/${attempt}/jobs?per_page=100`], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 20000 });
    if (r.status !== 0) return;
    const jobs = (JSON.parse(r.stdout) as { jobs?: unknown }).jobs;
    const id = Array.isArray(jobs) ? pickJob(jobs, env) : '';
    if (id) env.PIPELINE_JOB_ID = id;
  } catch {
    /* the run link stands */
  }
}

/** Posts a comment on an issue (or pull request) and returns its URL. */
export function postComment(issue: number, body: string, o: CommentOptions = {}): CommentResult {
  lookUpJob(o.env ?? process.env);
  return run(['issue', 'comment', String(issue), '--body-file', bodyFile(commentBody(body, o.env ?? process.env))], o);
}

/** Replaces a comment's body in place; its old run line is replaced by this run's. */
export function editComment(id: string, body: string, o: CommentOptions = {}): CommentResult {
  lookUpJob(o.env ?? process.env);
  return run(['api', '-X', 'PATCH', `repos/{owner}/{repo}/issues/comments/${id}`, '-F', `body=@${bodyFile(commentBody(body, o.env ?? process.env))}`, '--silent'], o);
}
