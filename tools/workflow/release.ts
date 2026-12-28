import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { parseArgs } from 'node:util';
import {
  bumpFromVersion,
  bumpOf,
  capture,
  changelogEntry,
  changelogTop,
  type CutState,
  cutBody,
  cutCommitted,
  cutMeasured,
  cutPositionalRefusal,
  cutProblems,
  FRAGMENT_ROOT,
  foldFragments,
  foldNotes,
  fragmentLevel,
  localPending,
  fragmentProblems,
  freePort,
  git,
  insertChangelogDraft,
  isClean,
  type Landing,
  mainGainedGame,
  majorRefused,
  NODE_STEPS,
  newCutState,
  nextVersion,
  type NoteSection,
  parseCarried,
  parseLanded,
  parseVersionSubject,
  previousBlocks,
  previousFullRun,
  pruneEmptyDirs,
  readFragments,
  readWorktreeInfo,
  rebaseInProgress,
  releaseBranchesOf,
  run,
  secs,
  shippedComment,
  staleCut,
  tagOfVersion,
  timedOutBlocks,
  TITLE_MARKER,
  upperDrive,
  usableParts,
  withLanded,
  currentBranch,
  fetchAssets,
  mainCheckout,
} from './lib.ts';
import { compareToRefs, loadRefs, readSnapshot } from './compare.ts';
import { balanceParts, CUT_GATE_MIN, e2eParts, fanOut, type PartResult, resultLines, resultsOf, runParts, runSides, type Side, takeSnapshot, unitParts } from './fanout.ts';
import { createLanding, fail } from './landing.ts';
import { takeGateLock } from './lock.ts';
import { RELEASE_REBASE_EXIT, touchesGame } from '../pipeline/lib.ts';
import { postComment } from '../pipeline/comment.ts';
import { knownBlocks, shardable } from '../pipeline/measure.ts';

/*
 * A cut makes a version from what LANDED on main (the owner, 2026-12-01): every fragment main holds (release/next/, kept there by
 * `npm run land`) is folded into one version, one pull request `vX.Y.Z: <English title>`, squash-merged and tagged by the tag
 * workflow (.github/workflows/tag.yml). It takes no branch: it starts from origin/main itself, one cut at a time (a `release/v*`
 * branch on origin is a cut in flight).
 * The version is the bump of the highest of the changelog's top entry and the version tags (the legacy `vNN` is `v0.NN.0`): a fix
 * (Z + 1) when every player line of the fragments is under « Corrections », a minor (Y + 1) otherwise; a major (X + 1) only with
 * `--major`, the owner's call, and none before 1.0 (`--major --launch` makes 1.0.0).
 *
 *   npm run release [-- --major [--launch]] [--dry-run]
 *                                                    1. from a clean origin/main: the version, the branch release/vX.Y.Z and a draft
 *                                                      changelog entry (to rewrite for the player); the state keeps what it folded
 *   npm run release -- --finish --title "<English title>" [--push] [--skip-e2e] [--no-balance] [--dry-run]
 *                                                    2. the full gate (check, ALL the unit tests, the FULL e2e), the full balance report
 *                                                      as information, the folded fragments deleted (only those), the
 *                                                      `vX.Y.Z: <English title>` commit; with --push: the branch, the milestone, the PR
 *   npm run release -- --land [release/vX.Y.Z]       3. wait for CI, take the land lock, catch up with a main that moved (listing what
 *                                                      landed meanwhile), squash-merge, the tag, then the milestone and a comment on
 *                                                      each issue the cut carried, and the milestone closed
 *   npm run release -- --unlock [release/vX.Y.Z]     frees the land lock when this cut holds it
 *
 * The landings closed their issues: a cut closes none (its body says `Carried: #a, #b`, never a closing word). A version that is
 * no longer the next one is a hard failure: cuts are serialized, so it cannot happen unless someone tagged by hand.
 * --dry-run prints what would be written, committed or sent to GitHub and does none of it.
 */

const USAGE = `Usage:
  npm run release [-- --major [--launch]] [--dry-run]
  npm run release -- --finish --title "<English title>" [--push] [--skip-e2e] [--no-balance] [--workers n] [--no-lock] [--dry-run]
  npm run release -- --land [release/vX.Y.Z] [--dry-run]
  npm run release -- --unlock [release/vX.Y.Z] [--dry-run]`;

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    finish: { type: 'boolean' },
    land: { type: 'boolean' },
    unlock: { type: 'boolean' },
    major: { type: 'boolean' },
    launch: { type: 'boolean' },
    push: { type: 'boolean' },
    title: { type: 'string' },
    'skip-e2e': { type: 'boolean' },
    'no-balance': { type: 'boolean' },
    workers: { type: 'string' },
    'no-lock': { type: 'boolean' },
    'dry-run': { type: 'boolean' },
    help: { type: 'boolean', short: 'h' },
  },
});
const dry = values['dry-run'] === true;

if (values.help) {
  console.log(USAGE);
  process.exit(0);
}

const top = upperDrive(git(['rev-parse', '--show-toplevel']));
const main = mainCheckout(top);
const CHANGELOG_PATH = join(top, 'src', 'ui', 'changelog.ts');
/** A rebase on origin/main that stops on a conflict exits with this (left in progress: resolve it, then rerun `--land`). */
const REBASE_EXIT = RELEASE_REBASE_EXIT;
/** How many times main may move under a cut before it gives up. */
const MOVED_ROUNDS = 3;
const stateFile = (name: string) => upperDrive(git(['rev-parse', '--path-format=absolute', '--git-path', name], top));

/** The land lock, the pull request, the checks and the merge, shared with land.ts (landing.ts). */
const { remote, ghRead, viewPr, waitChecks, guardStop, takeLandLock, unlock, mergePr, followMain } = createLanding({ top, main, dry });

function writeFile(path: string, text: string): void {
  if (dry) console.log(`[dry-run] write ${path}`);
  else writeFileSync(path, text);
}

function readState(): CutState {
  try {
    const s = JSON.parse(readFileSync(stateFile('ga-release.json'), 'utf8')) as Partial<CutState>;
    if (typeof s.branch === 'string' && typeof s.version === 'string' && Array.isArray(s.folded) && Array.isArray(s.carried)) return s as CutState;
  } catch {
    /* none */
  }
  return fail('No cut in progress: run `npm run release` first (from a clean origin/main).');
}

const tagsHere = (): string[] => git(['tag', '-l', 'v*'], top).split(/\r?\n/).filter(Boolean);

/** The next version, from the two places it lives (the changelog's top given by the caller) and the bump the cut takes. */
function versionNow(changelogTopVersion: string, bump: CutState['bump']): ReturnType<typeof nextVersion> {
  return nextVersion({ tags: tagsHere(), changelogTop: changelogTopVersion, bump });
}

function describeVersion(v: ReturnType<typeof nextVersion>): string {
  return `v${v.next} (${v.bump} on v${v.highest}: tags v${v.tags}, changelog v${v.changelog})`;
}

function mainChangelogTop(): string {
  return changelogTop(git(['show', 'origin/main:src/ui/changelog.ts'], top)).version;
}

/* ---------- 1. the draft ---------- */

function stage1(): void {
  const refusal = cutPositionalRefusal(positionals[0]);
  if (refusal) fail(`${refusal}\n${USAGE}`);
  git(['fetch', 'origin', '--tags'], top);
  const ls = capture('git', ['ls-remote', '--heads', 'origin', 'refs/heads/release/v*'], { cwd: top });
  if (ls.code !== 0) fail(`git ls-remote origin could not tell whether a cut is in flight: ${ls.out}`);
  const src = readFileSync(CHANGELOG_PATH, 'utf8');
  const fragments = readFragments(top);
  const flags = { major: values.major === true, launch: values.launch === true };
  const highest = versionNow(changelogTop(src).version, 'minor').highest;
  const problems = cutProblems({
    atOriginMain: git(['rev-parse', 'HEAD'], top) === git(['rev-parse', 'origin/main'], top),
    clean: isClean(top),
    releaseBranches: releaseBranchesOf(ls.out),
    draftPresent: src.includes(TITLE_MARKER),
    fragments: fragments.map((f) => f.name),
    fragmentProblems: fragmentProblems(fragments),
    level: fragmentLevel(fragments),
    majorRefusal: majorRefused(highest, flags),
    localPending: localPending(fragments),
  });
  if (problems.length) fail(`No cut:\n${problems.map((p) => `- ${p}`).join('\n')}`);

  const sections = foldFragments(fragments);
  const bump = bumpOf(sections, flags.major);
  const v = versionNow(changelogTop(src).version, bump);
  const state = newCutState({ version: v.next, bump, fragments });
  const date = new Date().toLocaleDateString('sv-SE');
  const entry = changelogEntry({ version: v.next, date, title: TITLE_MARKER, sections });
  console.log(`Next version: ${describeVersion(v)}`);
  console.log(`Folded (${state.folded.length}): ${state.folded.join(', ')}`);
  console.log(`Carried issues: ${state.carried.length ? state.carried.map((n) => `#${n}`).join(', ') : 'none'}`);
  console.log(`Branch: ${state.branch}`);
  console.log(`\nThe draft entry for src/ui/changelog.ts:\n\n${entry}\n`);
  if (dry) console.log(`[dry-run] git switch -c ${state.branch}`);
  else git(['switch', '-c', state.branch], top);
  writeFile(CHANGELOG_PATH, insertChangelogDraft(src, entry));
  writeFile(stateFile('ga-release.json'), `${JSON.stringify(state)}\n`);
  if (dry) console.log('(dry run: nothing written)');
  else console.log(`Written. Two things to write:\n  1. the player's entry in src/ui/changelog.ts (replace ${TITLE_MARKER} with a French title, the lines in French: what they see, not how the code changed);\n  2. an English title for the version, for the commit, the PR and the tag, passed to --finish.\nThen: npm run release -- --finish --title "<English title>" [--push]`);
}

/* ---------- 2. finish ---------- */

/** The tree a part of the gate tests: HEAD, or a commit of HEAD with what is pending on tracked files (the changelog's draft); nothing is moved or staged. */
function treeOf(): string {
  const stash = capture('git', ['stash', 'create'], { cwd: top });
  return stash.code === 0 && stash.out !== '' ? stash.out : git(['rev-parse', 'HEAD'], top);
}

/** Runs `fn` in a detached checkout of `sha` (the balance script of that commit renders its shards), removed afterwards. */
function inTree<T>(sha: string, fn: (tree: string) => T): T | null {
  const tree = mkdtempSync(join(tmpdir(), 'ga-cut-tree-'));
  try {
    git(['worktree', 'add', '--detach', '--force', tree, sha], top);
  } catch {
    rmSync(tree, { recursive: true, force: true });
    return null;
  }
  try {
    return fn(tree);
  } finally {
    capture('git', ['worktree', 'remove', '--force', tree], { cwd: top });
    rmSync(tree, { recursive: true, force: true });
  }
}

interface Balance {
  skipped: boolean;
  baseline: string | null;
  lines: string[];
  crashed: string[];
  /** The ones among `crashed` that a time limit stopped. */
  timedOut?: string[];
}

/** The full balance report's comparison with the previous version's full run when there is one, else the committed refs. Information only. */
function compareFull(out: string, previous: { file: string; version: string } | null, blocks: readonly string[]): Balance {
  const snap = readSnapshot(out);
  const held = new Set(snap.blocks.map((b) => b.id));
  const crashed = blocks.filter((b) => !held.has(b));
  try {
    const prev = previous ? [{ name: `v${previous.version}'s full run`, snap: readSnapshot(previous.file) }] : [];
    const lines = compareToRefs(snap, [...prev, ...loadRefs(join(top, 'balance', 'refs'))]);
    return { skipped: false, baseline: prev.length ? `v${previous!.version}'s full run (the committed refs for a block it lacks)` : null, lines, crashed };
  } catch (e) {
    return { skipped: false, baseline: null, lines: [`(the comparison could not be made: ${(e as Error).message})`], crashed };
  }
}

async function stage2(): Promise<void> {
  const state = readState();
  if (currentBranch(top) !== state.branch) fail(`The cut of ${state.branch} is in progress: switch to that branch.`);
  const src = readFileSync(CHANGELOG_PATH, 'utf8');
  if (src.includes(TITLE_MARKER)) fail(`src/ui/changelog.ts still has the ${TITLE_MARKER} marker: give the version its title, and rewrite its lines for the player.`);
  const entry = changelogTop(src);
  if (entry.version !== state.version) fail(`The top entry of src/ui/changelog.ts is v${entry.version}, the cut in progress is v${state.version}.`);
  git(['fetch', 'origin', '--tags'], top);

  // The English title: given to the first --finish, then read back from the state (the --push rerun, --land).
  const title = (values.title ?? state.title ?? '').trim();
  if (!title) fail('--finish needs the version\'s English title: npm run release -- --finish --title "<English title>" (the French title stays in src/ui/changelog.ts; the commit, the PR and the tag are English).');
  if (/[À-ÿŒœ]/.test(title)) fail(`The title « ${title} » has accented letters: the commit, the PR and the tag are in English, so give an English title.`);
  if (state.title !== title) {
    state.title = title;
    writeFile(stateFile('ga-release.json'), `${JSON.stringify(state)}\n`);
  }
  const subject = `v${state.version}: ${title}`;

  // Already committed by an earlier --finish: only the push is left. That commit deleted the folded fragments: a work commit that
  // happens to carry the title as its subject, with the fragments still there, is not it.
  if (values.push && cutCommitted({ head: git(['log', '-1', '--format=%s'], top), expected: subject, clean: isClean(top), folded: state.folded, present: readFragments(top).map((f) => f.name) })) {
    let notes: NoteSection[] = [];
    try {
      notes = JSON.parse(readFileSync(stateFile('ga-release-notes.json'), 'utf8')) as NoteSection[];
    } catch {
      /* no notes were recorded */
    }
    console.log(`${subject} is already committed: pushing.`);
    push(state, subject, entry.sections, notes);
    return;
  }

  // Only the changelog and the fragments may be pending.
  const pending = git(['status', '--porcelain'], top).split(/\r?\n/).filter(Boolean).filter((l) => !/ ("?)(src\/ui\/changelog\.ts|release\/)/.test(l));
  if (pending.length) fail(`Other changes are pending, commit or stash them first:\n${pending.join('\n')}`);

  // The full gate: the cut is the one place the whole e2e runs (CI has check and the unit tests only).
  const skipE2e = values['skip-e2e'] === true;
  const skipBalance = values['no-balance'] === true;
  if (values.workers !== undefined && !/^[1-9]\d*$/.test(values.workers)) fail('--workers takes a whole number, 1 or more.');
  const workers = values.workers ? [`--workers=${values.workers}`] : [];
  // On a PC, one heavy job at a time on the machine (lock.ts); in a GitHub job the long parts each take a runner of their own (fanout.ts, #46).
  const onRunners = fanOut();
  if (!dry && !onRunners) takeGateLock(`release --finish (${subject})`, { cwd: top, skip: values['no-lock'] === true });
  const port = await freePort(readWorktreeInfo(top)?.e2ePort ?? 4174);
  const node = (args: readonly string[], env?: Record<string, string>) => run(process.execPath, args, { cwd: top, env });
  // The pictures this tree names: the gate starts node itself, past npm's pre-scripts.
  if (!dry && !fetchAssets(top)) fail('The client\'s pictures could not be fetched (npm run assets:fetch).');

  // The full balance report: every block the tree's balance script knows, the heavy ones included. Information, never a failure.
  const blocks = skipBalance || dry ? [] : (knownBlocks(top) ?? []);
  if (!skipBalance && !dry && blocks.length === 0) console.log('\n(the balance script could not list its blocks: the full report is skipped)');
  const out = join(top, 'local', 'workflow', `full-v${state.version}.json`);
  const highest = nextVersion({ tags: tagsHere(), changelogTop: mainChangelogTop(), bump: 'minor' }).highest;
  // The previous tag, and the blocks its own balance script knows: what its full run must hold, and all it can be asked to measure.
  const tag = tagOfVersion(tagsHere(), highest);
  const tagSha = blocks.length && tag ? capture('git', ['rev-parse', `refs/tags/${tag}^{commit}`], { cwd: top }).out || null : null;
  const tagBlocks = tagSha ? inTree(tagSha, knownBlocks) : null;
  const previousFile = previousFullRun(existsSync(join(top, 'local', 'workflow')) ? readdirSync(join(top, 'local', 'workflow')) : [], highest, tagBlocks, (name) => {
    try {
      return readSnapshot(join(top, 'local', 'workflow', name)).blocks.map((b) => b.id);
    } catch {
      return null;
    }
  });
  const prevBlocks = previousBlocks(blocks, tagBlocks);
  if (blocks.length && !tagBlocks) console.log(`\n(v${highest}'s tag cannot list its blocks: no previous full run is used, the committed refs serve as the before)`);
  let results: PartResult[] = [];
  let prevSha: string | null = null;
  /** The previous tag was measured in this run and left its snapshot. */
  let prevMeasured = false;

  const gate: (readonly [string, () => number])[] = [['check (tsc)', () => node(NODE_STEPS.checkApp) || node(NODE_STEPS.checkSim)]];
  if (skipE2e) console.log('\n!!! e2e SKIPPED (--skip-e2e): only for a version that touches no code the e2e plays (docs, tooling). !!!');
  if (onRunners) {
    const label = `cut v${state.version}`;
    const sides: Side[] = [{ name: 'head', sha: treeOf(), parts: [...unitParts('all'), ...(skipE2e ? [] : e2eParts('all')), ...(blocks.length ? balanceParts(blocks, label, true) : [])] }];
    // With no complete previous full run (a fresh runner, or a run that lost blocks), the previous tag is measured in the same run, so there is a true before.
    prevSha = !previousFile && prevBlocks.length ? tagSha : null;
    if (prevSha) sides.push({ name: 'prev', sha: prevSha, parts: balanceParts(prevBlocks, `${label} (v${highest})`, shardable(top, prevSha)) });
    gate.push([
      `unit tests${skipE2e ? '' : ', the full e2e'}${blocks.length ? ' and the full balance report' : ''} on GitHub's runners (${sides.map((s) => `${s.name}: ${s.parts.length} parts`).join('; ')})`,
      () => {
        try {
          results = runSides(sides, { cwd: top, timeoutMin: CUT_GATE_MIN });
        } catch (e) {
          console.error((e as Error).message);
          return 1;
        }
        console.log(`\n${resultLines(results).join('\n')}`);
        // Only the unit and e2e parts of the cut itself can fail it.
        return resultsOf(results, 'head').filter((r) => r.part.kind !== 'balance').every((r) => r.ok) ? 0 : 1;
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

  // The balance report's numbers, for the pull request's `## Measured`.
  let balance: Balance;
  if (skipBalance) {
    console.log('\n!!! The full balance report is SKIPPED (--no-balance): the pull request says so. !!!');
    balance = { skipped: true, baseline: null, lines: [], crashed: [] };
  } else if (dry) {
    console.log(`\n=== the full balance report ===\n[dry-run] skipped (every block of tools/balance.ts --list into ${out}, compared with the previous version's full run, else the refs)`);
    balance = { skipped: false, baseline: null, lines: ['(dry run)'], crashed: [] };
  } else {
    mkdirSync(join(top, 'local', 'workflow'), { recursive: true });
    let ran = false;
    if (onRunners) {
      const mine = resultsOf(results, 'head').filter((r) => r.part.kind === 'balance');
      const usable = usableParts(mine);
      ran = usable.length > 0 && takeSnapshot(usable, blocks, out, top);
      if (prevSha) {
        const prevOut = join(top, 'local', 'workflow', `full-v${highest}.json`);
        const theirs = usableParts(resultsOf(results, 'prev').filter((r) => r.part.kind === 'balance'));
        const done = theirs.length > 0 && inTree(prevSha, (tree) => takeSnapshot(theirs, prevBlocks, prevOut, tree));
        prevMeasured = done === true;
        console.log(done ? `\nThe previous version's full run: ${prevOut}` : "\n(the previous tag's balance run left no snapshot: the committed refs serve as the before)");
      }
    } else {
      console.log('\n=== the full balance report (information) ===');
      const t = Date.now();
      // The gate lock is held by this process: the report does not wait for it again.
      const r = capture(process.execPath, ['tools/balance.ts', '--blocks', blocks.join(','), '--json', out, '--label', `cut v${state.version}`, '--no-lock'], { cwd: top });
      if (r.code !== 0) console.log(r.out.split(/\r?\n/).filter((l) => !l.startsWith('::')).slice(-30).join('\n'));
      ran = r.code === 0 && existsSync(out);
      console.log(`the full balance report: ${secs(Date.now() - t)}`);
    }
    // A file that was refused above and not replaced stays unused: the committed refs serve.
    const prev = previousFile ?? (prevMeasured ? `full-v${highest}.json` : null);
    balance = ran
      ? compareFull(out, prev ? { file: join(top, 'local', 'workflow', prev), version: highest } : null, blocks)
      : { skipped: false, baseline: null, lines: [], crashed: blocks.length ? blocks : ['(the balance script listed no block)'] };
    balance.timedOut = timedOutBlocks(resultsOf(results, 'head'));
    console.log(`\n${cutMeasured(balance)}`);
  }
  state.measured = cutMeasured(balance);
  writeFile(stateFile('ga-release.json'), `${JSON.stringify(state)}\n`);

  // The design notes of the folded fragments, kept before they go (a rerun that only pushes reads them back).
  const fragments = readFragments(top).filter((f) => state.folded.includes(f.name));
  const problems = fragmentProblems(fragments);
  if (problems.length) fail(`The fragments are malformed:\n${problems.join('\n')}`);
  const notes = foldNotes(fragments);
  writeFile(stateFile('ga-release-notes.json'), `${JSON.stringify(notes)}\n`);

  // Only the folded folders go: a landing that reached main during the cut keeps its fragment for the next version.
  const gone = state.folded.map((f) => `${FRAGMENT_ROOT}/${f}`);
  if (dry) console.log(`[dry-run] git rm -r ${gone.join(' ')}; git add src/ui/changelog.ts`);
  else {
    git(['rm', '-r', '-q', '--ignore-unmatch', '--', ...gone], top);
    for (const g of gone) rmSync(join(top, g), { recursive: true, force: true });
    // `release/next/` itself goes only when empty: git has no empty folders, and the husk would stay in the working tree.
    pruneEmptyDirs([join(top, FRAGMENT_ROOT), dirname(join(top, FRAGMENT_ROOT))]);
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
    return;
  }
  push(state, subject, entry.sections, notes);
}

/** The milestone `name`, made when no one has. */
function ensureMilestone(name: string): void {
  const milestones = JSON.parse(ghRead(['api', 'repos/{owner}/{repo}/milestones?state=all&per_page=100']) || '[]') as { title: string }[];
  if (!milestones.some((m) => m.title === name)) remote('gh', ['api', 'repos/{owner}/{repo}/milestones', '-X', 'POST', '-f', `title=${name}`]);
}

function push(state: CutState, title: string, sections: ReturnType<typeof changelogTop>['sections'], notes: NoteSection[]): void {
  remote('git', ['push', '-u', 'origin', state.branch]);
  const milestone = `v${state.version}`;
  ensureMilestone(milestone);
  const body = cutBody({ sections, notes, carried: state.carried, measured: state.measured ?? null });
  const tmp = mkdtempSync(join(tmpdir(), 'ga-pr-'));
  const bodyFile = join(tmp, 'body.md');
  writeFileSync(bodyFile, body);
  console.log(`\nPR body:\n${body}`);
  const url = remote('gh', ['pr', 'create', '--base', 'main', '--head', state.branch, '--title', title, '--body-file', bodyFile, '--milestone', milestone]);
  rmSync(tmp, { recursive: true, force: true });
  if (url) console.log(`\nPR: ${url}\nWhen CI is green: npm run release -- --land`);
}

/* ---------- 3. land ---------- */

/** The pull request a commit of main merged, or null (a read: it runs in a dry run too). */
function prOf(sha: string): number | null {
  const r = capture('gh', ['api', `repos/{owner}/{repo}/commits/${sha}/pulls`, '--jq', '.[0].number'], { cwd: top });
  const n = Number(r.out);
  return r.code === 0 && Number.isInteger(n) && n > 0 ? n : null;
}

/** A write to one issue that never stops the cut: the failure is said, the next issue goes on. */
function tryGh(args: readonly string[]): void {
  const shown = `gh ${args.map((a) => (/[\s"]/.test(a) ? JSON.stringify(a) : a)).join(' ')}`;
  if (dry) return console.log(`[dry-run] ${shown}`);
  console.log(`$ ${shown}`);
  const r = capture('gh', args, { cwd: top });
  if (r.code !== 0) console.log(`  failed (the cut goes on): ${r.out.split(/\r?\n/)[0]}`);
}

async function stage3(branchArg: string | undefined): Promise<void> {
  const t0 = Date.now();
  const branch = branchArg ?? currentBranch(top);
  const named = /^release\/v(\d+\.\d+\.\d+)$/.exec(branch);
  if (!named) fail(`${branch}: --land takes a cut's branch release/vX.Y.Z (pass it, or switch to it).`);
  const version = named![1];
  const tag = `v${version}`;
  const existing = capture('gh', ['pr', 'view', branch, '--json', 'number,title,body,headRefName,state,url'], { cwd: top });
  // A dry run before --push has no pull request yet: the one --push would open stands in.
  let pr = dry && existing.code !== 0 ? { number: 0, title: `${tag}: <title>`, body: '', headRefName: branch, state: 'OPEN', url: '<the pull request>' } : viewPr(branch);
  const m = parseVersionSubject(pr.title);
  if (!m || m.version !== version) fail(`The PR title « ${pr.title} » is not « ${tag}: <title> » (${branch}).`);
  if (pr.state !== 'OPEN') fail(`${pr.url} is ${pr.state}.`);
  console.log(`PR #${pr.number} ${pr.title}\n${pr.url}`);

  // CI, then the land lock, then the guards: one landing or cut at a time from here through the merge. A main that moved is caught up
  // with (the cut's own commit moves no code: only game code that landed meanwhile asks for the e2e again).
  for (let round = 0; ; round++) {
    waitChecks(pr);
    guardStop();
    await takeLandLock(branch);
    git(['fetch', 'origin', '--tags'], top);
    // A version that is no longer the next one is a hard failure, not a path.
    const stale = staleCut({ version, tags: tagsHere(), next: versionNow(mainChangelogTop(), bumpFromVersion(version)).next });
    if (stale) fail(stale);
    const base = git(['merge-base', 'HEAD', 'origin/main'], top);
    if (base === git(['rev-parse', 'origin/main'], top)) break;
    const gained = git(['diff', '--name-only', base, 'origin/main'], top).split(/\r?\n/).filter(Boolean);
    const landings: Landing[] = parseLanded(git(['log', '--first-parent', '--format=%H%x09%s', `${base}..origin/main`], top)).map((l) => ({ ...l, pr: prOf(l.sha) }));
    console.log(`origin/main moved since the cut's base: ${landings.length} landing${landings.length === 1 ? '' : 's'} (${gained.length} paths).`);
    if (round >= MOVED_ROUNDS) fail(`main moved ${MOVED_ROUNDS} times under ${branch}: rerun --land when it is quieter.`);
    if (rebaseInProgress(top)) fail('A rebase is already stopped here: resolve it (git rebase --continue), then rerun --land.');
    if (dry) console.log('[dry-run] git rebase origin/main');
    else {
      console.log('$ git rebase origin/main');
      const r = capture('git', ['rebase', 'origin/main'], { cwd: top });
      if (r.code !== 0) {
        console.error(r.out);
        if (rebaseInProgress(top)) {
          console.error('The rebase on origin/main stopped on a conflict: resolve it (git rebase --continue), then rerun --land.');
          process.exit(REBASE_EXIT);
        }
        fail('The rebase on origin/main failed.');
      }
    }
    // What reached main meanwhile is in the tagged commit's code and in the next version's player lines: the body says so.
    const body = withLanded(pr.body, landings);
    const tmp = mkdtempSync(join(tmpdir(), 'ga-pr-'));
    const bodyFile = join(tmp, 'body.md');
    writeFileSync(bodyFile, body);
    remote('gh', ['pr', 'edit', String(pr.number), '--body-file', bodyFile]);
    rmSync(tmp, { recursive: true, force: true });
    pr = { ...pr, body };
    if (mainGainedGame(gained, touchesGame)) await e2eAgain();
    else console.log('No e2e: what main gained touches no game code (CI runs check and the unit tests).');
    remote('git', ['push', '--force-with-lease', 'origin', branch]);
    if (dry) break;
    pr = viewPr(branch);
  }

  mergePr(pr);
  followMain();

  // The tag is made by the Action after the push to main; the land lock is held until it is fetched.
  if (dry) console.log(`[dry-run] wait for the tag ${tag} (git fetch --tags, up to 2 min)`);
  else {
    let found = false;
    for (let i = 0; i < 12 && !found; i++) {
      git(['fetch', '--tags', 'origin'], main);
      found = tagOfVersion(git(['tag', '-l', 'v*'], main).split(/\r?\n/), version) !== null;
      if (!found) await new Promise((r) => setTimeout(r, 10_000));
    }
    console.log(found ? `tag ${tag} fetched` : `The tag ${tag} did not appear in 2 minutes: look at the Actions tab (tag.yml), then git fetch --tags.`);
  }

  // The issues the cut carried (read back from the pull request's body: a fresh clone has no state): the milestone and one comment each.
  const carried = parseCarried(pr.body);
  for (const n of carried) {
    tryGh(['issue', 'edit', String(n), '--milestone', tag]);
    // The pipeline's one writer of comments (it adds the link to this run); it never throws.
    const said = postComment(n, shippedComment(version, pr.url), { dry, cwd: top });
    if (!said.ok) console.log(`  the comment on #${n} failed (the cut goes on): ${said.error.trim().split(/\r?\n/)[0]}`);
  }
  if (!carried.length) console.log('(the cut carried no issue)');

  const milestones = JSON.parse(ghRead(['api', 'repos/{owner}/{repo}/milestones?state=all&per_page=100']) || '[]') as { title: string; number: number }[];
  const ms = milestones.find((x) => x.title === tag);
  if (ms) remote('gh', ['api', `repos/{owner}/{repo}/milestones/${ms.number}`, '-X', 'PATCH', '-f', 'state=closed']);
  else console.log(`(no milestone ${tag} to close)`);
  console.log(`\nCut in ${secs(Date.now() - t0)}: ${tag}. The decisions are in the PR description and in the squash commit's body (git log).`);
}

/** The whole e2e again on a rebased tree: GitHub's runners in a job (the gate's own fan-out), else this machine, under the gate lock. */
async function e2eAgain(): Promise<void> {
  const onRunners = fanOut();
  if (dry) return console.log('[dry-run] the full e2e again: main gained game code');
  if (!fetchAssets(top)) fail("The client's pictures could not be fetched (npm run assets:fetch).");
  console.log('\n=== e2e, full, after the rebase (main gained game code) ===');
  const t = Date.now();
  if (onRunners) {
    try {
      const results = runParts(e2eParts('all'), { cwd: top });
      console.log(`\n${resultLines(results).join('\n')}`);
      if (!results.every((r) => r.ok)) fail('The e2e failed after the rebase: nothing is pushed.');
    } catch (e) {
      fail(`The e2e could not run: ${(e as Error).message}`);
    }
  } else {
    takeGateLock('release --land (e2e)', { cwd: top, skip: values['no-lock'] === true });
    const port = await freePort(readWorktreeInfo(top)?.e2ePort ?? 4174);
    if (run(process.execPath, [...NODE_STEPS.e2e], { cwd: top, env: { E2E_PORT: String(port) } }) !== 0) fail('The e2e failed after the rebase: nothing is pushed.');
  }
  console.log(`e2e: ${secs(Date.now() - t)}`);
}

if (values.unlock) unlock(positionals[0]);
else if (values.land) await stage3(positionals[0]);
else if (values.finish) await stage2();
else stage1();
