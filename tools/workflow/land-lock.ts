/*
 * The land lock (issue #156): one merge into `main` at a time, from « did main move since my gate? » through the squash-merge,
 * across GitHub's runners and a session's own machine. Every landing takes it, and so does a cut, which holds it until its tag is
 * fetched: a branch that catches up with main is then not overtaken again while it waits for CI.
 * (lock.ts is another lock: the machine's gate lock, a file.)
 *
 * The lock is a ref of the remote, `refs/locks/release-land`, pointing at a small commit that says who holds it (branch, issue, run
 * URL, time). A push to a ref outside `refs/heads/` and `refs/tags/` starts no workflow, so the job's own token may take it.
 *   take      push the commit with `--force-with-lease=<ref>:` (create only if absent)
 *   replace   the same push with a lease on the sha seen: the holder's own re-entry (a landing goes through several processes: the
 *             stage's `--merge`, `--catch-up`, `--merge` again) or a takeover of a lock older than the timeout (a crashed holder)
 *   free      `git push --delete` with a lease on the holder's own sha
 * Here are only the decisions and the texts, pure and unit-tested; landing.ts does the git calls.
 */

export const LAND_LOCK_REF = 'refs/locks/release-land';
/** The import lock (import-lock.ts): one import in flight at a time. Same mechanics, but no timeout takeover: an import can sit for days. */
export const IMPORT_LOCK_REF = 'refs/locks/import';
/**
 * The longest one holder's segment lasts (the lock taken or renewed at a merge, then a catch-up, its push and CI again, or the merge): a
 * lock older than this belongs to a holder that died. The stage's `--merge` waits longer (75 min: CI and this wait for the lock).
 */
export const LAND_LOCK_TTL_MS = 45 * 60_000;

/** Who holds the lock, as its commit says. */
export interface LandHolder {
  /** The feature branch being landed: what tells a holder's own later process from another release. */
  branch: string;
  /** The pipeline issue (empty for a session's hand release). */
  issue: string;
  /** The run's URL, when a GitHub job holds it. */
  run: string;
  /** When it was taken or last renewed (ms). */
  since: number;
}

/** The message of the lock's commit: a subject, then `key: value` lines. */
export function lockMessage(h: LandHolder, what = 'release land lock'): string {
  return `${what}:${h.branch}\n\nbranch: ${h.branch}\nissue: ${h.issue}\nrun: ${h.run}\nsince: ${new Date(h.since).toISOString()}\n`;
}

/** A lock commit's message as its holder, or null when it is not one (a foreign commit under that ref). */
export function parseLockMessage(message: string): LandHolder | null {
  const field = (k: string): string | null => new RegExp(`^${k}:[ \\t]*(.*)$`, 'm').exec(message)?.[1].trim() ?? null;
  const branch = field('branch');
  const since = Date.parse(field('since') ?? '');
  if (!branch || !Number.isFinite(since)) return null;
  return { branch, issue: field('issue') ?? '', run: field('run') ?? '', since };
}

/** The sha `git ls-remote origin <ref>` printed for the lock's ref, or null when the lock is not there. */
export function parseLsRemote(out: string, ref = LAND_LOCK_REF): string | null {
  for (const line of out.split(/\r?\n/)) {
    const m = /^([0-9a-f]{40})\s+(\S+)$/.exec(line.trim());
    if (m && m[2] === ref) return m[1];
  }
  return null;
}

/** What a release does with the lock it found. */
export type LandLockAction =
  /** Nobody holds it: create it (lease on « absent »). */
  | { do: 'take' }
  /** Another release holds it: wait, saying who. */
  | { do: 'wait'; holder: LandHolder | null }
  /** This release's own earlier process holds it: renew it, with a lease on the sha seen. */
  | { do: 'renew'; holder: LandHolder }
  /** A holder past the timeout (or a lock nobody can read): take it over, with a lease on the sha seen. */
  | { do: 'takeover'; holder: LandHolder | null };

/**
 * `sha` is what ls-remote returned (null: no lock), `holder` what its commit says (null: unreadable, or not fetched), `since` the
 * commit's own time when the message gave none. The branch is the release's identity.
 */
export function landLockDecision(sha: string | null, holder: LandHolder | null, me: { branch: string }, now: number, ttl = LAND_LOCK_TTL_MS): LandLockAction {
  if (!sha) return { do: 'take' };
  if (!holder) return { do: 'takeover', holder: null };
  if (holder.branch === me.branch) return { do: 'renew', holder };
  if (now - holder.since > ttl) return { do: 'takeover', holder };
  return { do: 'wait', holder };
}

/** The line a release prints while it waits: who holds the lock and since when. */
export function landLockWaitLine(holder: LandHolder | null, now: number): string {
  if (!holder) return 'land lock: waiting for a holder nobody can read (taken over after its timeout).';
  const min = Math.max(0, Math.round((now - holder.since) / 60_000));
  const who = [holder.issue ? `issue #${holder.issue.replace(/^#/, '')}` : '', holder.run ? `run ${holder.run}` : ''].filter(Boolean).join(', ');
  return `land lock: waiting for ${holder.branch}${who ? ` (${who})` : ''}, holding it for ${min} min. One release lands at a time.`;
}

/** The git arguments of each write, so --dry-run prints them and the tests pin them. `sha` is the lock commit to push. */
export function takeArgs(sha: string, ref = LAND_LOCK_REF): string[] {
  return ['push', 'origin', `${sha}:${ref}`, `--force-with-lease=${ref}:`];
}
export function replaceArgs(sha: string, seen: string, ref = LAND_LOCK_REF): string[] {
  return ['push', 'origin', `${sha}:${ref}`, `--force-with-lease=${ref}:${seen}`];
}
export function freeArgs(mine: string, ref = LAND_LOCK_REF): string[] {
  return ['push', 'origin', `--force-with-lease=${ref}:${mine}`, `:${ref}`];
}

/** What `import:lock take` does with the lock it found. No timeout: a holder is waited for, never taken over. */
export type ImportLockAction =
  | { do: 'take' }
  /** The same branch's own earlier take: renewed (a lease on the sha seen). */
  | { do: 'renew'; holder: LandHolder }
  /** Another branch (or a commit nobody can read) holds it: refused, saying who; `free --force` is the explicit override. */
  | { do: 'refuse'; holder: LandHolder | null };

export function importLockDecision(sha: string | null, holder: LandHolder | null, me: { branch: string }): ImportLockAction {
  if (!sha) return { do: 'take' };
  if (!holder) return { do: 'refuse', holder: null };
  return holder.branch === me.branch ? { do: 'renew', holder } : { do: 'refuse', holder };
}

/** What `import:lock status` and a refusal say: who holds the import lock and for how long. */
export function importLockLine(holder: LandHolder | null, now: number): string {
  if (!holder) return 'The import lock is held by a commit nobody can read: `npm run import:lock -- free --force` clears it.';
  const age = Math.max(0, now - holder.since);
  const days = Math.floor(age / 86_400_000);
  const hours = Math.floor((age % 86_400_000) / 3_600_000);
  return `The import lock is held by ${holder.branch} since ${new Date(holder.since).toISOString()} (${days ? `${days} d ` : ''}${hours} h). One import at a time: wait for it to land, or \`npm run import:lock -- free --force\` when it is abandoned.`;
}
