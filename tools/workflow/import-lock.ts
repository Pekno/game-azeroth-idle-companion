import { parseArgs } from 'node:util';
import { capture, currentBranch, git, upperDrive } from './lib.ts';
import { fail, readLockRef } from './landing.ts';
import { freeArgs, IMPORT_LOCK_REF, importLockDecision, importLockLine, lockMessage, replaceArgs, takeArgs, type LandHolder } from './land-lock.ts';

/*
 * npm run import:lock -- take|free|status [--branch <b>] [--force] [--dry-run]
 *
 * One import in flight at a time (the owner, 2026-12-01): an import rewrites world.json or the pictures' lock, which two branches
 * cannot both change. The lock is the land lock's mechanics (land-lock.ts) on another ref of origin, `refs/locks/import`: a small
 * commit naming the holder, taken with a push leased on « absent », freed with a delete leased on its own sha.
 * Unlike the land lock it has NO timeout takeover: an import can sit for days, so `status` says who holds it and since when,
 * and `free --force` is the explicit override. `land` refuses a branch that changes the imported files without holding it, and
 * frees it once that branch is merged.
 */

const USAGE = `Usage:
  npm run import:lock -- take [--branch <b>] [--dry-run]
  npm run import:lock -- free [--branch <b>] [--force] [--dry-run]
  npm run import:lock -- status`;

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { branch: { type: 'string' }, force: { type: 'boolean' }, 'dry-run': { type: 'boolean' }, help: { type: 'boolean', short: 'h' } },
});
if (values.help) {
  console.log(USAGE);
  process.exit(0);
}

const dry = values['dry-run'] === true;
const top = upperDrive(git(['rev-parse', '--show-toplevel']));
const branch = values.branch ?? currentBranch(top);
const [cmd] = positionals;

/** Runs a write to the remote, or prints it under --dry-run. */
function push(args: readonly string[]): void {
  if (dry) return console.log(`[dry-run] git ${args.join(' ')}`);
  const r = capture('git', args, { cwd: top });
  if (r.code !== 0) fail(`git ${args.join(' ')} failed:\n${r.out}`);
}

const { sha, holder } = readLockRef(IMPORT_LOCK_REF, top);

if (cmd === 'status') {
  console.log(sha ? importLockLine(holder, Date.now()) : 'No import lock: an import may start (npm run import:lock -- take).');
} else if (cmd === 'take') {
  const act = importLockDecision(sha, holder, { branch });
  if (act.do === 'refuse') fail(importLockLine(act.holder, Date.now()));
  const me: LandHolder = { branch, issue: process.env.PIPE_ISSUE ?? '', run: '', since: Date.now() };
  const commit = dry ? '<lock commit>' : git(['commit-tree', 'HEAD^{tree}', '-m', lockMessage(me, 'import lock')], top);
  push(act.do === 'take' ? takeArgs(commit, IMPORT_LOCK_REF) : replaceArgs(commit, sha!, IMPORT_LOCK_REF));
  console.log(act.do === 'take' ? `Import lock taken by ${branch}.` : `Import lock renewed (${branch} already held it).`);
} else if (cmd === 'free') {
  if (!sha) console.log('No import lock.');
  else if (holder?.branch !== branch && !values.force) {
    fail(`${importLockLine(holder, Date.now())}\nIt is not ${branch}'s: free it from its own branch (--branch <b>), or --force.`);
  } else {
    push(freeArgs(sha, IMPORT_LOCK_REF));
    console.log('Import lock freed.');
  }
} else {
  fail(USAGE);
}
