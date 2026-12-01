import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { attempt, capture, checksVerdict, currentBranch, fetchAssets, followNote, git, type PrCheck, run } from './lib.ts';
import { freeArgs, LAND_LOCK_REF, landLockDecision, landLockWaitLine, lockMessage, parseLockMessage, parseLsRemote, replaceArgs, takeArgs, type LandHolder } from './land-lock.ts';

/*
 * What a landing (land.ts) and a cut (release.ts) share: the writes to the remote and to GitHub that --dry-run prints instead,
 * the pull request and its checks, the pipeline's stop guard, the land lock, the squash-merge and the main checkout following it.
 * Both tools are one process each, so `createLanding` takes the tree they run in and whether it is a dry run, once.
 */

/** Prints `msg` on stderr and exits 1. */
export function fail(msg: string): never {
  console.error(msg);
  process.exit(1);
}

export function sleepMs(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

/** A pull request as `gh pr view` gives it. */
export interface Pr {
  number: number;
  title: string;
  body: string;
  headRefName: string;
  state: string;
  url: string;
}

export interface LandingContext {
  /** The tree the tool runs in (a worktree, or a runner's clone). */
  top: string;
  /** The main checkout, which follows `main` after a merge. */
  main: string;
  dry: boolean;
  /** An exit code that keeps the lock it holds (a cut's stale exit left the next process of the same release to go on from there); others free it. */
  keepLockOnExit?: number;
  /** What a message tells the person to run again after fixing the cause: `--land` for a cut, `--merge` for a landing. */
  rerun?: string;
}

/** What a lock ref of the remote says: its sha (null: no lock) and its holder (null: unreadable). Shared by the land lock and the import lock. */
export function readLockRef(ref: string, cwd: string): { sha: string | null; holder: LandHolder | null } {
  const sha = parseLsRemote(capture('git', ['ls-remote', 'origin', ref], { cwd }).out, ref);
  if (!sha) return { sha: null, holder: null };
  const fetched = capture('git', ['fetch', '--quiet', 'origin', ref], { cwd });
  if (fetched.code !== 0 || capture('git', ['rev-parse', 'FETCH_HEAD'], { cwd }).out !== sha) return { sha, holder: null };
  return { sha, holder: parseLockMessage(capture('git', ['log', '-1', '--format=%B', 'FETCH_HEAD'], { cwd }).out) };
}

export function createLanding(ctx: LandingContext) {
  const { top, main, dry } = ctx;
  const rerun = ctx.rerun ?? 'rerun --land';

  /** Every write to GitHub or to the remote goes through here, so --dry-run can print it instead. */
  function remote(cmd: 'git' | 'gh', args: readonly string[], cwd = top): string {
    const shown = `${cmd} ${args.map((a) => (/[\s"]/.test(a) ? JSON.stringify(a) : a)).join(' ')}`;
    if (dry) {
      console.log(`[dry-run] ${shown}`);
      return '';
    }
    console.log(`$ ${shown}`);
    const r = capture(cmd, args, { cwd });
    if (r.code !== 0) fail(`${shown} failed:\n${r.out}`);
    return r.out;
  }

  /** A read from GitHub (always run). */
  function ghRead(args: readonly string[]): string {
    const r = capture('gh', args, { cwd: top });
    if (r.code !== 0) fail(`gh ${args.join(' ')} failed:\n${r.out}`);
    return r.out;
  }

  /** The pull request of a branch. */
  function viewPr(branch: string): Pr {
    return JSON.parse(ghRead(['pr', 'view', branch, '--json', 'number,title,body,headRefName,state,url'])) as Pr;
  }

  /** Waits for the pull request's CI, then reads the checks themselves. */
  function waitChecks(pr: Pr): void {
    if (dry) {
      console.log(`[dry-run] gh pr checks ${pr.number} --watch`);
      return;
    }
    // A force-push restarts CI: its checks take a few seconds to show, and « none ran » reads as a failure below.
    for (let i = 0; i < 30; i++) {
      const seen = capture('gh', ['pr', 'checks', String(pr.number)], { cwd: top });
      if (!/no checks reported/i.test(seen.out)) break;
      sleepMs(10_000);
    }
    // The watch only waits: its exit code said « fine » of a cancelled job once (#44), so the checks themselves are read after it.
    run('gh', ['pr', 'checks', String(pr.number), '--watch'], { cwd: top });
    const read = spawnSync('gh', ['pr', 'checks', String(pr.number), '--json', 'name,bucket,link'], { cwd: top, encoding: 'utf8' });
    let checks: PrCheck[] | null = null;
    try {
      checks = JSON.parse(read.stdout || '') as PrCheck[];
    } catch {
      checks = null;
    }
    if (!checks) fail(`The PR's checks could not be read (gh pr checks ${pr.number} --json): ${(read.stderr ?? '').trim().slice(0, 300) || 'no answer'}. Nothing is merged; ${rerun}.`);
    const verdict = checksVerdict(checks);
    if (!verdict.ok) fail(`${verdict.lines.join('\n')}\nNothing is merged: fix it on the branch (or rerun the check), push, and ${rerun}.`);
    console.log(verdict.lines.join('\n'));
  }

  /** The pipeline's release stage (#85): a `/stop` posted while CI ran merges nothing. RELEASE_GUARD is a command that exits 3 once stopped. */
  function guardStop(): void {
    if (!process.env.RELEASE_GUARD || dry) return;
    const g = spawnSync(process.env.RELEASE_GUARD, { cwd: top, shell: true, encoding: 'utf8' });
    if (g.status === 3) fail('The owner stopped the release (`/stop`) while CI ran. Nothing is merged.');
    if (g.status !== 0) fail(`The release guard could not tell whether the owner stopped the release (exit ${g.status ?? 'none'}): ${(g.stderr ?? '').trim().slice(0, 300)}. Nothing is merged; ${rerun}.`);
  }

  /* ---------- the land lock (land-lock.ts) ---------- */

  /** The lock commit this process holds on the remote (its sha), or null. */
  let heldLandLock: string | null = null;

  function runUrl(): string {
    const { GITHUB_SERVER_URL: server, GITHUB_REPOSITORY: repo, GITHUB_RUN_ID: id } = process.env;
    return server && repo && id ? `${server}/${repo}/actions/runs/${id}` : '';
  }

  /** What the remote's lock says: its sha (null: no lock) and its holder (null: unreadable). */
  function readLandLock(): { sha: string | null; holder: LandHolder | null } {
    return readLockRef(LAND_LOCK_REF, top);
  }

  /** One release lands at a time: waits its turn (saying who holds it), takes the lock, or renews its own from an earlier process. */
  async function takeLandLock(branch: string): Promise<void> {
    const me: LandHolder = { branch, issue: process.env.PIPE_ISSUE ?? '', run: runUrl(), since: Date.now() };
    const give = Date.now() + 2 * 45 * 60_000;
    for (;;) {
      const { sha, holder } = readLandLock();
      const act = landLockDecision(sha, holder, me, Date.now());
      if (act.do === 'wait') {
        console.log(landLockWaitLine(act.holder, Date.now()));
        if (dry) return;
        if (Date.now() > give) fail(`The land lock stayed with another release for 90 min: look at refs/locks/release-land (git ls-remote origin), and ${rerun}.`);
        sleepMs(30_000);
        continue;
      }
      const commit = dry ? '<lock commit>' : git(['commit-tree', 'HEAD^{tree}', '-m', lockMessage({ ...me, since: Date.now() })], top);
      const args = act.do === 'take' ? takeArgs(commit) : replaceArgs(commit, sha!);
      if (dry) {
        console.log(`[dry-run] git ${args.join(' ')}`);
        return;
      }
      const r = capture('git', args, { cwd: top });
      if (r.code === 0) {
        heldLandLock = commit;
        console.log(act.do === 'take' ? 'land lock taken.' : act.do === 'renew' ? 'land lock renewed (this release already held it).' : `land lock taken over from ${act.holder?.branch ?? 'an unreadable holder'}, past its timeout.`);
        return;
      }
      console.log('land lock: someone else was first; looking again.');
      sleepMs(2_000);
    }
  }

  /** Frees the lock this process holds (a lease on its own commit: a lock taken over meanwhile is left alone). */
  function freeLandLock(): void {
    if (!heldLandLock) return;
    const args = freeArgs(heldLandLock);
    heldLandLock = null;
    const r = capture('git', args, { cwd: top });
    console.log(r.code === 0 ? 'land lock freed.' : `land lock not freed (${r.out.split(/\r?\n/)[0]}): it times out by itself.`);
  }
  // A failure or a stop frees it, but a stale exit keeps it: the next process of the same release goes on from there.
  process.on('exit', (code) => {
    if (heldLandLock && code !== ctx.keepLockOnExit) freeLandLock();
  });

  /** `--unlock`: frees the lock when this release's branch holds it (the stage's stop). */
  function unlock(branchArg: string | undefined): void {
    const branch = branchArg ?? currentBranch(top);
    const { sha, holder } = readLandLock();
    if (!sha) return console.log('No land lock.');
    if (holder?.branch !== branch) return console.log(`The land lock is not ${branch}'s${holder ? ` (${holder.branch} holds it)` : ''}: left alone.`);
    if (dry) return console.log(`[dry-run] git ${freeArgs(sha).join(' ')}`);
    heldLandLock = sha;
    freeLandLock();
  }

  /* ---------- the merge ---------- */

  /**
   * The squash-merge. The squash commit carries the whole PR description (the summary, the decisions, the issues it closes), through a
   * file: `--body-file`, as a long body would not fit a command line.
   */
  function mergePr(pr: Pr): void {
    const body = `${pr.body.replace(/\r\n/g, '\n').trim()}\n`;
    const bodyDir = mkdtempSync(join(tmpdir(), 'ga-merge-'));
    const bodyFile = join(bodyDir, 'body.md');
    writeFileSync(bodyFile, body);
    const mergeArgs = ['pr', 'merge', String(pr.number), '--squash', '--subject', pr.title, '--body-file', bodyFile, '--delete-branch'];
    if (dry) {
      console.log(`[dry-run] gh ${mergeArgs.map((a) => (/[\s"]/.test(a) ? JSON.stringify(a) : a)).join(' ')}\n[dry-run] with this body:\n${body}`);
      rmSync(bodyDir, { recursive: true, force: true });
    } else {
      console.log(`$ gh pr merge ${pr.number} --squash --delete-branch (body: ${body.length} characters)`);
      const r = capture('gh', mergeArgs, { cwd: top });
      rmSync(bodyDir, { recursive: true, force: true });
      if (r.code !== 0) {
        // gh may merge on GitHub and then fail on its local branch switch or delete.
        const state = (JSON.parse(ghRead(['pr', 'view', String(pr.number), '--json', 'state'])) as { state: string }).state;
        if (state !== 'MERGED') fail(`gh pr merge failed:\n${r.out}`);
        console.log(`merged on GitHub; gh said: ${r.out}`);
      }
    }
  }

  /** The main checkout follows the merge. */
  function followMain(): void {
    if (dry) console.log(`[dry-run] (in ${main}) git switch main && git pull --ff-only`);
    else {
      // The merge is what counts: a checkout that cannot follow (uncommitted changes the pull would overwrite) is said and skipped (#43).
      const followed = attempt(() => {
        if (currentBranch(main) !== 'main') git(['switch', 'main'], main);
        git(['pull', '--ff-only'], main);
      });
      const note = followNote(main, followed);
      if (note) console.log(note);
      else {
        // Git moved the tracked files only: the pictures follow the lock the new main names.
        if (!fetchAssets(main)) console.log('The client\'s pictures could not be fetched in the main checkout: npm run assets:fetch there.');
        console.log(`${main} is on main at ${git(['rev-parse', '--short', 'HEAD'], main)}`);
      }
    }
  }

  /** The `lane:*` labels of a pull request, made when the repository lacks them. */
  function ensureLaneLabels(lanes: readonly string[]): void {
    const existing = new Set((JSON.parse(ghRead(['label', 'list', '--json', 'name', '--limit', '200']) || '[]') as { name: string }[]).map((l) => l.name));
    for (const lane of lanes) {
      if (!existing.has(`lane:${lane}`)) remote('gh', ['label', 'create', `lane:${lane}`, '--description', `Touches the ${lane} lane`, '--color', '1d76db']);
    }
  }

  return { remote, ghRead, viewPr, waitChecks, guardStop, readLandLock, takeLandLock, freeLandLock, unlock, mergePr, followMain, ensureLaneLabels };
}
