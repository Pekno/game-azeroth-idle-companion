import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { parseArgs } from 'node:util';
import { normalizeVersion } from '../../src/version.ts';
import {
  type Bump,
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
import { takeGateLock } from './lock.ts';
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
 *   npm run release -- --land [feat/<topic>]         3. wait for CI, squash-merge, main fast-forwarded, the tag, the milestone
 *
 * --dry-run prints what would be written, committed or sent to GitHub and does none of it.
 */

const USAGE = `Usage:
  npm run release -- feat/<topic> [--major] [--dry-run]
  npm run release -- --finish --title "<English title>" [--push] [--skip-e2e] [--dry-run]
  npm run release -- --land [feat/<topic>] [--dry-run]`;

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    finish: { type: 'boolean' },
    land: { type: 'boolean' },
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
  const entry = versioned ? changelogTop(src) : { ...changelogTop(src), version: '', sections: [] };
  if (versioned && entry.version !== state.version) fail(`The top entry of src/ui/changelog.ts is v${entry.version}, the release in progress is v${state.version}.`);
  git(['fetch', 'origin', '--tags'], top);
  if (!versioned && git(['diff', '--name-only', 'origin/main...HEAD', '--', 'src/ui/changelog.ts'], top)) fail('This release takes no version, but the branch changes src/ui/changelog.ts: a line for the player belongs in a fragment (then redo stage 1).');
  const v = versionNow(mainChangelogTop(), state.bump ?? 'minor');
  if (versioned && v.next !== state.version) fail(`v${state.version} is no longer the next version: ${describeVersion(v)}. Rebase on origin/main and redo the release (git checkout src/ui/changelog.ts, then stage 1).`);

  // The English title: given to the first --finish, then read back from the state (the --push rerun, --land).
  const title = (values.title ?? state.title ?? '').trim();
  if (!title) fail('--finish needs the version\'s English title: npm run release -- --finish --title "<English title>" (the French title stays in src/ui/changelog.ts; the commit, the PR and the tag are English).');
  if (/[\u00C0-\u00FF\u0152\u0153]/.test(title)) fail(`The title « ${title} » has accented letters: the commit, the PR and the tag are in English, so give an English title.`);
  if (state.title !== title) {
    state.title = title;
    writeFile(stateFile('ga-release.json'), `${JSON.stringify(state)}\n`);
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

function push(state: State, entry: ReturnType<typeof changelogTop>, title: string, notes: NoteSection[], closes: number[]): void {
  remote('git', ['push', '-u', 'origin', state.branch]);

  // No version, no milestone.
  const milestone = entry.version ? `v${entry.version}` : null;
  const milestones = JSON.parse(ghRead(['api', 'repos/{owner}/{repo}/milestones?state=all&per_page=100']) || '[]') as { title: string }[];
  if (milestone && !milestones.some((m) => m.title === milestone)) remote('gh', ['api', 'repos/{owner}/{repo}/milestones', '-X', 'POST', '-f', `title=${milestone}`]);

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

async function stage3(branchArg: string | undefined): Promise<void> {
  const t0 = Date.now();
  const branch = branchArg ?? currentBranch(top);
  if (!/^feat\//.test(branch)) fail(`${branch}: land a feat/<topic> branch (pass it, or switch to it).`);
  const pr = JSON.parse(ghRead(['pr', 'view', branch, '--json', 'number,title,body,headRefName,state,url'])) as Pr;
  const m = parseVersionSubject(pr.title);
  // A pull request with no version (nothing a player sees) is one that leaves the changelog alone.
  const touchesChangelog = ghRead(['pr', 'diff', branch, '--name-only']).split(/\r?\n/).includes('src/ui/changelog.ts');
  if (!m && touchesChangelog) fail(`The PR title « ${pr.title} » is not « vX.Y.Z: <title> », and it changes src/ui/changelog.ts.`);
  if (m && !touchesChangelog) fail(`The PR title « ${pr.title} » names a version, and src/ui/changelog.ts has no entry for it.`);
  const version = m ? m.version : '';
  if (pr.state !== 'OPEN') fail(`${pr.url} is ${pr.state}.`);
  console.log(`PR #${pr.number} ${pr.title}\n${pr.url}`);

  if (dry) console.log(`[dry-run] gh pr checks ${pr.number} --watch`);
  else {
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

  // The pipeline's release stage (#85): a `/stop` posted while CI ran merges nothing. RELEASE_GUARD is a command that exits 3 once stopped.
  if (process.env.RELEASE_GUARD && !dry) {
    const g = spawnSync(process.env.RELEASE_GUARD, { cwd: top, shell: true, encoding: 'utf8' });
    if (g.status === 3) fail('The owner stopped the release (`/stop`) while CI ran. Nothing is merged.');
    if (g.status !== 0) fail(`The release guard could not tell whether the owner stopped the release (exit ${g.status ?? 'none'}): ${(g.stderr ?? '').trim().slice(0, 300)}. Nothing is merged; rerun --land.`);
  }

  git(['fetch', 'origin', '--tags'], top);
  // The bump this release took is in its state; a land from another checkout rebuilds the check from the PR's own version.
  const bumpTaken = ((): Bump => {
    try {
      return readState().bump ?? 'minor';
    } catch {
      return 'minor';
    }
  })();
  const v = versionNow(mainChangelogTop(), bumpTaken);
  if (version !== '' && v.next !== version) fail(`v${version} is no longer the next version: ${describeVersion(v)}. Rebase ${branch} on origin/main and redo the release (stage 1, 2) before landing.`);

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

if (values.land) await stage3(positionals[0]);
else if (values.finish) await stage2();
else if (positionals.length === 1) stage1(positionals[0]);
else fail(USAGE);
