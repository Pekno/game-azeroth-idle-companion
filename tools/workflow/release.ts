import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { parseArgs } from 'node:util';
import { normalizeVersion } from '../../src/version.ts';
import {
  type Bump,
  bumpFromVersion,
  bumpOf,
  capture,
  changelogEntry,
  changelogTop,
  closedIssues,
  currentBranch,
  FRAGMENT_ROOT,
  foldFragments,
  foldNotes,
  fragmentProblems,
  freePort,
  git,
  gitOk,
  insertChangelogDraft,
  isClean,
  lanesOf,
  mainCheckout,
  NODE_STEPS,
  nextVersion,
  parseVersionSubject,
  prBody,
  pruneEmptyDirs,
  rebaseInProgress,
  renumberEntry,
  renumberRerunsE2e,
  renumberSubject,
  type NoteSection,
  readFragments,
  readWorktreeInfo,
  run,
  secs,
  TITLE_MARKER,
  upperDrive,
  fetchAssets,
  checksVerdict,
  type PrCheck,
  attempt,
  followNote,
} from './lib.ts';
import { e2eParts, fanOut, resultLines, runParts, unitParts } from './fanout.ts';
import { freeArgs, LAND_LOCK_REF, landLockDecision, landLockWaitLine, lockMessage, parseLockMessage, parseLsRemote, replaceArgs, takeArgs, type LandHolder } from './land-lock.ts';
import { takeGateLock } from './lock.ts';
import { RELEASE_REBASE_EXIT, RELEASE_STALE_EXIT, touchesGame } from '../pipeline/lib.ts';
import { scopeOf } from './scope.ts';

/*
 * A release is a finished feature: the feature branch feat/<topic> becomes one pull request into main, squash-merged as
 * `vX.Y.Z: <English title>`, which the tag workflow (.github/workflows/tag.yml) tags.
 * The version is the bump of the highest of the changelog's top entry and the version tags (the legacy `vNN` is `v0.NN.0`):
 * a fix (Z + 1) when every player line of the fragments is under « Corrections », a minor (Y + 1) otherwise, a major (X + 1)
 * only with `--major`, the owner's call, never inferred.
 *
 *   npm run release -- feat/<topic> [--major] [--dry-run]
 *                                                    1. the version and a draft changelog entry (to rewrite for the player)
 *   npm run release -- --finish --title "<English title>" [--push] [--skip-e2e] [--dry-run]
 *                                                    2. the full local gate (check, ALL the unit tests, the FULL e2e: the only
 *                                                      place the whole e2e runs, CI has none), the fragments folded away, the
 *                                                      `vX.Y.Z: <English title>` commit (the changelog keeps the French title);
 *                                                      with --push: the branch, the milestone, the labels and the PR
 *   npm run release -- --land [feat/<topic>]         3. wait for CI, take the land lock, renumber a stale version in place, squash-merge,
 *                                                      main fast-forwarded, the tag, the milestone
 *   npm run release -- --renumber [--push]           what --land does by itself on a stale version, in two halves for the pipeline's stage
 *                                                      (the local half with the job's token, the push with the owner's); --land
 *                                                      --stale-exit exits 10 instead of renumbering, the lock kept; --unlock frees it
 *
 * --dry-run prints what would be written, committed or sent to GitHub and does none of it.
 */

const USAGE = `Usage:
  npm run release -- feat/<topic> [--major] [--dry-run]
  npm run release -- --finish --title "<English title>" [--push] [--skip-e2e] [--dry-run]
  npm run release -- --land [feat/<topic>] [--stale-exit] [--dry-run]
  npm run release -- --renumber [feat/<topic>] [--push] [--dry-run]
  npm run release -- --unlock [feat/<topic>] [--dry-run]`;

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    finish: { type: 'boolean' },
    land: { type: 'boolean' },
    renumber: { type: 'boolean' },
    unlock: { type: 'boolean' },
    'stale-exit': { type: 'boolean' },
    major: { type: 'boolean' },
    push: { type: 'boolean' },
    title: { type: 'string' },
    'skip-e2e': { type: 'boolean' },
    workers: { type: 'string' },
    'no-lock': { type: 'boolean' },
    'dry-run': { type: 'boolean' },
    help: { type: 'boolean', short: 'h' },
  },
});
const dry = values['dry-run'] === true;

function fail(msg: string): never {
  console.error(msg);
  process.exit(1);
}
if (values.help) {
  console.log(USAGE);
  process.exit(0);
}

const top = upperDrive(git(['rev-parse', '--show-toplevel']));
const main = mainCheckout(top);
const CHANGELOG_PATH = join(top, 'src', 'ui', 'changelog.ts');
const stateFile = (name: string) => upperDrive(git(['rev-parse', '--path-format=absolute', '--git-path', name], top));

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

function writeFile(path: string, text: string): void {
  if (dry) console.log(`[dry-run] write ${path}`);
  else writeFileSync(path, text);
}

interface State {
  branch: string;
  /** The version this release takes (`X.Y.Z`); '' when it takes none (nothing a player sees: the owner, 2026-11-21, « versions are for game changes only »). */
  version: string;
  /** How the version moved from the highest one (`--major` is the owner's, the rest follows the fragments' lines). */
  bump?: Bump;
  /** The English title of the version (PR title, squash subject, tag message), given to the first --finish. */
  title?: string;
}
function readState(): State {
  try {
    const raw = JSON.parse(readFileSync(stateFile('ga-release.json'), 'utf8')) as Omit<State, 'version'> & { version: string | number };
    // A state written before v0.177.0 holds the vNN number (0: no version).
    return { ...raw, version: typeof raw.version === 'number' ? (raw.version > 0 ? (normalizeVersion(raw.version) ?? '') : '') : raw.version };
  } catch {
    return fail('No release in progress: run `npm run release -- feat/<topic>` first.');
  }
}

/** The next version, from the two places it lives (the changelog's top given by the caller) and the bump the release takes. */
function versionNow(changelogTopVersion: string, bump: Bump): ReturnType<typeof nextVersion> {
  const tags = git(['tag', '-l', 'v*'], top).split(/\r?\n/).filter(Boolean);
  return nextVersion({ tags, changelogTop: changelogTopVersion, bump });
}

function describeVersion(v: ReturnType<typeof nextVersion>): string {
  return `v${v.next} (${v.bump} on v${v.highest}: tags v${v.tags}, changelog v${v.changelog})`;
}

function mainChangelogTop(): string {
  return changelogTop(git(['show', 'origin/main:src/ui/changelog.ts'], top)).version;
}

/* ---------- 1. the draft ---------- */

function stage1(branch: string): void {
  if (!/^feat\//.test(branch)) fail(`${branch}: a release is a feat/<topic> branch.\n${USAGE}`);
  if (currentBranch(top) !== branch) fail(`You are on ${currentBranch(top)}, not on ${branch}: switch to it first.`);
  if (!isClean(top)) fail('The working tree is not clean: commit your work first.');
  git(['fetch', 'origin'], top);
  // A local main ahead of origin's would put its unpushed versions in this one's pull request (and in its squash).
  if (gitOk(['rev-parse', '--verify', '--quiet', 'refs/heads/main'], top) && !gitOk(['merge-base', '--is-ancestor', 'main', 'origin/main'], top)) {
    fail('The local main has commits origin/main lacks: push main (and its tags) first, or the pull request would carry those versions too.');
  }
  if (!gitOk(['merge-base', '--is-ancestor', 'origin/main', 'HEAD'], top)) fail(`${branch} does not contain origin/main's head: rebase it (git rebase origin/main) or merge main first.`);

  const src = readFileSync(CHANGELOG_PATH, 'utf8');
  if (src.includes(TITLE_MARKER)) fail(`src/ui/changelog.ts already holds a draft (${TITLE_MARKER}): rewrite it and run --finish.`);
  const fragments = readFragments(top);
  const problems = fragmentProblems(fragments);
  if (problems.length) fail(`The fragments are malformed:\n${problems.join('\n')}`);

  const sections = foldFragments(fragments);
  if (values.major && sections.length === 0) fail('--major bumps the version, and this release has no line for the player: it takes no version.');
  const bump = bumpOf(sections, values.major === true);
  const v = versionNow(changelogTop(src).version, bump);
  // Nothing a player sees (tooling, docs, a refactor): no version, no changelog entry, no tag. The pull request is titled with the
  // English title alone and lands as one squash commit all the same.
  if (sections.length === 0) {
    console.log(`Fragments: ${fragments.length ? fragments.map((f) => f.name).join(', ') : 'none'}`);
    console.log('No fragment has a line for the player: this lands with NO version (no changelog entry, no version, no tag).');
    writeFile(stateFile('ga-release.json'), `${JSON.stringify({ branch, version: '' } satisfies State)}\n`);
    if (dry) console.log('(dry run: nothing written)');
    else console.log('Then: npm run release -- --finish --title "<English title>" [--push]');
    return;
  }
  const date = new Date().toLocaleDateString('sv-SE');
  const entry = changelogEntry({ version: v.next, date, title: TITLE_MARKER, sections });
  console.log(`Next version: ${describeVersion(v)}`);
  console.log(`Fragments: ${fragments.length ? fragments.map((f) => f.name).join(', ') : 'none'}`);
  console.log(`\nThe draft entry for src/ui/changelog.ts:\n\n${entry}\n`);
  writeFile(CHANGELOG_PATH, insertChangelogDraft(src, entry));
  writeFile(stateFile('ga-release.json'), `${JSON.stringify({ branch, version: v.next, bump } satisfies State)}\n`);
  if (dry) console.log('(dry run: nothing written)');
  else console.log(`Written. Two things to write:\n  1. the player's entry in src/ui/changelog.ts (replace ${TITLE_MARKER} with a French title, the lines in French: what they see, not how the code changed);\n  2. an English title for the version, for the commit, the PR and the tag, passed to --finish.\nThen: npm run release -- --finish --title "<English title>" [--push]`);
}

/* ---------- 2. finish ---------- */

async function stage2(): Promise<void> {
  const state = readState();
  if (currentBranch(top) !== state.branch) fail(`The release of ${state.branch} is in progress: switch to that branch.`);
  const src = readFileSync(CHANGELOG_PATH, 'utf8');
  const versioned = state.version !== '';
  if (src.includes(TITLE_MARKER)) fail(`src/ui/changelog.ts still has the ${TITLE_MARKER} marker: give the version its title, and rewrite its lines for the player.`);
  let entry = versioned ? changelogTop(src) : { ...changelogTop(src), version: '', sections: [] };
  if (versioned && entry.version !== state.version) fail(`The top entry of src/ui/changelog.ts is v${entry.version}, the release in progress is v${state.version}.`);
  git(['fetch', 'origin', '--tags'], top);
  if (!versioned && git(['diff', '--name-only', 'origin/main...HEAD', '--', 'src/ui/changelog.ts'], top)) fail('This release takes no version, but the branch changes src/ui/changelog.ts: a line for the player belongs in a fragment (then redo stage 1).');
  // The bump is read from the version this release took (a rerun on another checkout has no state): a stale number is renumbered below.
  const v = versionNow(mainChangelogTop(), versioned ? bumpFromVersion(state.version) : 'minor');

  // The English title: given to the first --finish, then read back from the state (the --push rerun, --land).
  const title = (values.title ?? state.title ?? '').trim();
  if (!title) fail('--finish needs the version\'s English title: npm run release -- --finish --title "<English title>" (the French title stays in src/ui/changelog.ts; the commit, the PR and the tag are English).');
  if (/[\u00C0-\u00FF\u0152\u0153]/.test(title)) fail(`The title « ${title} » has accented letters: the commit, the PR and the tag are in English, so give an English title.`);
  if (state.title !== title) {
    state.title = title;
    writeFile(stateFile('ga-release.json'), `${JSON.stringify(state)}\n`);
  }

  // Another version landed since stage 1: renumber in place (#156), before the gate. Only the entry and the state change here; a commit
  // an earlier --finish made is amended. The rebase on origin/main is the landing's (`--land` renumbers again, with its own).
  if (versioned && v.next !== state.version) {
    const was = state.version;
    console.log(`v${was} is no longer the next version (${describeVersion(v)}): renumbering it v${v.next}.`);
    const done = git(['log', '-1', '--format=%B'], top);
    const committed = isClean(top) && !existsSync(join(top, FRAGMENT_ROOT)) && parseVersionSubject(done.split(/\r?\n/)[0])?.version === was;
    writeFile(CHANGELOG_PATH, renumberEntry(src, was, v.next, new Date().toLocaleDateString('sv-SE')));
    if (committed && !dry) amendRelease(done, was, v.next);
    state.version = v.next;
    writeFile(stateFile('ga-release.json'), `${JSON.stringify(state)}\n`);
    if (!dry) entry = changelogTop(readFileSync(CHANGELOG_PATH, 'utf8'));
    else entry = { ...entry, version: v.next };
  }

  // Already committed by an earlier --finish: only the push is left. That commit deleted the fragments: a work commit that
  // happens to carry the title as its subject, with the fragments still there, is not it (#282's release skipped its gate so).
  const subject = versioned ? `v${entry.version}: ${title}` : title;
  if (!versioned && /^v\d+(\.\d+\.\d+)?:/i.test(title)) fail('This release takes no version: its title cannot start with « vX.Y.Z: ».');
  if (values.push && isClean(top) && !existsSync(join(top, FRAGMENT_ROOT)) && git(['log', '-1', '--format=%s'], top) === subject) {
    let notes: NoteSection[] = [];
    try {
      notes = JSON.parse(readFileSync(stateFile('ga-release-notes.json'), 'utf8')) as NoteSection[];
    } catch {
      /* no notes were recorded */
    }
    console.log(`${subject} is already committed: pushing.`);
    push(state, entry, subject, notes, closedIssues([git(['log', '--format=%B', 'origin/main..HEAD'], top), ...notes.map((n) => n.body)]));
    balanceReminder();
    return;
  }

  // Only the changelog and the fragments may be pending.
  const pending = git(['status', '--porcelain'], top).split(/\r?\n/).filter(Boolean).filter((l) => !/ ("?)(src\/ui\/changelog\.ts|release\/)/.test(l));
  if (pending.length) fail(`Other changes are pending, commit or stash them first:\n${pending.join('\n')}`);

  // The full local gate: the feature is done, so this is the one place the whole e2e runs (CI has check and the unit tests only).
  const skipE2e = values['skip-e2e'] === true;
  if (values.workers !== undefined && !/^[1-9]\d*$/.test(values.workers)) fail('--workers takes a whole number, 1 or more.');
  const workers = values.workers ? [`--workers=${values.workers}`] : [];
  // On a PC, one heavy job at a time on the machine (lock.ts); in a GitHub job the long parts each take a runner of their own (fanout.ts, #46).
  const remote = fanOut();
  if (!dry && !remote) takeGateLock(`release --finish (${subject})`, { cwd: top, skip: values['no-lock'] === true });
  const port = await freePort(readWorktreeInfo(top)?.e2ePort ?? 4174);
  const node = (args: readonly string[], env?: Record<string, string>) => run(process.execPath, args, { cwd: top, env });
  // The pictures this tree names: the gate starts node itself, past npm's pre-scripts.
  if (!dry && !fetchAssets(top)) fail('The client\'s pictures could not be fetched (npm run assets:fetch).');
  const gate: (readonly [string, () => number])[] = [['check (tsc)', () => node(NODE_STEPS.checkApp) || node(NODE_STEPS.checkSim)]];
  if (skipE2e) console.log('\n!!! e2e SKIPPED (--skip-e2e): only for a version that touches no code the e2e plays (docs, tooling). !!!');
  if (remote) {
    // The tree as it is now, the changelog's pending entry included (fanout.ts commits it aside, nothing moves here).
    const parts = [...unitParts('all'), ...(skipE2e ? [] : e2eParts('all'))];
    gate.push([
      `unit tests${skipE2e ? '' : ' and the full e2e'} on ${parts.length} of GitHub's runners`,
      () => {
        try {
          const results = runParts(parts, { cwd: top });
          console.log(`\n${resultLines(results).join('\n')}`);
          return results.every((r) => r.ok) ? 0 : 1;
        } catch (e) {
          console.error((e as Error).message);
          return 1;
        }
      },
    ]);
  } else {
    gate.push(['unit tests (vitest, all)', () => node(NODE_STEPS.test())]);
    if (!skipE2e) gate.push([`e2e, full (port ${port})`, () => node([...NODE_STEPS.e2e, ...workers], { E2E_PORT: String(port) })]);
  }
  for (const [label, fn] of gate) {
    console.log(`\n=== ${label} ===`);
    if (dry) {
      console.log('[dry-run] skipped');
      continue;
    }
    const t = Date.now();
    if (fn() !== 0) fail(`${label} failed: nothing is committed. Fix it, then rerun --finish.`);
    console.log(`${label}: ${secs(Date.now() - t)}`);
  }

  // The design notes for the pull request, kept before the fragments go (a rerun that only pushes reads them back).
  const fragments = readFragments(top);
  const problems = fragmentProblems(fragments);
  if (problems.length) fail(`The fragments are malformed:\n${problems.join('\n')}`);
  const notes = foldNotes(fragments);
  writeFile(stateFile('ga-release-notes.json'), `${JSON.stringify(notes)}\n`);

  const closes = closedIssues([...fragments.flatMap((f) => [f.changelog, f.notes]), git(['log', '--format=%B', 'origin/main..HEAD'], top)]);

  if (dry) console.log(`[dry-run] git rm -r ${FRAGMENT_ROOT}; git add src/ui/changelog.ts`);
  else {
    git(['rm', '-r', '--cached', '--ignore-unmatch', '-q', '--', FRAGMENT_ROOT], top);
    rmSync(join(top, FRAGMENT_ROOT), { recursive: true, force: true });
    // `release/` too, once empty: git has no empty folders, and the husk would stay in the working tree.
    pruneEmptyDirs([dirname(join(top, FRAGMENT_ROOT))]);
    git(['add', '--', 'src/ui/changelog.ts'], top);
  }

  const coauthor = process.env.GA_COAUTHOR;
  const msg = ['-m', subject, ...(coauthor ? ['-m', `Co-Authored-By: ${coauthor}`] : [])];
  if (dry) console.log(`[dry-run] git commit ${msg.map((m) => JSON.stringify(m)).join(' ')}`);
  else {
    git(['commit', ...msg], top);
    console.log(`committed ${subject}`);
  }
  if (!values.push) {
    console.log('\nNot pushed. `npm run release -- --finish --push` (rerun after the commit: it only pushes) opens the PR.');
    balanceReminder();
    return;
  }
  push(state, entry, subject, notes, closes);
  balanceReminder();
}

/** The balance ref is measured on main after landing: say so when the version touches the sim, with the heavy blocks to run. */
function balanceReminder(): void {
  const changed = git(['diff', '--name-only', 'origin/main...HEAD'], top).split(/\r?\n/).filter(Boolean);
  if (!lanesOf(changed).includes('sim')) return;
  const heavy = scopeOf(changed).heavySkipped;
  console.log(
    '\nThis version touches the sim lane: its balance ref is measured on main after landing (`npm run balance -- --json <file>`, then pin it in the dashboard).' +
      (heavy.length ? `\nThe integrations ran the light blocks and the climb only; the heavy blocks these paths map to: ${heavy.join(', ')}.` : ''),
  );
}

/** The milestone `name`, made when no one has (never renamed: the version that landed first owns its own). */
function ensureMilestone(name: string): void {
  const milestones = JSON.parse(ghRead(['api', 'repos/{owner}/{repo}/milestones?state=all&per_page=100']) || '[]') as { title: string }[];
  if (!milestones.some((m) => m.title === name)) remote('gh', ['api', 'repos/{owner}/{repo}/milestones', '-X', 'POST', '-f', `title=${name}`]);
}

function push(state: State, entry: ReturnType<typeof changelogTop>, title: string, notes: NoteSection[], closes: number[]): void {
  remote('git', ['push', '-u', 'origin', state.branch]);

  // No version, no milestone.
  const milestone = entry.version ? `v${entry.version}` : null;
  if (milestone) ensureMilestone(milestone);

  const lanes = lanesOf(git(['diff', '--name-only', 'origin/main...HEAD'], top).split(/\r?\n/));
  const existing = new Set((JSON.parse(ghRead(['label', 'list', '--json', 'name', '--limit', '200']) || '[]') as { name: string }[]).map((l) => l.name));
  for (const lane of lanes) {
    if (!existing.has(`lane:${lane}`)) remote('gh', ['label', 'create', `lane:${lane}`, '--description', `Touches the ${lane} lane`, '--color', '1d76db']);
  }

  const body = prBody({ sections: entry.sections, notes, closes });
  const tmp = mkdtempSync(join(tmpdir(), 'ga-pr-'));
  const bodyFile = join(tmp, 'body.md');
  writeFileSync(bodyFile, body);
  console.log(`\nPR body:\n${body}`);
  const args = ['pr', 'create', '--base', 'main', '--head', state.branch, '--title', title, '--body-file', bodyFile, ...(milestone ? ['--milestone', milestone] : [])];
  for (const lane of lanes) args.push('--label', `lane:${lane}`);
  const url = remote('gh', args);
  rmSync(tmp, { recursive: true, force: true });
  if (url) console.log(`\nPR: ${url}\nWhen CI is green: npm run release -- --land`);
}

/* ---------- 3. land ---------- */

interface Pr {
  number: number;
  title: string;
  body: string;
  headRefName: string;
  state: string;
  url: string;
}

/** The pull request of a branch. */
function viewPr(branch: string): Pr {
  return JSON.parse(ghRead(['pr', 'view', branch, '--json', 'number,title,body,headRefName,state,url'])) as Pr;
}

/** Waits for the pull request's CI (and a stop's guard), then reads the checks themselves. */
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
  if (!checks) fail(`The PR's checks could not be read (gh pr checks ${pr.number} --json): ${(read.stderr ?? '').trim().slice(0, 300) || 'no answer'}. Nothing is merged; rerun --land.`);
  const verdict = checksVerdict(checks);
  if (!verdict.ok) fail(`${verdict.lines.join('\n')}\nNothing is merged: fix it on the branch (or rerun the check), push, and rerun --land.`);
  console.log(verdict.lines.join('\n'));
}

/** The pipeline's release stage (#85): a `/stop` posted while CI ran merges nothing. RELEASE_GUARD is a command that exits 3 once stopped. */
function guardStop(): void {
  if (!process.env.RELEASE_GUARD || dry) return;
  const g = spawnSync(process.env.RELEASE_GUARD, { cwd: top, shell: true, encoding: 'utf8' });
  if (g.status === 3) fail('The owner stopped the release (`/stop`) while CI ran. Nothing is merged.');
  if (g.status !== 0) fail(`The release guard could not tell whether the owner stopped the release (exit ${g.status ?? 'none'}): ${(g.stderr ?? '').trim().slice(0, 300)}. Nothing is merged; rerun --land.`);
}

async function stage3(branchArg: string | undefined): Promise<void> {
  const t0 = Date.now();
  const branch = branchArg ?? currentBranch(top);
  if (!/^feat\//.test(branch)) fail(`${branch}: land a feat/<topic> branch (pass it, or switch to it).`);
  let pr = viewPr(branch);
  let m = parseVersionSubject(pr.title);
  // A pull request with no version (nothing a player sees) is one that leaves the changelog alone.
  const touchesChangelog = ghRead(['pr', 'diff', branch, '--name-only']).split(/\r?\n/).includes('src/ui/changelog.ts');
  if (!m && touchesChangelog) fail(`The PR title « ${pr.title} » is not « vX.Y.Z: <title> », and it changes src/ui/changelog.ts.`);
  if (m && !touchesChangelog) fail(`The PR title « ${pr.title} » names a version, and src/ui/changelog.ts has no entry for it.`);
  if (pr.state !== 'OPEN') fail(`${pr.url} is ${pr.state}.`);
  console.log(`PR #${pr.number} ${pr.title}\n${pr.url}`);

  // CI, then the land lock, then « is this still next? »: one release at a time from here through the merge. A stale number is
  // renumbered in place (#156): `--stale-exit` leaves that to the pipeline's stage (exit 10, the lock kept), else it is done here.
  for (let round = 0; ; round++) {
    waitChecks(pr);
    guardStop();
    if (m) await takeLandLock(branch);
    git(['fetch', 'origin', '--tags'], top);
    // The bump this release took is read from its own version (a fresh checkout has no state file).
    const v = m ? versionNow(mainChangelogTop(), bumpFromVersion(m.version)) : null;
    if (!m || !v || v.next === m.version) break;
    console.log(`v${m.version} is no longer the next version: ${describeVersion(v)}.`);
    if (values['stale-exit']) {
      console.log(`Renumbering is left to \`--renumber\`: exit ${STALE_EXIT}, the land lock kept.`);
      process.exit(STALE_EXIT);
    }
    if (round >= 2) fail(`v${m.version} went stale again after ${round} renumbers: rerun --land.`);
    const to = await renumberLocal(branch, m.version);
    renumberPush(branch, m.version, to);
    pr = dry ? { ...pr, title: `v${to}: ${m.title}` } : viewPr(branch);
    m = parseVersionSubject(pr.title);
  }
  const version = m ? m.version : '';

  // The squash commit carries the whole PR description (the summary, the decisions, the issues it closes), through a
  // file: `--body-file`, as a long body would not fit a command line.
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

  // The main checkout follows.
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

  if (version === '' || !m) {
    console.log(`\nLanded in ${secs(Date.now() - t0)}, with no version: no tag, no milestone. The decisions are in the PR description and in the squash commit's body (git log).`);
    return;
  }
  // The tag is made by the Action after the push to main.
  const tag = m.tag;
  if (dry) console.log(`[dry-run] wait for the tag ${tag} (git fetch --tags, up to 2 min)`);
  else {
    let found = false;
    for (let i = 0; i < 12 && !found; i++) {
      git(['fetch', '--tags', 'origin'], main);
      found = gitOk(['rev-parse', '--verify', '--quiet', `refs/tags/${tag}`], main);
      if (!found) await new Promise((r) => setTimeout(r, 10_000));
    }
    console.log(found ? `tag ${tag} fetched` : `The tag ${tag} did not appear in 2 minutes: look at the Actions tab (tag.yml), then git fetch --tags.`);
  }

  // The milestone.
  const milestones = JSON.parse(ghRead(['api', 'repos/{owner}/{repo}/milestones?state=all&per_page=100']) || '[]') as { title: string; number: number }[];
  const ms = milestones.find((x) => x.title === tag);
  if (ms) remote('gh', ['api', `repos/{owner}/{repo}/milestones/${ms.number}`, '-X', 'PATCH', '-f', 'state=closed']);
  else console.log(`(no milestone ${tag} to close)`);
  console.log(`\nLanded in ${secs(Date.now() - t0)}. The decisions are in the PR description and in the squash commit's body (git log).`);
}

/* ---------- the land lock (land-lock.ts) ---------- */

/** `--land --stale-exit` exits with this when its version is stale: the stage then runs `--renumber`, `--renumber --push` and `--land` again. */
const STALE_EXIT = RELEASE_STALE_EXIT;
/** `--renumber` exits with this when its rebase on origin/main stopped on a conflict (left in progress: resolve it, then rerun). */
const REBASE_EXIT = RELEASE_REBASE_EXIT;

function sleepMs(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

/** The lock commit this process holds on the remote (its sha), or null. */
let heldLandLock: string | null = null;

function runUrl(): string {
  const { GITHUB_SERVER_URL: server, GITHUB_REPOSITORY: repo, GITHUB_RUN_ID: id } = process.env;
  return server && repo && id ? `${server}/${repo}/actions/runs/${id}` : '';
}

/** What the remote's lock says: its sha (null: no lock) and its holder (null: unreadable). */
function readLandLock(): { sha: string | null; holder: LandHolder | null } {
  const sha = parseLsRemote(capture('git', ['ls-remote', 'origin', LAND_LOCK_REF], { cwd: top }).out);
  if (!sha) return { sha: null, holder: null };
  const fetched = capture('git', ['fetch', '--quiet', 'origin', LAND_LOCK_REF], { cwd: top });
  if (fetched.code !== 0 || capture('git', ['rev-parse', 'FETCH_HEAD'], { cwd: top }).out !== sha) return { sha, holder: null };
  return { sha, holder: parseLockMessage(capture('git', ['log', '-1', '--format=%B', 'FETCH_HEAD'], { cwd: top }).out) };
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
      if (Date.now() > give) fail('The land lock stayed with another release for 90 min: look at refs/locks/release-land (git ls-remote origin), and rerun --land.');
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
  if (heldLandLock && code !== STALE_EXIT) freeLandLock();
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

/* ---------- renumbering a stale version (#156) ---------- */

/** The release commit with its subject and entry renumbered: `message` is HEAD's. */
function amendRelease(message: string, from: string, to: string): void {
  const next = renumberSubject(message, from, to);
  if (next === null) fail(`HEAD is not the release commit « v${from}: … »: nothing amended.`);
  const tmp = mkdtempSync(join(tmpdir(), 'ga-amend-'));
  const file = join(tmp, 'message.txt');
  writeFileSync(file, `${next.trimEnd()}\n`);
  git(['add', '--', 'src/ui/changelog.ts'], top);
  git(['commit', '--amend', '-F', file], top);
  rmSync(tmp, { recursive: true, force: true });
}

/**
 * The local half of a renumber, with no secret in it (it runs the branch's own tests): the branch rebased on origin/main, the top
 * entry's version and date rewritten (the French text kept), the release commit amended to `vNEW: <same title>`, the e2e rerun
 * when the commits main gained touch game code. Returns the new version. A rebase that stops on a conflict exits REBASE_EXIT.
 */
async function renumberLocal(branch: string, from: string): Promise<string> {
  if (currentBranch(top) !== branch) fail(`Renumbering rewrites the release commit: switch to ${branch} (it is on ${currentBranch(top)}).`);
  if (!isClean(top)) fail('The working tree is not clean: commit or stash first.');
  git(['fetch', 'origin', '--tags'], top);
  // Where the pushed branch met main is the release's base: what main gained since decides the e2e.
  const pushed = gitOk(['rev-parse', '--verify', '--quiet', `refs/remotes/origin/${branch}`], top);
  const gained = pushed ? git(['diff', '--name-only', git(['merge-base', `origin/${branch}`, 'origin/main'], top), 'origin/main'], top).split(/\r?\n/).filter(Boolean) : null;
  if (!gitOk(['merge-base', '--is-ancestor', 'origin/main', 'HEAD'], top)) {
    if (dry) console.log(`[dry-run] git rebase origin/main (main gained ${gained?.length ?? '?'} paths)`);
    else {
      console.log('$ git rebase origin/main');
      const r = capture('git', ['rebase', 'origin/main'], { cwd: top });
      if (r.code !== 0) {
        console.error(r.out);
        if (rebaseInProgress(top)) {
          console.error('The rebase on origin/main stopped on a conflict: resolve it (git rebase --continue), then rerun this step.');
          process.exit(REBASE_EXIT);
        }
        fail('The rebase on origin/main failed.');
      }
    }
  }
  const v = versionNow(mainChangelogTop(), bumpFromVersion(from));
  const src = dry ? '' : readFileSync(CHANGELOG_PATH, 'utf8');
  const had = dry ? from : changelogTop(src).version;
  if (had === v.next) console.log(`The entry is already v${v.next}.`);
  else if (had !== from) fail(`The top entry of src/ui/changelog.ts is v${had}, the release is v${from}: if the rebase's conflict put another entry on top, put the release's back on top, then rerun.`);
  else {
    console.log(`Renumbering v${from} to v${v.next} (${describeVersion(v)}).`);
    if (dry) console.log(`[dry-run] rewrite the top entry's version and date; git commit --amend: v${v.next}: <same title>`);
    else {
      writeFile(CHANGELOG_PATH, renumberEntry(src, from, v.next, new Date().toLocaleDateString('sv-SE')));
      amendRelease(git(['log', '-1', '--format=%B'], top), from, v.next);
    }
  }
  const e2e = renumberRerunsE2e(gained, touchesGame);
  console.log(e2e ? `The e2e runs again: ${gained ? 'the commits main gained touch game code' : 'what main gained is unknown'}.` : 'No e2e: the commits main gained touch no game code (CI runs check and the unit tests).');
  if (e2e && !dry) await e2eAgain();
  return v.next;
}

/** The whole e2e again on the renumbered tree: GitHub's runners in a job (the gate's own fan-out), else this machine, under the gate lock. */
async function e2eAgain(): Promise<void> {
  const onRunners = fanOut();
  if (!fetchAssets(top)) fail("The client's pictures could not be fetched (npm run assets:fetch).");
  console.log('\n=== e2e, full, after the renumber ===');
  const t = Date.now();
  if (onRunners) {
    try {
      const results = runParts(e2eParts('all'), { cwd: top });
      console.log(`\n${resultLines(results).join('\n')}`);
      if (!results.every((r) => r.ok)) fail('The e2e failed after the renumber: nothing is pushed.');
    } catch (e) {
      fail(`The e2e could not run: ${(e as Error).message}`);
    }
  } else {
    takeGateLock('release --renumber (e2e)', { cwd: top, skip: values['no-lock'] === true });
    const port = await freePort(readWorktreeInfo(top)?.e2ePort ?? 4174);
    if (run(process.execPath, [...NODE_STEPS.e2e], { cwd: top, env: { E2E_PORT: String(port) } }) !== 0) fail('The e2e failed after the renumber: nothing is pushed.');
  }
  console.log(`e2e: ${secs(Date.now() - t)}`);
}

/** The half that needs the owner's token (a push and a retitle by the job's token start no CI): the branch, the title, the milestone `vNEW`. */
function renumberPush(branch: string, from: string, to: string): void {
  const pr = viewPr(branch);
  const m = parseVersionSubject(pr.title);
  if (!m || m.version !== from) fail(`The PR title « ${pr.title} » is not « v${from}: … »: nothing pushed.`);
  remote('git', ['push', '--force-with-lease', 'origin', branch]);
  // The old milestone is never renamed: the version that landed first owns it.
  ensureMilestone(`v${to}`);
  remote('gh', ['pr', 'edit', String(pr.number), '--title', `v${to}: ${m.title}`, '--milestone', `v${to}`]);
  console.log(`Renumbered v${from} to v${to}: the force-push restarts CI.`);
}

/** `--renumber [--push]`: the two halves, for the pipeline's stage. */
async function stageRenumber(branchArg: string | undefined): Promise<void> {
  const branch = branchArg ?? currentBranch(top);
  if (!/^feat\//.test(branch)) fail(`${branch}: renumber a feat/<topic> branch.`);
  const m = parseVersionSubject(viewPr(branch).title);
  if (!m) fail('This pull request takes no version: nothing to renumber.');
  if (values.push) {
    const to = changelogTop(readFileSync(CHANGELOG_PATH, 'utf8')).version;
    if (to === m.version) fail(`The branch's entry is still v${to}: run --renumber (without --push) first.`);
    renumberPush(branch, m.version, to);
  } else await renumberLocal(branch, m.version);
}

if (values.unlock) unlock(positionals[0]);
else if (values.renumber) await stageRenumber(positionals[0]);
else if (values.land) await stage3(positionals[0]);
else if (values.finish) await stage2();
else if (positionals.length === 1) stage1(positionals[0]);
else fail(USAGE);
