import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  bumpOf,
  mainBeforeFile,
  parseVersionSubject,
  versionTags,
  changelogEntry,
  changelogTop,
  closedIssues,
  decisionProblems,
  ensureFragment,
  foldFragments,
  foldNotes,
  fragmentProblems,
  freePort,
  insertChangelogDraft,
  laneOf,
  lanesOf,
  lockVerdict,
  lockWaitLine,
  ancestorsFor,
  mainBeforeGradeLines,
  mainBeforeMissingLines,
  mainBeforeNotes,
  mainBeforePick,
  mainBeforePicks,
  mainBeforeName, mainBeforeSets,
  missingMainBefores,
  nextVersion,
  parseMainBefore,
  parseFragment,
  parseLock,
  parseNotes,
  parseWorktrees,
  prBody,
  recordedIssues,
  stripCloses,
  TITLE_MARKER,
  upperDrive,
  worktreePath,
} from '../../tools/workflow/lib.ts';
import { attempt, checksVerdict, excludeLines, followNote, staleMainBefores } from '../../tools/workflow/lib.ts';
import { balanceParts, e2eParts, fanOut, flakyOfGate, flakyTests, GATE_WORKFLOW, mergeSnapshots, parsePart, partCommand, readResults, resultLines, resultsOf, shardGroups, SHARDED, REST_SHARDS, PART_LIMIT_MIN, CUT_GATE_MIN, sideParts, unitParts, type Part } from '../../tools/workflow/fanout.ts';
import { mainSideOf } from '../../tools/workflow/gate-run.ts';
import { inShard, parseShard, readRaws, writeRaws } from '../../tools/balance/run.ts';
import type { Snapshot } from '../../tools/balance/report.ts';

describe('workflow: the next version', () => {
  it('is the bump of the highest of the tags (vX.Y.Z, or the legacy vNN as 0.NN.0) and the changelog', () => {
    const r = nextVersion({ tags: ['v100', 'v122', 'v99', 'nope', 'v122-rc'], changelogTop: '0.121.0', bump: 'minor' });
    expect(r).toEqual({ next: '0.123.0', highest: '0.122.0', tags: '0.122.0', changelog: '0.121.0', bump: 'minor' });
    expect(nextVersion({ tags: ['v10'], changelogTop: '0.124.0', bump: 'minor' }).next).toBe('0.125.0');
    expect(nextVersion({ tags: [], changelogTop: '0.3.0', bump: 'minor' }).next).toBe('0.4.0');
    expect(nextVersion({ tags: [], changelogTop: '0.0.0', bump: 'fix' }).next).toBe('0.0.1');
  });

  it('walks from today’s top, 0.176.0: a fix, a minor and a major', () => {
    const base = { tags: ['v175', 'v176'], changelogTop: '0.176.0' };
    expect(nextVersion({ ...base, bump: 'minor' }).next).toBe('0.177.0');
    expect(nextVersion({ ...base, bump: 'fix' }).next).toBe('0.176.1');
    expect(nextVersion({ ...base, bump: 'major' }).next).toBe('1.0.0');
  });

  it('orders semantically, with both kinds of tag side by side', () => {
    // 0.177.0 is past v176 (0.176.0) and past v9; 0.177.10 is past 0.177.9 (not the text order).
    expect(nextVersion({ tags: ['v176', 'v0.177.0', 'v9'], changelogTop: '0.176.0', bump: 'minor' }).next).toBe('0.178.0');
    expect(nextVersion({ tags: ['v0.177.9', 'v0.177.10'], changelogTop: '0.177.0', bump: 'fix' }).next).toBe('0.177.11');
    // A changelog ahead of the tags (the branch is not tagged yet) wins.
    expect(nextVersion({ tags: ['v176'], changelogTop: '0.177.2', bump: 'fix' }).next).toBe('0.177.3');
    // After a major, a minor starts over its fix count.
    expect(nextVersion({ tags: ['v1.4.7'], changelogTop: '0.177.0', bump: 'minor' }).next).toBe('1.5.0');
    // The old state of a changelog read as a bare number is the legacy form too.
    expect(nextVersion({ tags: [], changelogTop: 176, bump: 'minor' }).next).toBe('0.177.0');
  });

  it('chooses the bump from the fragments’ lines: all corrections is a fix, anything else a minor, a major only on request', () => {
    const fixes = [{ head: 'Corrections', items: ['Un bug.'] }];
    const changes = [{ head: 'Changements', items: ['Une chose.'] }];
    expect(bumpOf(fixes)).toBe('fix');
    expect(bumpOf(changes)).toBe('minor');
    expect(bumpOf([...changes, ...fixes])).toBe('minor');
    expect(bumpOf([{ head: 'Nouveautés', items: ['Neuf.'] }])).toBe('minor');
    // An unheaded line is « Changements » (parseFragment): a minor.
    expect(bumpOf(foldFragments([{ name: 'a', changelog: '- Une ligne.\n' }]))).toBe('minor');
    expect(bumpOf(foldFragments([{ name: 'a', changelog: '## Corrections\n- Un bug.\n- Un autre.\n' }]))).toBe('fix');
    expect(bumpOf(foldFragments([{ name: 'a', changelog: '## Corrections\n- Un bug.\n' }, { name: 'b', changelog: '## Changements\n- Neuf.\n' }]))).toBe('minor');
    // --major is the owner's call, whatever the lines say.
    expect(bumpOf(fixes, true)).toBe('major');
    expect(bumpOf(changes, true)).toBe('major');
    // No line at all takes no version (the release decides that before it bumps): not a fix.
    expect(bumpOf([])).toBe('minor');
  });

  it('reads a version commit’s subject and a pull request’s title, legacy or not', () => {
    expect(parseVersionSubject('v0.177.0: Semantic versions')).toEqual({ version: '0.177.0', tag: 'v0.177.0', title: 'Semantic versions' });
    expect(parseVersionSubject('v176: Faster climb')).toEqual({ version: '0.176.0', tag: 'v176', title: 'Faster climb' });
    expect(parseVersionSubject('v1.2.3: x: y')).toMatchObject({ version: '1.2.3', title: 'x: y' });
    expect(parseVersionSubject('Pipeline: the review')).toBeNull();
    expect(parseVersionSubject('v1.2: nope')).toBeNull();
    expect(parseVersionSubject('v0.177.0 no colon')).toBeNull();
  });

  it('keeps the version tags and drops the other ones', () => {
    expect(versionTags(['v176', 'v0.177.0', 'v1.0.0-rc', 'nope', ' v5 ', 'v1.2'])).toEqual(['0.176.0', '0.177.0', '0.5.0']);
  });
});

describe('workflow: paths, worktrees and ports', () => {
  it('upper-cases the drive letter', () => {
    expect(upperDrive('c:\\Users\\x')).toBe('C:\\Users\\x');
    expect(upperDrive('C:\\Users\\x')).toBe('C:\\Users\\x');
    expect(upperDrive('/home/x')).toBe('/home/x');
  });

  it('parses git worktree list --porcelain', () => {
    const wts = parseWorktrees(
      'worktree C:/dev/repo\nHEAD abc123\nbranch refs/heads/feat/a\n\nworktree C:/dev/repo-b\nHEAD def456\nbranch refs/heads/work/b\n\nworktree C:/tmp/head\nHEAD 789\ndetached\n',
    );
    expect(wts.map((w) => w.branch)).toEqual(['feat/a', 'work/b', null]);
    expect(wts.map((w) => w.head)).toEqual(['abc123', 'def456', '789']);
  });

  it('puts a worktree beside the main checkout', () => {
    // Whatever the platform's separators: the sibling folder <main>-<name>.
    expect(worktreePath(resolve('dev', 'repo'), 'x')).toBe(resolve('dev', 'repo-x'));
  });

  it('skips the ports other worktrees hold', async () => {
    const p = await freePort(45123, [45123, 45124]);
    expect(p).toBeGreaterThanOrEqual(45125);
  });

  const SHA_A = 'aaaaaaaaaa1111111111111111111111111111aa';
  const SHA_B = 'bbbbbbbbbb2222222222222222222222222222bb';
  const SHA_C = 'cccccccccc3333333333333333333333333333cc';
  /** Ancestors newest first, the merge-base first: `touching` names the shas whose paths call for the block. */
  const chain = (touching: string[] = [], ...shas: string[]) => (): { sha: string; touches: boolean }[] => shas.map((sha) => ({ sha, touches: touching.includes(sha) }));
  const nameA = mainBeforeName('0.193.0', SHA_A, ['climb']);
  const nameB = mainBeforeName('0.193.0', SHA_B, ['climb']);

  it("names the base's balance run by version, commit and blocks (#170)", () => {
    expect(nameA).toBe('main-v0.193.0@aaaaaaaaaa-climb.json');
    expect(mainBeforeName('0.193.0', SHA_A, ['climb', 'pvp'])).toBe('main-v0.193.0@aaaaaaaaaa-climb+pvp.json');
    expect(parseMainBefore('main-v0.193.0@aaaaaaaaaa-climb+pvp.json')).toEqual({ version: '0.193.0', sha: 'aaaaaaaaaa', blocks: ['climb', 'pvp'] });
    expect(parseMainBefore('main-v0.193.0@aaaaaaaaaa-climb.json.part')).toBeNull();
    expect(parseMainBefore('talent-catchup-before.json')).toBeNull();
    // A full run of a cut is no base: its own name, never parsed here.
    expect(parseMainBefore('full-v0.194.0.json')).toBeNull();
    // The file of one commit and block set, whichever others sit beside it.
    expect(mainBeforeFile([nameB, 'main-v0.193.0@aaaaaaaaaa-climb+pvp.json', nameA], SHA_A, ['climb'])).toBe(nameA);
    expect(mainBeforeFile([nameB], SHA_A, ['climb'])).toBeNull();
    expect(mainBeforeFile(['main-v0.193.0-climb.json'], SHA_A, ['climb'])).toBeNull();
  });

  it('still reads the legacy names (no commit) as sha null: main-v<X.Y.Z>-<blocks>.json and main-vNN-<blocks>.json as 0.NN.0', () => {
    expect(parseMainBefore('main-v0.148.0-climb.json')).toEqual({ version: '0.148.0', sha: null, blocks: ['climb'] });
    expect(parseMainBefore('main-v176-climb.json')).toEqual({ version: '0.176.0', sha: null, blocks: ['climb'] });
    expect(parseMainBefore('main-v176-routes.json')).toEqual({ version: '0.176.0', sha: null, blocks: ['routes'] });
    expect(parseMainBefore('main-v147-climb+pvp.json')).toEqual({ version: '0.147.0', sha: null, blocks: ['climb', 'pvp'] });
  });

  it("picks the base run of the branch's own merge-base: exact, stale with a count, legacy, or none", () => {
    const touching = [SHA_A]; // the merge-base itself touches the block: its own file still includes it, so it is exact
    // exact: the first ancestor has a file.
    expect(mainBeforePick([nameA, nameB], chain(touching, SHA_A, SHA_B)(), 'climb', '0.193.0')).toEqual({ file: nameA, grade: 'exact', sha: 'aaaaaaaaaa', touching: 0 });
    // exact: a commit before the file's that does not touch the block does not make it stale.
    expect(mainBeforePick([nameB], chain([], SHA_A, SHA_B)(), 'climb', '0.193.0')).toMatchObject({ file: nameB, grade: 'exact', touching: 0 });
    // stale: a commit that touches the block lies between the merge-base and the file's commit.
    expect(mainBeforePick([nameB], chain([SHA_A], SHA_A, SHA_B)(), 'climb', '0.193.0')).toEqual({ file: nameB, grade: 'stale', sha: 'bbbbbbbbbb', touching: 1 });
    expect(mainBeforePick([mainBeforeName('0.193.0', SHA_C, ['climb'])], chain([SHA_A, SHA_B], SHA_A, SHA_B, SHA_C)(), 'climb', '0.193.0')).toMatchObject({ grade: 'stale', touching: 2 });
    // the newest file wins over an older one, whatever the order of the directory listing.
    expect(mainBeforePick([nameB, nameA], chain([], SHA_A, SHA_B)(), 'climb', '0.193.0')?.file).toBe(nameA);
    // a file that holds more blocks serves, the one with the fewest first.
    const both = mainBeforeName('0.193.0', SHA_A, ['climb', 'routes']);
    expect(mainBeforePick([both], chain([], SHA_A)(), 'routes', '0.193.0')?.file).toBe(both);
    expect(mainBeforePick([both, nameA], chain([], SHA_A)(), 'climb', '0.193.0')?.file).toBe(nameA);
    // a file of a commit not among the ancestors (another branch's base, a later main) is not the branch's.
    expect(mainBeforePick([nameB], chain([], SHA_A, SHA_C)(), 'climb', '0.193.0')).toBeNull();
    // legacy: a commit-less file of the current version, only when no commit-named file serves; never another version's.
    expect(mainBeforePick(['main-v0.193.0-climb.json'], chain([], SHA_A)(), 'climb', '0.193.0')).toEqual({ file: 'main-v0.193.0-climb.json', grade: 'legacy', sha: null, touching: 0 });
    expect(mainBeforePick(['main-v0.193.0-climb.json'], chain([], SHA_A)(), 'climb', '0.194.0')).toBeNull();
    expect(mainBeforePick(['main-v0.193.0-climb.json', nameB], chain([], SHA_A, SHA_B)(), 'climb', '0.193.0')?.grade).toBe('exact');
    // none, and no ancestors at all (no origin/main): the committed refs then.
    expect(mainBeforePick([], chain([], SHA_A)(), 'climb', '0.193.0')).toBeNull();
    expect(mainBeforePick([nameA], [], 'climb', '0.193.0')).toBeNull();
  });

  it('marks the ancestors a block cares about by scopeOf, and says what a stale or legacy base costs', () => {
    const commits = [
      { sha: SHA_A, paths: ['docs/sim.md'] },
      { sha: SHA_B, paths: ['src/sim/loot.ts'] },
    ];
    expect(ancestorsFor(commits, 'climb')).toEqual([{ sha: SHA_A, touches: false }, { sha: SHA_B, touches: true }]);
    expect(ancestorsFor(commits, 'routes')).toEqual([{ sha: SHA_A, touches: false }, { sha: SHA_B, touches: false }]);
    const picks = mainBeforePicks([mainBeforeName('0.193.0', SHA_C, ['climb']), 'main-v0.193.0-routes.json'], (b) => ancestorsFor([...commits, { sha: SHA_C, paths: [] }], b), '0.193.0', ['climb', 'routes']);
    expect(picks.map((p) => p.pick?.grade)).toEqual(['stale', 'legacy']);
    const lines = mainBeforeGradeLines(picks).join('\n');
    expect(lines).toContain('base run of climb');
    expect(lines).toContain('predates 1 commit of main that touches it');
    expect(lines).toContain('base run of routes');
    expect(lines).toContain('no commit in its name');
    expect(mainBeforeGradeLines([{ block: 'climb', pick: { file: nameA, grade: 'exact', sha: 'aaaaaaaaaa', touching: 0 } }, { block: 'zone', pick: null }])).toEqual([]);
  });

  it("says when the base's run of the climb is missing for the merge-base, and names the command (#178)", () => {
    const one = chain([], SHA_A);
    const files = [nameA, mainBeforeName('0.193.0', SHA_B, ['pvp']), 'aide-hint-7427a23.json'];
    expect(missingMainBefores(files, one, '0.193.0', ['zone', 'climb'])).toEqual([]);
    expect(missingMainBefores([mainBeforeName('0.193.0', SHA_B, ['climb'])], one, '0.193.0', ['zone', 'climb'])).toEqual(['climb']);
    // Only what balance:main makes by default: a light block never asks for a base run.
    expect(missingMainBefores(files, one, '0.193.0', ['zone', 'combat'])).toEqual([]);
    expect(missingMainBefores(files, one, '0.193.0', ['routes', 'climb'])).toEqual(['routes']);
    expect(mainBeforeMissingLines('0.193.0', SHA_A, [])).toEqual([]);
    const text = mainBeforeMissingLines('0.193.0', SHA_A, ['climb']).join('\n');
    expect(text).toContain('local/workflow/main-v0.193.0@aaaaaaaaaa-climb.json is missing');
    expect(text).toContain('`npm run balance:main`');
    expect(text).not.toContain('--blocks');
    // The routes are a default block too, in a file of their own: a bare balance:main makes each one missing.
    const both = mainBeforeMissingLines('0.193.0', SHA_A, ['climb', 'routes']).join('\n');
    expect(both).toContain('local/workflow/main-v0.193.0@aaaaaaaaaa-climb.json, local/workflow/main-v0.193.0@aaaaaaaaaa-routes.json are missing');
    expect(both).toContain('`npm run balance:main` makes them');
    // One list for a gate: the stale ones first, then what is missing.
    const notes = mainBeforeNotes([mainBeforeName('0.193.0', SHA_B, ['climb'])], chain([SHA_A], SHA_A, SHA_B), '0.193.0', SHA_A, ['climb', 'routes']);
    expect(notes[0]).toContain('predates 1 commit');
    expect(notes.join('\n')).toContain('main-v0.193.0@aaaaaaaaaa-routes.json is missing');
  });

  it("names the base's files a gate makes itself: what no exact run holds, the default blocks each in its own file (#54)", () => {
    const blocks = ['zone', 'combat', 'climb', 'bosses', 'routes'];
    const one = chain([], SHA_A);
    expect(mainBeforeSets([], one, '0.193.0', blocks)).toEqual([['climb'], ['routes'], ['zone', 'combat', 'bosses']]);
    expect(mainBeforeSets(['pipeline-progress.json', nameB], one, '0.193.0', ['climb'])).toEqual([['climb']]);
    // A base that is there is not made again, whichever file holds the block.
    const held = [nameA, mainBeforeName('0.193.0', SHA_A, ['zone', 'combat'])];
    expect(mainBeforeSets(held, one, '0.193.0', blocks)).toEqual([['routes'], ['bosses']]);
    expect(mainBeforeSets([...held, mainBeforeName('0.193.0', SHA_A, ['routes']), mainBeforeName('0.193.0', SHA_A, ['bosses'])], one, '0.193.0', blocks)).toEqual([]);
    // A stale base is measured again on main's head, and a legacy one too.
    expect(mainBeforeSets([nameB], chain([SHA_A], SHA_A, SHA_B), '0.193.0', ['climb'])).toEqual([['climb']]);
    expect(mainBeforeSets(['main-v0.193.0-climb.json'], one, '0.193.0', ['climb'])).toEqual([['climb']]);
    // The file it writes is read back as the base of its blocks.
    const name = mainBeforeName('0.193.0', SHA_A, ['zone', 'combat', 'bosses']);
    expect(mainBeforeSets([name], one, '0.193.0', ['zone', 'combat', 'bosses'])).toEqual([]);
  });

  it("measures main beside a lone issue's gate when no exact base serves its blocks, and only then (#54)", () => {
    const one = chain([], SHA_A);
    const sets = mainBeforeSets([], one, '0.193.0', ['climb', 'zone', 'combat']);
    const side = mainSideOf(sets, SHA_A, '0.193.0');
    expect(side).toMatchObject({ name: 'main', sha: SHA_A });
    // The climb on a runner of its own, the light blocks together, all under main's label and the seeds the gate's own blocks play.
    expect(side?.parts.map((p) => p.args)).toEqual([['climb'], ['zone', 'combat']]);
    expect(side?.parts.every((p) => p.kind === 'balance' && p.label === 'main v0.193.0')).toBe(true);
    // Every block has its exact base, no block to run, or no commit to measure: no side.
    expect(mainSideOf(mainBeforeSets([nameA], one, '0.193.0', ['climb']), SHA_A, '0.193.0')).toBeNull();
    expect(mainSideOf([], SHA_A, '0.193.0')).toBeNull();
    expect(mainSideOf(sets, '', '0.193.0')).toBeNull();
    // The gate runs the change and main in one fan-out, keeps main's runs as the base the comparison reads, and fails only on its own.
    const gate = readFileSync('tools/workflow/gate-run.ts', 'utf8');
    expect(gate).toContain("const sides: Side[] = [{ name: 'head', sha: treeOf(dir), parts }];");
    expect(gate).toContain('results = runSides(sides,');
    expect(gate).toContain("takeSnapshot(of, set, join(baseDir, mainBeforeName(version, baseSha, set)))");
    expect(gate).toContain("return own().every((r) => r.ok) ? 0 : 1;");
    expect(gate.indexOf('mainBeforeName(version, baseSha, set)')).toBeLessThan(gate.indexOf('if (takeSnapshot(own(), plan.blocks, snapshot, dir)) compare();'));
  });

  it('writes an empty fragment for a new worktree, and keeps the one its base branch already holds (#173)', () => {
    const dir = mkdtempSync(join(tmpdir(), 'ga-fragment-'));
    try {
      const file = join(dir, 'release', 'next', 'topic', 'changelog.md');
      expect(ensureFragment(dir, 'topic')).toBe('created');
      expect(readFileSync(file, 'utf8')).toBe('');
      // A worktree recreated off a branch that holds the fragment: its lines stay.
      writeFileSync(file, '- Une ligne du joueur.\n');
      expect(ensureFragment(dir, 'topic')).toBe('kept');
      expect(readFileSync(file, 'utf8')).toBe('- Une ligne du joueur.\n');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('workflow: the lanes', () => {
  it('guesses a lane from a path', () => {
    expect(laneOf('src/content/world.json')).toBe('world');
    expect(laneOf('tools/import-cmangos/config.json')).toBe('world');
    expect(laneOf('src/assets/client.json')).toBe('world');
    expect(laneOf('src/sim/zone.ts')).toBe('sim');
    expect(laneOf('tools/balance/report.ts')).toBe('sim');
    expect(laneOf('balance/refs/x.json')).toBe('sim');
    expect(laneOf('src/ui/outing.ts')).toBe('ui');
    expect(laneOf('src/render/stage.ts')).toBe('ui');
    expect(laneOf('src/styles/main.css')).toBe('ui');
    expect(laneOf('tools/workflow/lib.ts')).toBe('tooling');
    expect(laneOf('tests/unit/save/roster.test.ts')).toBe('tooling');
    expect(laneOf('docs/sim.md')).toBe('tooling');
    expect(lanesOf(['src/ui/a.ts', 'docs/x.md', 'src/ui/b.ts', ''])).toEqual(['ui', 'tooling']);
  });

  it('gives the changelog and the fragments no lane', () => {
    expect(laneOf('src/ui/changelog.ts')).toBeNull();
    expect(laneOf('release/next/flow/changelog.md')).toBeNull();
    expect(laneOf('release/next/flow/notes.md')).toBeNull();
    expect(laneOf('src/ui/changelog-view.ts')).toBe('ui');
    expect(lanesOf(['src/ui/changelog.ts', 'release/next/x/notes.md'])).toEqual([]);
    expect(lanesOf(['src/ui/changelog.ts', 'src/sim/zone.ts'])).toEqual(['sim']);
  });
});

describe('workflow: the fragments', () => {
  it('puts items before any heading under Changements', () => {
    expect(parseFragment('- Un.\n- Deux.\n')).toEqual({ sections: [{ head: 'Changements', items: ['Un.', 'Deux.'] }], errors: [] });
  });

  it('reads the two headings, an indented continuation, and an empty file', () => {
    const r = parseFragment('## Corrections\n- Un bug\n  sur deux lignes.\n\n## Changements\n- Autre.\n');
    expect(r.errors).toEqual([]);
    expect(r.sections).toEqual([
      { head: 'Changements', items: ['Autre.'] },
      { head: 'Corrections', items: ['Un bug sur deux lignes.'] },
    ]);
    expect(parseFragment('')).toEqual({ sections: [], errors: [] });
    expect(parseFragment('\n  \n').sections).toEqual([]);
  });

  it('reports a bad heading, an empty item and stray text', () => {
    const r = parseFragment('## Nouveautés\n- ok\n-  \nplain text\n');
    expect(r.errors).toHaveLength(3);
  });

  it('folds all the fragments into one list of sections, in folder-name order', () => {
    const sections = foldFragments([
      { name: 'b', changelog: '- B1.\n## Corrections\n- B2.\n' },
      { name: 'a', changelog: '- A1.\n' },
      { name: 'c', changelog: '' },
    ]);
    expect(sections).toEqual([
      { head: 'Changements', items: ['A1.', 'B1.'] },
      { head: 'Corrections', items: ['B2.'] },
    ]);
    expect(foldFragments([{ name: 'a', changelog: '' }])).toEqual([]);
  });

  it('finds the issues a text closes', () => {
    expect(closedIssues(['Closes #12', 'fixes #3 and resolved #12', 'see #99'])).toEqual([3, 12]);
  });
});

describe('workflow: the design notes', () => {
  const NOTES = '## Decisions\n\n- Move the design into docs/design/.\n  the owner: « the vault is frozen ».\n\n## Open\n\n- Which block to pin? See #12.\n';

  it('reads the five headings, in any order, free Markdown under them', () => {
    const r = parseNotes('## Measured\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n## Rejected\n\n- An idea, because.\n');
    expect(r.errors).toEqual([]);
    expect(r.sections.map((x) => x.head)).toEqual(['Rejected', 'Measured']);
    expect(r.sections[1].body).toContain('| 1 | 2 |');
    expect(parseNotes('').sections).toEqual([]);
    expect(parseNotes(NOTES).sections).toEqual([
      { head: 'Decisions', body: '- Move the design into docs/design/.\n  the owner: « the vault is frozen ».' },
      { head: 'Open', body: '- Which block to pin? See #12.' },
    ]);
  });

  it('refuses an unknown or repeated heading and text before any heading, but not a heading inside a fence', () => {
    expect(parseNotes('## Ideas\n- x\n').errors).toHaveLength(1);
    expect(parseNotes('## Open\n- a\n## Open\n- b\n').errors).toHaveLength(1);
    expect(parseNotes('Some intro.\n## Open\n- a\n').errors).toHaveLength(1);
    expect(parseNotes('## Decisions\n```md\n## not a heading\n```\n').errors).toEqual([]);
  });

  it('folds every fragment under the same headings, in folder-name order, a heading with nothing left out', () => {
    const folded = foldNotes([
      { name: 'b', notes: '## Decisions\n- B.\n## Measured\n- 3 s.\n' },
      { name: 'a', notes: '## Decisions\n- A.\n' },
      { name: 'c', notes: '' },
    ]);
    expect(folded).toEqual([
      { head: 'Decisions', body: '- A.\n\n- B.' },
      { head: 'Measured', body: '- 3 s.' },
    ]);
    expect(foldNotes([{ name: 'a', notes: '' }])).toEqual([]);
  });

  it('refuses a vault folder, naming where the notes go now', () => {
    const base = { name: 'x', changelog: '', notes: '' };
    expect(fragmentProblems([{ ...base, hasVault: false }])).toEqual([]);
    const p = fragmentProblems([{ ...base, hasVault: true }]);
    expect(p).toHaveLength(1);
    expect(p[0]).toContain('notes.md');
    expect(p[0]).toContain('docs/design/decisions');
    expect(fragmentProblems([{ ...base, changelog: '## Bad\n', notes: '## Bad\n', hasVault: false }])).toHaveLength(2);
  });
});

describe('workflow: the changelog draft', () => {
  const FILE = [
    '/* header */',
    'export interface Release { version: string }',
    '',
    'export const CHANGELOG: readonly Release[] = [',
    '  {',
    "    version: '0.122.0',",
    "    date: '2026-11-12',",
    "    title: 'L’effet d\\'un titre',",
    '    sections: [',
    '      {',
    "        head: 'Changements',",
    '        items: [',
    "          'Une ligne.',",
    "          'Une autre, avec l\\'apostrophe.',",
    '        ],',
    '      },',
    '    ],',
    '  },',
    '  {',
    "    version: '0.121.0',",
    "    date: '2026-11-11',",
    "    title: 'Avant',",
    '    sections: [],',
    '  },',
    '];',
    '',
  ].join('\n');

  it('formats an entry like the existing ones, and a version with no lines as sections: []', () => {
    expect(changelogEntry({ version: '0.123.0', date: '2026-11-13', title: TITLE_MARKER, sections: [] })).toBe(
      ['  {', "    version: '0.123.0',", "    date: '2026-11-13',", "    title: '<<TITLE>>',", '    sections: [],', '  },'].join('\n'),
    );
    const e = changelogEntry({ version: '0.123.0', date: '2026-11-13', title: 'T', sections: [{ head: 'Corrections', items: ["Elle n'oublie plus."] }] });
    expect(e).toContain("          'Elle n\\'oublie plus.',");
    expect(e).toContain("        head: 'Corrections',");
  });

  it('inserts the draft on top, and the result reads back', () => {
    const entry = changelogEntry({ version: '0.123.0', date: '2026-11-13', title: TITLE_MARKER, sections: [{ head: 'Changements', items: ['Neuf.'] }] });
    const out = insertChangelogDraft(FILE, entry);
    expect(out.indexOf("version: '0.123.0'")).toBeLessThan(out.indexOf("version: '0.122.0'"));
    expect(out.startsWith('/* header */')).toBe(true);
    expect(changelogTop(out)).toEqual({ version: '0.123.0', date: '2026-11-13', title: TITLE_MARKER, sections: [{ head: 'Changements', items: ['Neuf.'] }] });
    expect(() => insertChangelogDraft('nothing here', entry)).toThrow(/CHANGELOG/);
  });

  it('reads the top entry of a changelog, escapes included', () => {
    expect(changelogTop(FILE)).toEqual({
      version: '0.122.0',
      date: '2026-11-12',
      title: "L’effet d'un titre",
      sections: [{ head: 'Changements', items: ['Une ligne.', "Une autre, avec l'apostrophe."] }],
    });
  });

  it('reads a top entry written the old way, `version: 122`, as 0.122.0', () => {
    expect(changelogTop(FILE.replace("version: '0.122.0',", 'version: 122,')).version).toBe('0.122.0');
    expect(changelogTop(FILE.replace("version: '0.122.0',", "version: '1.2.3',")).version).toBe('1.2.3');
  });

  it('keeps the file’s CRLF line endings', () => {
    const crlf = FILE.replace(/\n/g, '\r\n');
    const out = insertChangelogDraft(crlf, changelogEntry({ version: '0.123.0', date: 'd', title: 't', sections: [] }));
    expect(out.replace(/\r\n/g, '')).not.toContain('\n');
  });
});

describe('workflow: the pull request body', () => {
  it('says so when players see nothing, then the notes by heading, then the issues', () => {
    const notes = foldNotes([{ name: 'a', notes: '## Open\n- Pin it? #7\n\n## Decisions\n- Docs, not the vault.\n' }]);
    const b = prBody({ sections: [], notes, closes: [4, 9] });
    expect(b).toContain('## Summary\n\nNo player-visible change.');
    expect(b).not.toContain('<details>');
    expect(b.indexOf('## Decisions')).toBeLessThan(b.indexOf('## Open'));
    expect(b.indexOf('## Summary')).toBeLessThan(b.indexOf('## Decisions'));
    expect(b).not.toContain('## Rejected');
    expect(b).not.toContain('## Measured');
    expect(b.trimEnd().endsWith('Closes #4\nCloses #9')).toBe(true);
  });

  it("keeps the fragments' summaries (merged, first) and never copies the player's French lines", () => {
    const notes = foldNotes([
      { name: 'b', notes: '## Decisions\n- B.\n\n## Summary\n- Second.\n' },
      { name: 'a', notes: '## Summary\n- First.\n' },
    ]);
    const b = prBody({ sections: [{ head: 'Corrections', items: ['Un bug.'] }], notes, closes: [] });
    expect(b.startsWith('## Summary\n\n- First.\n\n- Second.\n\n## Decisions')).toBe(true);
    expect(b).not.toContain('Un bug.');
    expect(b).not.toContain('Rien de visible');
  });

  it('prints each closed issue once, even when a fragment wrote its Closes lines in its notes', () => {
    const text = '## Summary\n- The lock.\n\nCloses #4\n- Closes #9, closes #12\n\n## Open\nCloses #13.\n';
    const notes = foldNotes([{ name: 'a', notes: text }]);
    const b = prBody({ sections: [], notes, closes: closedIssues([text]) });
    expect(b.match(/#4\b/g)).toHaveLength(1);
    expect(b.match(/#9\b/g)).toHaveLength(1);
    expect(b).not.toContain('## Open'); // a section holding only Closes lines is left out
    expect(b.trimEnd().endsWith('Closes #4\nCloses #9\nCloses #12\nCloses #13')).toBe(true);
    // A sentence that mentions closing an issue is prose, and stays.
    expect(stripCloses('- This closes #4 for good, see below.\nCloses #5')).toBe('- This closes #4 for good, see below.');
  });

  it('generates one Summary line when no fragment has one and players see changes', () => {
    const b = prBody({ sections: [{ head: 'Corrections', items: ['Un bug.'] }], notes: [], closes: [] });
    expect(b).toContain('Player-visible changes: see the in-game changelog entry in `src/ui/changelog.ts` (French, shown to players).');
    expect(b).not.toContain('Un bug.');
    expect(b).not.toContain('Rien de visible');
  });
});

describe('workflow: the decided issues', () => {
  const answer = '**Decided (the owner, 2026-11-13): option 1, keep it.**\n\nWhy.';
  const issue = (number: number, labels: string[], comments: string[] = []) => ({ number, title: `#${number}`, labels, comments });

  it('reads an entry dated line as recorded, not a mere mention', () => {
    const page = [
      '- The quest frames keep their 3.5 s.',
      '  13 Nov 2026 (issue #70, closed).',
      '  10-11 Nov 2026 (issue #5, to build).',
      '  (Reversed on 13 Nov 2026 by issues #27 and #67, see below.)',
      '  It ties in with #1 once it lands.',
    ].join('\n');
    expect([...recordedIssues([page])].sort((a, b) => a - b)).toEqual([5, 70]);
  });

  it('flags an answer without the label, still labelled decision, or recorded nowhere', () => {
    const issues = [
      issue(9, ['task'], [answer]), // all done: answered, made a task
      issue(3, ['area: ui'], ['a question', answer]), // answered, no label, not recorded
      issue(4, ['decision', 'decided'], [answer]), // the old label left
      issue(5, ['decided']), // labelled by hand, not recorded
      issue(6, ['task'], ['Decided by someone else']), // no answer of the owner's
      issue(7, ['decision']), // waiting
      issue(8, ['task', 'decided'], [answer]), // a task that kept `decided`
    ];
    expect(decisionProblems(issues, new Set([9, 4, 8])).map((p) => `${p.number} ${p.kind}`)).toEqual([
      '3 unlabelled',
      '3 unrecorded',
      '4 still-decision',
      '5 unrecorded',
      '8 still-decided',
    ]);
  });

  it('finds nothing when the bookkeeping is up to date', () => {
    expect(decisionProblems([issue(1, ['decided'], [answer]), issue(2, ['bug'])], new Set([1]))).toEqual([]);
  });
});

describe('workflow: the gate lock', () => {
  const lock = { pid: 4242, cmd: 'integrate walk --into feat/the-walk', dir: 'C:\\repo-walk', since: 1_000_000 };

  it('reads a lock file, and nothing from a torn or foreign one', () => {
    expect(parseLock(JSON.stringify(lock))).toEqual(lock);
    expect(parseLock('')).toBeNull();
    expect(parseLock('{"pid":42')).toBeNull();
    expect(parseLock('null')).toBeNull();
    expect(parseLock(JSON.stringify({ ...lock, pid: 0 }))).toBeNull();
    expect(parseLock(JSON.stringify({ pid: 3 }))).toBeNull();
  });

  it('waits for a live holder and drops a dead one', () => {
    expect(lockVerdict(lock, () => true)).toBe('held');
    expect(lockVerdict(lock, () => false)).toBe('stale');
  });

  it('says who holds the lock and for how long', () => {
    const line = lockWaitLine(lock, 1_000_000 + 7 * 60_000);
    expect(line).toContain('integrate walk --into feat/the-walk');
    expect(line).toContain('pid 4242');
    expect(line).toContain('7 min');
    expect(line).toContain('--no-lock');
  });
});

describe('workflow: the agents and the skills', () => {
  const root = resolve(import.meta.dirname, '..', '..', '.claude');
  /** A file's frontmatter as key → raw value (one level: what these files use). */
  function front(path: string): Record<string, string> {
    const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n/.exec(readFileSync(path, 'utf8'));
    if (!m) throw new Error(path + ': no frontmatter');
    return Object.fromEntries(
      m[1]
        .split(/\r?\n/)
        .filter((l) => /^[A-Za-z-]+:/.test(l))
        .map((l) => [l.slice(0, l.indexOf(':')), l.slice(l.indexOf(':') + 1).trim()]),
    );
  }
  const agents = readdirSync(join(root, 'agents')).filter((f) => f.endsWith('.md'));
  const skills = readdirSync(join(root, 'skills'));

  it('every agent names itself as its file, says when to use it and pins its model', () => {
    expect(agents.length).toBeGreaterThan(0);
    for (const f of agents) {
      const fm = front(join(root, 'agents', f));
      expect(fm.name, f).toBe(f.replace(/\.md$/, ''));
      expect(fm.description?.length ?? 0, f).toBeGreaterThan(40);
      expect(['opus', 'sonnet', 'haiku'], f).toContain(fm.model);
    }
  });

  it('the pipeline plans on Opus and reviews on Haiku, everyone else is Sonnet, nobody spawns, and the retired lead is gone', () => {
    // The feature lead, its lane builder and the lanes skill were retired with the pipeline (docs/commands/agents.md).
    for (const gone of ['feature-lead.md', 'lane-builder.md']) expect(agents, gone).not.toContain(gone);
    expect(skills).not.toContain('lanes');
    // The manager is a desk: it starts no agent.
    const manager = readFileSync(join(root, 'skills', 'manager', 'SKILL.md'), 'utf8');
    expect(manager).not.toMatch(/subagent_type|feature-lead/);
    expect(manager).toContain('npm run pipeline -- board');
    // The pipeline's planner (docs/commands/pipeline.md): Opus writes a feature's plan and nothing else.
    const planner = front(join(root, 'agents', 'planner.md'));
    expect(planner.model).toBe('opus');
    expect(planner.disallowedTools).toContain('Agent');
    // Its reviewer reads a diff against a checklist: Haiku, with no shell and nothing to edit.
    const reviewer = front(join(root, 'agents', 'reviewer.md'));
    expect(reviewer.model).toBe('haiku');
    expect(reviewer.disallowedTools).toContain('Bash');
    expect(reviewer.disallowedTools).toContain('Agent');
    for (const f of agents.filter((a) => a !== 'planner.md' && a !== 'reviewer.md')) {
      const fm = front(join(root, 'agents', f));
      expect(fm.model, f).toBe('sonnet');
      expect(fm.disallowedTools, f).toContain('Agent');
    }
  });

  it('every skill has its SKILL.md named as its folder, and every skill an agent preloads exists', () => {
    expect(skills.length).toBeGreaterThan(0);
    for (const s of skills) {
      const path = join(root, 'skills', s, 'SKILL.md');
      expect(existsSync(path), s).toBe(true);
      const fm = front(path);
      expect(fm.name, s).toBe(s);
      expect(fm.description?.length ?? 0, s).toBeGreaterThan(40);
    }
    for (const f of agents) {
      const fm = front(join(root, 'agents', f));
      const wanted = (fm.skills ?? '').split(',').map((x) => x.trim()).filter(Boolean);
      for (const w of wanted) expect(skills, f + ' preloads ' + w).toContain(w);
      // A skill that the model may not invoke cannot be preloaded.
      for (const w of wanted) expect(front(join(root, 'skills', w, 'SKILL.md'))['disable-model-invocation'], w).not.toBe('true');
    }
  });

  it('every skill an agent may pick says what it is not for, has one Gotchas section and ends on a check', () => {
    // The shape of the `skill-authoring` skill. A role the owner starts by hand (the manager) is no procedure: it is left out.
    const picked = skills.filter((s) => front(join(root, 'skills', s, 'SKILL.md'))['disable-model-invocation'] !== 'true');
    expect(picked).toContain('skill-authoring');
    for (const s of picked) {
      const text = readFileSync(join(root, 'skills', s, 'SKILL.md'), 'utf8');
      const description = front(join(root, 'skills', s, 'SKILL.md')).description;
      expect(description.length, s + ': the description is at most 1,024 characters').toBeLessThanOrEqual(1024);
      expect(description, s + ': the description says when to use it').toMatch(/\bUse (when|whenever|before|after)\b|\bUsed by\b/);
      // Its neighbour is named, in backticks, or the page that owns the nearby job.
      expect(description, s + ': the description ends on what it is not for').toMatch(/\bNot for\b[^.]*`[^`]+`/);
      const heads = text.split(/\r?\n/).filter((l) => l.startsWith('## '));
      expect(heads.filter((h) => h === '## Gotchas'), s + ': one « ## Gotchas » section').toHaveLength(1);
      expect(heads, s + ': a « ## Check » section').toContain('## Check');
      expect(heads.filter((h) => /^## (The )?(traps|pitfalls|lessons)/i.test(h)), s + ': traps go under « ## Gotchas »').toEqual([]);
      const lines = text.split(/\r?\n/);
      const from = lines.indexOf('## Gotchas');
      const to = lines.findIndex((l, i) => i > from && l.startsWith('## '));
      const gotchas = lines.slice(from + 1, to < 0 ? undefined : to).filter((l) => l.startsWith('- '));
      expect(gotchas.length, s + ': at least three gotchas').toBeGreaterThanOrEqual(3);
      // A neighbour named as (`x`) is a skill that exists.
      for (const m of description.slice(description.indexOf('Not for')).matchAll(/\(`([a-z-]+)`\)/g)) expect(skills, s + ' names ' + m[1]).toContain(m[1]);
    }
  });
});

describe("a worktree's links off Windows", () => {
  it('adds each link, anchored at the root, to the exclude file once', () => {
    expect(excludeLines('', ['local', 'node_modules'])).toEqual(['/local', '/node_modules']);
    expect(excludeLines('# git ls-files --others --exclude-from=.git/info/exclude\n/local\n', ['local', 'node_modules'])).toEqual(['/node_modules']);
    expect(excludeLines('/local\r\n/node_modules\r\n', ['local', 'node_modules'])).toEqual([]);
  });

  it('the repository ignores the two names as links too, not only as folders', () => {
    const ignore = readFileSync('.gitignore', 'utf8').split(/\r?\n/);
    for (const l of ['local/', '/local', 'node_modules/', '/node_modules']) expect(ignore, l).toContain(l);
  });
});

describe('workflow: a pull request merges on its checks, not on the watch (#44)', () => {
  it('passes only when every check passed or was skipped, and one ran', () => {
    expect(checksVerdict([{ name: 'test', bucket: 'pass' }])).toEqual({ ok: true, lines: ['Checks: test passed.'] });
    expect(checksVerdict([{ name: 'test', bucket: 'pass' }, { name: 'e2e', bucket: 'skipping' }])).toEqual({ ok: true, lines: ['Checks: test passed, e2e skipped.'] });
  });

  it('refuses a red, a cancelled or a pending check, naming it with its link', () => {
    // The case of #44: the job passed its time limit as vitest printed its summary, and gh's watch exited 0.
    const cancelled = checksVerdict([{ name: 'test', bucket: 'cancel', link: 'https://github.com/o/r/actions/runs/1' }]);
    expect(cancelled.ok).toBe(false);
    expect(cancelled.lines).toEqual(['The check « test » is cancelled: https://github.com/o/r/actions/runs/1']);
    expect(checksVerdict([{ name: 'test', bucket: 'fail' }]).lines).toEqual(['The check « test » is red']);
    expect(checksVerdict([{ name: 'a', bucket: 'pass' }, { name: 'b', bucket: 'pending' }])).toEqual({ ok: false, lines: ['The check « b » is pending'] });
    expect(checksVerdict([{ name: 'a', bucket: '' }]).ok).toBe(false);
  });

  it('refuses a pull request no check ran on', () => {
    expect(checksVerdict([]).ok).toBe(false);
    expect(checksVerdict([{ name: 'e2e', bucket: 'skipping' }]).ok).toBe(false);
  });

  it('is what --land reads after the watch, whatever the watch said', () => {
    // The watch and the merge live in landing.ts, which release.ts and land.ts share.
    const code = readFileSync('tools/workflow/landing.ts', 'utf8');
    const land = code.slice(code.indexOf("'checks', String(pr.number), '--watch'"));
    expect(land).toContain("'--json', 'name,bucket,link'");
    expect(land.indexOf('checksVerdict(checks)')).toBeLessThan(land.indexOf("'pr', 'merge'"));
    expect(code).not.toContain('if (c !== 0) fail(');
  });
});

describe("workflow: a gate's parts on GitHub's runners (#46)", () => {
  it('fans out in a GitHub job, and GATE_FANOUT says otherwise either way', () => {
    expect(fanOut({})).toBe(false);
    expect(fanOut({ GITHUB_ACTIONS: 'true' })).toBe(true);
    expect(fanOut({ GITHUB_ACTIONS: 'true', GATE_FANOUT: '0' })).toBe(false);
    expect(fanOut({ GATE_FANOUT: '1' })).toBe(true);
  });

  it('cuts the unit tests in four and the full e2e in three, and a few specs in fewer', () => {
    expect(unitParts('all').map((p) => [p.id, p.shard])).toEqual([['unit-1of4', '1/4'], ['unit-2of4', '2/4'], ['unit-3of4', '3/4'], ['unit-4of4', '4/4']]);
    // A docs-only change's guard files run where the gate runs.
    expect(unitParts(['tests/unit/docs.test.ts'])).toEqual([]);
    expect(e2eParts('none')).toEqual([]);
    expect(e2eParts('all').map((p) => p.id)).toEqual(['e2e-1of3', 'e2e-2of3', 'e2e-3of3']);
    expect(e2eParts(['bag', 'guild'])).toEqual([{ id: 'e2e', kind: 'e2e', args: ['tests/e2e/bag\\.spec\\.ts$', 'tests/e2e/guild\\.spec\\.ts$'] }]);
    expect(e2eParts(['a', 'b', 'c']).map((p) => p.shard)).toEqual(['1/2', '2/2']);
    expect(e2eParts(['a', 'b', 'c', 'd', 'e', 'f'])).toHaveLength(3);
  });

  it('gives the climb and the routes a runner each, and halves the light blocks from four up', () => {
    expect(balanceParts([], 'x')).toEqual([]);
    expect(balanceParts(['zone', 'combat'], 'integrate x')).toEqual([{ id: 'balance', kind: 'balance', args: ['zone', 'combat'], label: 'integrate x' }]);
    const parts = balanceParts(['zone', 'zone-class', 'zones', 'combat', 'climb', 'dungeons'], 'x');
    expect(parts.map((p) => [p.id, p.args])).toEqual([
      ['balance-climb', ['climb']],
      ['balance-1of2', ['zone', 'zones', 'dungeons']],
      ['balance-2of2', ['zone-class', 'combat']],
    ]);
    // Every block is run once.
    expect(parts.flatMap((p) => p.args).sort()).toEqual(['climb', 'combat', 'dungeons', 'zone', 'zone-class', 'zones']);
  });

  it('cuts the raid block across runners when the tree knows shards, and renders the shards as one run (#54)', () => {
    const n = SHARDED.raid;
    expect(n).toBeGreaterThan(1);
    // A tree from before --shard (a measure's old base) runs it whole, on a runner of its own.
    expect(balanceParts(['raid', 'zone'], 'm').map((p) => [p.id, p.shard])).toEqual([['balance', undefined], ['balance-raid', undefined]]);
    const cut = balanceParts(['raid', 'zone'], 'm', true);
    expect(cut.map((p) => p.id)).toEqual([...Array.from({ length: n }, (_, i) => `balance-raid-${i + 1}of${n}`), 'balance']);
    expect(cut[0]).toEqual({ id: `balance-raid-1of${n}`, kind: 'balance', shard: `1/${n}`, args: ['raid'], label: 'm' });
    expect(partCommand(cut[0])).toEqual(['tools/balance.ts', '--blocks', 'raid', '--shard', `1/${n}`, '--raws', 'gate-out/raws.bin', '--no-lock']);
    expect(parsePart(JSON.stringify(cut[0]))).toEqual(cut[0]);
    const results = cut.map((part) => ({ part, ok: true, seconds: 1, log: '', dir: null }));
    expect([...shardGroups(results)].map(([blocks, rs]) => [blocks, rs.length])).toEqual([['raid', n]]);

    // The cut: every unit in exactly one shard, whatever their number.
    expect(parseShard('2/3')).toEqual({ index: 2, of: 3 });
    for (const bad of ['0/3', '4/3', '1/0', 'a/b', '1/3 --x', undefined]) expect(parseShard(bad), String(bad)).toBeNull();
    for (const of of [1, 3, 4]) for (let i = 0; i < 25; i++) expect(Array.from({ length: of }, (_, k) => inShard(i, { index: k + 1, of })).filter(Boolean)).toHaveLength(1);

    // The raws go through a file as the worker threads pass them: a Map, NaN and undefined survive, which JSON loses.
    const dir = mkdtempSync(join(tmpdir(), 'ga-raws-'));
    try {
      const file = (i: number): string => join(dir, `r${i}.bin`);
      const base = { schema: 1 as const, blocks: ['raid'], args: { seeds: '12' } };
      writeRaws(file(1), { ...base, shard: '1/2', raws: new Map<string, unknown>([['raid:full 1', { wipes: NaN, by: new Map([['a', 1]]), none: undefined }]]), unitMs: { 'raid:full 1': 5 } });
      writeRaws(file(2), { ...base, shard: '2/2', raws: new Map<string, unknown>([['raid:full 2', [1, 2]]]), unitMs: { 'raid:full 2': 7 } });
      const got = readRaws([file(1), file(2)]);
      expect([...got.raws.keys()]).toEqual(['raid:full 1', 'raid:full 2']);
      const first = got.raws.get('raid:full 1') as { wipes: number; by: Map<string, number>; none?: unknown };
      expect(Number.isNaN(first.wipes)).toBe(true);
      expect(first.by.get('a')).toBe(1);
      expect('none' in first).toBe(true);
      expect(got.unitMs).toEqual({ 'raid:full 1': 5, 'raid:full 2': 7 });
      expect(got.blocks).toEqual(['raid']);
      // A shard missing, the same one twice, or shards of runs under other options: refused, never rendered as one run.
      expect(() => readRaws([file(1)])).toThrow(/not the 2 shards/);
      expect(() => readRaws([file(1), file(1)])).toThrow(/not the 2 shards/);
      writeRaws(file(2), { ...base, args: { seeds: '40' }, shard: '2/2', raws: new Map(), unitMs: {} });
      expect(() => readRaws([file(1), file(2)])).toThrow(/same options/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("cuts each half of the full report's other blocks across runners, and keeps the job's limit and the cut's in step (#637)", () => {
    const rest = Array.from({ length: 33 }, (_, i) => `b${i}`);
    const parts = balanceParts([...rest, 'climb'], 'cut', true);
    const halves = parts.filter((p) => p.args[0] !== 'climb');
    expect(halves).toHaveLength(2 * REST_SHARDS);
    expect(halves[0]).toMatchObject({ id: `balance-1of2-1of${REST_SHARDS}`, shard: `1/${REST_SHARDS}` });
    expect(halves.every((p) => parsePart(JSON.stringify(p)))).toBe(true);
    // Each half is one group of shards, and every block is in exactly one.
    const groups = shardGroups(halves.map((part) => ({ part, ok: true, seconds: 1, log: '', dir: null })));
    expect([...groups.values()].map((g) => g.length)).toEqual([REST_SHARDS, REST_SHARDS]);
    expect([...groups.keys()].flatMap((k) => k.split(',')).sort()).toEqual([...rest].sort());
    // A few blocks, or a tree from before --shard: whole halves.
    expect(balanceParts(rest.slice(0, 5), 'm', true).map((p) => p.shard)).toEqual([undefined, undefined]);
    expect(balanceParts(rest, 'm').map((p) => p.shard)).toEqual([undefined, undefined]);

    expect(readFileSync('.github/workflows/pipeline-gate.yml', 'utf8')).toContain(`timeout-minutes: ${PART_LIMIT_MIN}`);
    expect(CUT_GATE_MIN).toBeGreaterThan(PART_LIMIT_MIN);
  });

  it('tells a part stopped by a time limit from a crashed one (#637)', () => {
    const parts = balanceParts(['climb', 'routes'], 'x');
    const at = (min: number) => ({ status: 'completed', conclusion: 'cancelled', startedAt: '2026-12-28T10:00:00Z', completedAt: new Date(Date.parse('2026-12-28T10:00:00Z') + min * 60_000).toISOString() });
    const jobs = [{ name: 'balance-climb', ...at(PART_LIMIT_MIN) }, { name: 'balance-routes', ...at(3) }];
    expect(readResults(parts, jobs, () => null).map((r) => r.timedOut ?? false)).toEqual([true, false]);
    // The run passed its own limit: whatever it cancelled ran out of time, a part that failed by itself did not.
    const cut = [{ name: 'balance-climb', status: 'in_progress', conclusion: null }, { name: 'balance-routes', status: 'completed', conclusion: 'failure' }];
    expect(readResults(parts, cut, () => null, true).map((r) => r.timedOut ?? false)).toEqual([true, false]);
  });

  it('turns a part into its node command, and reads back only a real part', () => {
    const unit: Part = { id: 'unit-2of4', kind: 'unit', shard: '2/4', args: [] };
    expect(partCommand(unit)).toEqual(['node_modules/vitest/vitest.mjs', 'run', '--shard=2/4']);
    expect(partCommand({ id: 'e2e', kind: 'e2e', args: ['tests/e2e/bag\\.spec\\.ts$'] })).toEqual(['node_modules/@playwright/test/cli.js', 'test', 'tests/e2e/bag\\.spec\\.ts$']);
    expect(partCommand({ id: 'balance-climb', kind: 'balance', args: ['climb'], label: 'integrate x' })).toEqual(['tools/balance.ts', '--blocks', 'climb', '--json', 'gate-out/snapshot.json', '--label', 'integrate x', '--no-lock']);
    expect(parsePart(JSON.stringify(unit))).toEqual(unit);
    // The matrix entry is data from a dispatch: nothing that would be an option or another program gets through.
    expect(parsePart(undefined)).toBeNull();
    expect(parsePart('{')).toBeNull();
    expect(parsePart(JSON.stringify({ ...unit, kind: 'shell' }))).toBeNull();
    expect(parsePart(JSON.stringify({ ...unit, id: 'a b; rm' }))).toBeNull();
    expect(parsePart(JSON.stringify({ ...unit, shard: '1/4 --reporter=x' }))).toBeNull();
    expect(parsePart(JSON.stringify({ id: 'e2e', kind: 'e2e', args: ['--config=evil.ts'] }))).toBeNull();
  });

  it("sends several trees to one gate run, each part to its own side's branch (#54)", () => {
    const blocks = balanceParts(['raid'], 'measure');
    const { parts, trees } = sideParts([{ name: 'base', sha: 'a'.repeat(40), parts: blocks }, { name: 'head', sha: 'b'.repeat(40), parts: blocks }], '77-x1');
    expect(trees).toEqual([{ branch: 'gate/77-x1-base', sha: 'a'.repeat(40) }, { branch: 'gate/77-x1-head', sha: 'b'.repeat(40) }]);
    expect(parts.map((p) => [p.id, p.ref])).toEqual([['base-balance-raid', 'gate/77-x1-base'], ['head-balance-raid', 'gate/77-x1-head']]);
    // The matrix entry survives the round trip, and only a gate branch is a ref.
    expect(parsePart(JSON.stringify(parts[0]))).toEqual(parts[0]);
    expect(parsePart(JSON.stringify({ ...parts[0], ref: 'main' }))).toBeNull();
    expect(parsePart(JSON.stringify({ ...parts[0], ref: 'gate/x --upload-pack=y' }))).toBeNull();
    expect(() => sideParts([{ name: 'Base!', sha: 'a', parts: blocks }], 'x')).toThrow();
    expect(() => sideParts([{ name: 'a', sha: 'a', parts: blocks }, { name: 'a', sha: 'b', parts: blocks }], 'x')).toThrow();
    const results = parts.map((part) => ({ part, ok: true, seconds: 1, log: '', dir: null }));
    expect(resultsOf(results, 'head').map((r) => r.part.id)).toEqual(['head-balance-raid']);
    expect(readFileSync('.github/workflows/pipeline-gate.yml', 'utf8')).toContain('ref: ${{ matrix.part.ref || inputs.branch }}');
  });


  it("reads each part's result, and a job that died before reporting is red with what GitHub says of it", () => {
    const parts = [...unitParts('all').slice(0, 2), ...balanceParts(['climb'], 'x')];
    const jobs = [
      { name: 'unit-1of4', status: 'completed', conclusion: 'success' },
      { name: 'unit-2of4', status: 'completed', conclusion: 'failure' },
      { name: 'balance-climb', status: 'completed', conclusion: 'cancelled', url: 'https://github.com/o/r/actions/runs/1/job/2' },
    ];
    const got: Record<string, { dir: string; result: string | null; log: string | null }> = {
      'unit-1of4': { dir: 'd1', result: '{"id":"unit-1of4","code":0,"seconds":201}', log: 'Tests 1650 passed' },
      'unit-2of4': { dir: 'd2', result: '{"id":"unit-2of4","code":1,"seconds":190}', log: 'FAIL tests/unit/x.test.ts' },
    };
    const results = readResults(parts, jobs, (id) => got[id] ?? null);
    expect(results.map((r) => [r.part.id, r.ok, r.seconds])).toEqual([['unit-1of4', true, 201], ['unit-2of4', false, 190], ['balance-climb', false, 0]]);
    expect(results[2].log).toContain('its job ended « cancelled » before the part reported: https://github.com/o/r/actions/runs/1/job/2');
    // A green result under a job GitHub does not call a success is not green (the upload step failed, the job was cancelled after).
    expect(readResults(parts.slice(0, 1), [{ name: 'unit-1of4', status: 'completed', conclusion: 'cancelled' }], (id) => got[id] ?? null)[0].ok).toBe(false);
    expect(readResults(parts.slice(0, 1), [], () => null)[0].log).toContain('no job of the gate run carries its name');
    const lines = resultLines(results);
    expect(lines[0]).toMatch(/^ {2}green {2}unit-1of4 +201\.0 s$/);
    expect(lines.join('\n')).toContain('--- unit-2of4: the end of its output ---\nFAIL tests/unit/x.test.ts');
  });

  it("merges the parts' snapshots into the one a single run would have written", () => {
    const snap = (blocks: string[], wallMs: number, unitMs: Record<string, number>): Snapshot => ({ schema: 1, kind: 'balance', id: `id-${blocks[0]}`, meta: { date: 'd', git: { sha: 'abc' } as Snapshot['meta']['git'], version: '0.177.0', node: 'v24', jobs: 3, wallMs, unitMs }, args: { blocks: blocks.join(',') }, config: {}, contentHash: { base: 'b', world: 'w' }, blocks: blocks.map((id) => ({ id }) as Snapshot['blocks'][number]) });
    const merged = mergeSnapshots([snap(['climb'], 700_000, { 'climb:plain 1': 5 }), snap(['zone', 'dungeons'], 90_000, { 'zone 1': 2 }), snap(['combat'], 60_000, {})], ['zone', 'combat', 'climb', 'dungeons']);
    expect(merged.blocks.map((b) => b.id)).toEqual(['zone', 'combat', 'climb', 'dungeons']);
    expect(merged.meta.wallMs).toBe(700_000);
    expect(merged.meta.unitMs).toEqual({ 'climb:plain 1': 5, 'zone 1': 2 });
    expect(merged.args.blocks).toBe('zone,combat,climb,dungeons');
    expect(() => mergeSnapshots([], [])).toThrow();
  });

  it('has its workflow: one job a part, read-only, the part passed as data', () => {
    const text = readFileSync(`.github/workflows/${GATE_WORKFLOW}`, 'utf8');
    expect(text).toContain("run-name: 'gate ${{ inputs.id }}'");
    expect(text).toContain('part: ${{ fromJSON(inputs.parts) }}');
    expect(text).toContain('fail-fast: false');
    expect(text).toMatch(/permissions:\r?\n {2}contents: read\r?\n\r?\njobs:/);
    expect(text).toContain('GATE_PART: ${{ toJSON(matrix.part) }}');
    // No input is written into a line of shell.
    for (const line of text.split(/\r?\n/).filter((l) => /^\s+(- )?run:/.test(l))) expect(line).not.toContain('${{');
    expect(text).not.toContain('secrets.CLAUDE_CODE_OAUTH_TOKEN');
    expect(text).not.toContain('PIPELINE_TOKEN');
  });

  it('is what integrate, release --finish and balance:main use in a GitHub job', () => {
    // integrate's gate lives in gate-run.ts since the land step shares it.
    for (const f of ['tools/workflow/gate-run.ts', 'tools/workflow/release.ts', 'tools/workflow/main-before.ts']) {
      const code = readFileSync(f, 'utf8');
      expect(code, f).toContain('fanOut()');
      if (f.endsWith('gate-run.ts')) expect(readFileSync('tools/workflow/integrate.ts', 'utf8')).toContain('await runGate(');
      // The gate and the cut run two trees in one run when main has no base: the change's own, and main's.
      expect(code, f).toContain(f.endsWith('main-before.ts') ? 'runParts(' : 'runSides(');
    }
    expect(existsSync('tools/pipeline/gate.ts')).toBe(false);
  });
});

describe("workflow: the cache keeps the newest measured commits' base runs (#46)", () => {
  it('names the bases of every commit but the two newest of each block set, legacy names included, and leaves a full run alone', () => {
    const f = (name: string, mtime: number) => ({ name, mtime });
    const a = 'main-v0.193.0@aaaaaaaaaa-climb.json';
    const b = 'main-v0.193.0@bbbbbbbbbb-climb.json';
    const c = 'main-v0.192.0@cccccccccc-climb.json';
    const files = [f(c, 10), f(a, 30), f('main-v176-climb.json', 5), f(b, 20), f('main-v0.193.0@aaaaaaaaaa-routes.json', 30), f('full-v0.193.0.json', 1), f('pipeline-progress.json', 1), f('fanout-abc1234.json', 1)];
    expect(staleMainBefores(files)).toEqual([c, 'main-v176-climb.json']);
    expect(staleMainBefores(files, 1)).toEqual([b, c, 'main-v176-climb.json']);
    // Two commits of one version: the later measured stays first.
    expect(staleMainBefores([f(a, 1), f(b, 2), f('main-v0.193.0@dddddddddd-climb.json', 3)])).toEqual([a]);
    expect(staleMainBefores([f(a, 1), f('pipeline-progress.json', 1)])).toEqual([]);
    expect(readFileSync('.github/workflows/pipeline-runner.yml', 'utf8')).toContain('main-before.ts --prune');
    // The cache keeps the full runs of the cuts beside the bases.
    expect(readFileSync('.github/workflows/pipeline-runner.yml', 'utf8')).toContain('local/workflow/full-v*.json');
  });

  it('says a failed step instead of throwing it (the main checkout that cannot fast-forward, #43)', () => {
    expect(attempt(() => {})).toBeNull();
    expect(
      attempt(() => {
        throw new Error('error: Your local changes would be overwritten by merge');
      }),
    ).toContain('local changes');
  });

  it('a main checkout that cannot follow is said, not fatal (#43)', () => {
    expect(followNote('/m', null)).toBeNull();
    expect(followNote('/m', 'local changes')).toContain('could not follow main (local changes)');
  });

  it('--land follows main inside attempt(): a dirty main checkout is said, not fatal (#43)', () => {
    const src = readFileSync('tools/workflow/landing.ts', 'utf8');
    expect(src).toMatch(/attempt\(\(\) => \{[^}]*\n[^}]*git\(\['pull', '--ff-only'\], main\)/);
  });
});

/* ---------- renumbering a stale version in place at the landing (#156) ---------- */

import { bumpFromVersion } from '../../tools/workflow/lib.ts';
import { freeArgs, LAND_LOCK_REF, LAND_LOCK_TTL_MS, landLockDecision, landLockWaitLine, lockMessage, parseLockMessage, parseLsRemote, replaceArgs, takeArgs, type LandHolder } from '../../tools/workflow/land-lock.ts';
import { touchesGame } from '../../tools/pipeline/lib.ts';

describe('the bump comes from the version (#156)', () => {
  it('a fix has Z >= 1, a minor Z = 0 and Y >= 1, a major Y = Z = 0', () => {
    expect(bumpFromVersion('0.186.1')).toBe('fix');
    expect(bumpFromVersion('1.4.2')).toBe('fix');
    expect(bumpFromVersion('0.186.0')).toBe('minor');
    expect(bumpFromVersion('1.0.0')).toBe('major');
    expect(() => bumpFromVersion('nope')).toThrow();
  });
  it('a version keeps the kind of bump it took, for the cut\'s guard', () => {
    expect(nextVersion({ tags: ['v0.186.0'], changelogTop: '0.186.0', bump: bumpFromVersion('0.185.1') }).next).toBe('0.186.1');
    expect(nextVersion({ tags: ['v0.186.0'], changelogTop: '0.186.0', bump: bumpFromVersion('0.186.0') }).next).toBe('0.187.0');
    expect(nextVersion({ tags: ['v0.186.0'], changelogTop: '0.186.0', bump: bumpFromVersion('1.0.0') }).next).toBe('1.0.0');
  });
});

describe('the land lock (#156)', () => {
  const sha = 'a'.repeat(40);
  const now = Date.parse('2026-11-30T20:00:00Z');
  const holder = (over: Partial<LandHolder> = {}): LandHolder => ({ branch: 'feat/zone-road', issue: '136', run: 'https://github.com/o/r/actions/runs/9', since: now - 5 * 60_000, ...over });
  const me = { branch: 'feat/rest-heals' };

  it("reads the lock's sha from ls-remote, and only for its own ref", () => {
    expect(parseLsRemote(`${sha}\t${LAND_LOCK_REF}\n`)).toBe(sha);
    expect(parseLsRemote(`${sha}\trefs/heads/main\n`)).toBeNull();
    expect(parseLsRemote('')).toBeNull();
  });
  it('writes a holder into the commit message and reads it back', () => {
    const h = holder();
    expect(parseLockMessage(lockMessage(h))).toEqual(h);
    expect(parseLockMessage('some other commit')).toBeNull();
  });
  it('takes a free lock, waits for another release, renews its own, takes over a stale one', () => {
    expect(landLockDecision(null, null, me, now)).toEqual({ do: 'take' });
    expect(landLockDecision(sha, holder(), me, now)).toEqual({ do: 'wait', holder: holder() });
    expect(landLockDecision(sha, holder({ branch: me.branch }), me, now)).toMatchObject({ do: 'renew' });
    // Its own, even past the timeout: renewed, not taken over.
    expect(landLockDecision(sha, holder({ branch: me.branch, since: now - 2 * LAND_LOCK_TTL_MS }), me, now).do).toBe('renew');
    expect(landLockDecision(sha, holder({ since: now - LAND_LOCK_TTL_MS - 1 }), me, now).do).toBe('takeover');
    expect(landLockDecision(sha, holder({ since: now - LAND_LOCK_TTL_MS + 60_000 }), me, now).do).toBe('wait');
    // A lock nobody can read is taken over (no holder to wait for).
    expect(landLockDecision(sha, null, me, now)).toEqual({ do: 'takeover', holder: null });
  });
  it('says who holds it and since when while it waits', () => {
    const line = landLockWaitLine(holder(), now);
    expect(line).toContain('feat/zone-road');
    expect(line).toContain('issue #136');
    expect(line).toContain('actions/runs/9');
    expect(line).toContain('5 min');
    expect(landLockWaitLine(null, now)).toContain('nobody can read');
  });
  it('pushes with the right leases: create-if-absent, a lease on the sha seen, a delete leased on its own sha', () => {
    const mine = 'b'.repeat(40);
    expect(takeArgs(mine)).toEqual(['push', 'origin', `${mine}:${LAND_LOCK_REF}`, `--force-with-lease=${LAND_LOCK_REF}:`]);
    expect(replaceArgs(mine, sha)).toEqual(['push', 'origin', `${mine}:${LAND_LOCK_REF}`, `--force-with-lease=${LAND_LOCK_REF}:${sha}`]);
    expect(freeArgs(mine)).toEqual(['push', 'origin', `--force-with-lease=${LAND_LOCK_REF}:${mine}`, `:${LAND_LOCK_REF}`]);
  });
  it("a push to refs/locks/ starts no workflow: the only `push:` trigger is main's branch", () => {
    const dir = join(import.meta.dirname, '..', '..', '.github', 'workflows');
    for (const f of readdirSync(dir).filter((n) => n.endsWith('.yml'))) {
      const text = readFileSync(join(dir, f), 'utf8');
      if (/^\s{2}push:/m.test(text)) expect(text, f).toMatch(/push:\s*\r?\n\s+branches:\s*\[main\]/);
    }
  });
});

describe('release.ts cuts and never renumbers', () => {
  const src = readFileSync('tools/workflow/release.ts', 'utf8');
  it('has no renumbering left: no flag, no stale exit, no amended release commit', () => {
    for (const gone of ['renumber', 'stale-exit', 'STALE_EXIT', 'amendRelease', 'renumberLocal']) expect(src.toLowerCase(), gone).not.toContain(gone.toLowerCase());
    expect(src).not.toContain('--renumber');
  });
  it('deletes only the folders it folded, never the whole fragment root', () => {
    expect(src).toContain("state.folded.map((f) => `${FRAGMENT_ROOT}/${f}`)");
    expect(src).not.toMatch(/'--cached'/);
    expect(src).not.toMatch(/rmSync\(join\(top, FRAGMENT_ROOT\)/);
    expect(src).toContain('pruneEmptyDirs(');
    // « Already committed » is cutCommitted, not the root's absence.
    expect(src).toContain('cutCommitted(');
    expect(src).not.toMatch(/existsSync\(join\(top, FRAGMENT_ROOT\)\)/);
  });
  it('never writes Closes: its body is cutBody, which says Carried', () => {
    expect(src).not.toContain('closedIssues');
    expect(src).not.toMatch(/Closes #/);
    expect(src).toContain('cutBody(');
    expect(src).toContain('parseCarried(pr.body)');
  });
  it('takes the land lock before it merges, and holds it through the tag and the carried issues', () => {
    expect(src.indexOf('await takeLandLock(branch)')).toBeGreaterThan(0);
    expect(src.indexOf('await takeLandLock(branch)')).toBeLessThan(src.indexOf('mergePr(pr)'));
    expect(src.indexOf('mergePr(pr)')).toBeLessThan(src.indexOf("git(['fetch', '--tags', 'origin'], main)"));
    expect(src.indexOf("git(['fetch', '--tags', 'origin'], main)")).toBeLessThan(src.indexOf('parseCarried(pr.body)'));
    // No unlock before the process exits (landing.ts frees it on exit, whatever the code).
    expect(src).not.toContain('freeLandLock');
  });
  it('fails hard on a stale version and catches up with a main that moved', () => {
    expect(src).toContain('staleCut(');
    expect(src).toContain('withLanded(');
    expect(src).toContain('mainGainedGame(gained, touchesGame)');
    expect(src).toContain('process.exit(REBASE_EXIT)');
    expect(src).toContain('MOVED_ROUNDS');
  });
  it('shows a carried issue failure and goes on: the writes to issues are tryGh, never remote()', () => {
    expect(src).toContain("tryGh(['issue', 'edit'");
    expect(src).toContain('postComment(n, shippedComment(version, pr.url)');
    expect(src).not.toMatch(/remote\('gh', \['issue'/);
  });
  it('runs the full balance report as information: only the unit and e2e parts can fail the cut', () => {
    expect(src).toContain("resultsOf(results, 'head').filter((r) => r.part.kind !== 'balance').every((r) => r.ok)");
    expect(src).toContain("'--no-lock'");
    expect(src).toContain('--no-balance');
    expect(src).toContain('knownBlocks(top)');
    expect(src).toContain('inTree(tagSha, knownBlocks)');
  });
});

describe('tag.yml tags per commit', () => {
  it('has one concurrency group per commit and cancels none', () => {
    const text = readFileSync('.github/workflows/tag.yml', 'utf8');
    expect(text).toMatch(/concurrency:\r?\n\s+group: tag-\$\{\{ github\.sha \}\}\r?\n\s+cancel-in-progress: false/);
    expect(text).not.toContain('tag-version');
  });
});

/* ---------- landing and cutting: the pure helpers ---------- */

import {
  carriedIssues,
  cutCommitted,
  fragmentCollisions,
  fragmentLevel,
  IMPORT_PATHS,
  landProblems,
  type LandInput,
  mainGainedGame,
  mergeConflicts,
  majorRefused,
  ownFragmentNames,
} from '../../tools/workflow/lib.ts';

describe('which fragments a landing owns', () => {
  const diff = ['A\trelease/next/mine/changelog.md', 'A\trelease/next/mine/notes.md', 'A\trelease/next/other-new/notes.md', 'M\trelease/next/theirs/changelog.md', 'A\trelease/next/theirs/extra.md', 'D\trelease/next/gone/notes.md', 'R100\trelease/next/old/notes.md\trelease/next/renamed/notes.md', 'M\tsrc/sim/a.ts', ''].join('\n');

  it('reads the folders it added, whole', () => {
    expect(ownFragmentNames(diff)).toEqual(['mine', 'other-new']);
    expect(ownFragmentNames('')).toEqual([]);
    expect(ownFragmentNames('M\tsrc/x.ts\nA\tdocs/y.md')).toEqual([]);
    // CRLF output, and a Windows separator, read alike.
    expect(ownFragmentNames('A\trelease/next/a/changelog.md\r\nA\trelease\\next\\b\\notes.md\r\n')).toEqual(['a', 'b']);
  });

  it('names the folders it modifies, deletes or renames as collisions', () => {
    expect(fragmentCollisions(diff)).toEqual(['gone', 'old', 'renamed', 'theirs']);
    expect(fragmentCollisions('A\trelease/next/a/changelog.md')).toEqual([]);
  });
});

describe('the level of a set of fragments, and the bump that follows', () => {
  const fix = { name: 'a', changelog: '## Corrections\n- Un bug.\n' };
  const minor = { name: 'b', changelog: '## Changements\n- Neuf.\n' };
  const none = { name: 'c', changelog: '' };

  it('is none without a player line, fix when all are corrections, minor otherwise', () => {
    expect(fragmentLevel([])).toBe('none');
    expect(fragmentLevel([none])).toBe('none');
    expect(fragmentLevel([none, fix])).toBe('fix');
    expect(fragmentLevel([fix, minor])).toBe('minor');
    expect(fragmentLevel([{ name: 'd', changelog: '- Sans titre.\n' }])).toBe('minor');
  });

  it('is the rule bumpOf reads', () => {
    for (const set of [[none], [fix], [minor], [fix, minor]]) {
      const level = fragmentLevel(set);
      expect(bumpOf(foldFragments(set))).toBe(level === 'fix' ? 'fix' : 'minor');
    }
  });
});

describe('the issues a set of fragments carries', () => {
  it('reads Closes, Fixes, Resolves and Refs from the notes, once each, ascending', () => {
    const notes = (n: string) => ({ notes: n });
    expect(carriedIssues([notes('## Summary\n- x\n\nCloses #12\nRefs #3'), notes('fixes #12, resolved #40\nrefs #7')])).toEqual([3, 7, 12, 40]);
    expect(carriedIssues([notes('see #99, no keyword'), notes('')])).toEqual([]);
    // Refs is carried, never closed.
    expect(closedIssues(['Refs #3'])).toEqual([]);
  });
});

describe('a major is refused before 1.0', () => {
  it('needs --launch on 0.x, and --launch is the 1.0.0 launch only', () => {
    expect(majorRefused('0.196.0', {})).toBeNull();
    expect(majorRefused('0.196.0', { major: true })).toContain('nothing is major before 1.0');
    expect(majorRefused('0.196.0', { major: true, launch: true })).toBeNull();
    expect(majorRefused('0.196.0', { launch: true })).toContain('goes with --major');
    expect(majorRefused('1.0.0', { major: true, launch: true })).toContain('already');
    expect(majorRefused('1.4.2', { major: true })).toBeNull();
    expect(majorRefused('1.4.2', {})).toBeNull();
  });
});

describe('what main gained since a landing', () => {
  it('reruns the e2e for game code, and not for a cut that only wrote the changelog', () => {
    expect(mainGainedGame(['src/ui/changelog.ts', 'release/next/a/notes.md'], touchesGame)).toBe(false);
    expect(mainGainedGame(['src/ui/changelog.ts', 'src/sim/config/scale.ts'], touchesGame)).toBe(true);
    expect(mainGainedGame(['tools/workflow/lib.ts'], touchesGame)).toBe(false);
    expect(mainGainedGame([], touchesGame)).toBe(false);
    expect(mainGainedGame(null, touchesGame)).toBe(true);
  });
});

describe('the reasons a landing is refused', () => {
  const ok: LandInput = {
    branch: 'feat/thing',
    clean: true,
    containsMain: true,
    changelogTouched: false,
    title: 'Add the thing',
    ownFragments: ['thing'],
    collisions: [],
    fragmentProblems: [],
    levelAsked: null,
    levelFound: 'minor',
    touchesImport: false,
    importLockHeld: false,
  };

  it('lets a clean landing go', () => {
    expect(landProblems(ok)).toEqual([]);
    expect(landProblems({ ...ok, levelAsked: 'minor' })).toEqual([]);
    expect(landProblems({ ...ok, touchesImport: true, importLockHeld: true })).toEqual([]);
  });

  it('refuses each fault with its own sentence', () => {
    const one = (patch: Partial<LandInput>) => landProblems({ ...ok, ...patch });
    expect(one({ branch: 'work/x' })[0]).toContain('feat/<topic>');
    expect(one({ clean: false })[0]).toContain('not clean');
    expect(one({ containsMain: false })[0]).toContain('rebase');
    expect(one({ changelogTouched: true })[0]).toContain('only a cut writes it');
    expect(one({ title: '  ' })[0]).toContain('--title');
    expect(one({ title: 'v0.197.0: A thing' })[0]).toContain('takes no version');
    expect(one({ title: 'Le héros' })[0]).toContain('accented');
    expect(one({ ownFragments: [] })[0]).toContain('adds no fragment');
    expect(one({ fragmentProblems: ['release/next/thing/changelog.md: line 1: an empty item'] })[0]).toContain('malformed');
    expect(one({ levelAsked: 'fix', levelFound: 'minor' })[0]).toContain('--level fix');
    expect(one({ touchesImport: true })[0]).toContain('import lock');
    expect(IMPORT_PATHS).toEqual(['src/content/world.json', 'assets.lock.json']);
  });

  it('tells the git mv a collision needs', () => {
    const [p] = landProblems({ ...ok, collisions: ['issue-36'] });
    expect(p).toContain('git mv release/next/issue-36 release/next/thing-issue-36');
  });

  it('lists every fault, not only the first', () => {
    expect(landProblems({ ...ok, clean: false, title: '', ownFragments: [] })).toHaveLength(3);
  });
});

describe('whether a cut is already committed', () => {
  const base = { head: 'v0.197.0: A cut', expected: 'v0.197.0: A cut', clean: true, folded: ['a', 'b'], present: ['late'] };
  it('wants the subject, a clean tree and every folded folder gone', () => {
    expect(cutCommitted(base)).toBe(true);
    expect(cutCommitted({ ...base, head: 'something else' })).toBe(false);
    expect(cutCommitted({ ...base, clean: false })).toBe(false);
    // A work commit with the title as subject and the fragments still there is not the cut.
    expect(cutCommitted({ ...base, present: ['a', 'late'] })).toBe(false);
  });
});

/* ---------- land.ts, the import lock and the worktree's fragment name ---------- */

import { fragmentFolderFor } from '../../tools/workflow/lib.ts';
import { IMPORT_LOCK_REF, importLockDecision, importLockLine } from '../../tools/workflow/land-lock.ts';

describe('the lock args take the ref they are given', () => {
  const mine = 'b'.repeat(40);
  const seen = 'a'.repeat(40);
  it('keeps the land lock as the default and writes the import lock on its own ref', () => {
    expect(IMPORT_LOCK_REF).toBe('refs/locks/import');
    expect(IMPORT_LOCK_REF).not.toBe(LAND_LOCK_REF);
    expect(takeArgs(mine, IMPORT_LOCK_REF)).toEqual(['push', 'origin', `${mine}:refs/locks/import`, '--force-with-lease=refs/locks/import:']);
    expect(replaceArgs(mine, seen, IMPORT_LOCK_REF)).toEqual(['push', 'origin', `${mine}:refs/locks/import`, `--force-with-lease=refs/locks/import:${seen}`]);
    expect(freeArgs(mine, IMPORT_LOCK_REF)).toEqual(['push', 'origin', `--force-with-lease=refs/locks/import:${mine}`, ':refs/locks/import']);
    expect(takeArgs(mine)).toEqual(takeArgs(mine, LAND_LOCK_REF));
    expect(freeArgs(mine)).toEqual(freeArgs(mine, LAND_LOCK_REF));
  });
  it('reads a lock under its own ref only', () => {
    expect(parseLsRemote(`${seen}\t${IMPORT_LOCK_REF}\n`, IMPORT_LOCK_REF)).toBe(seen);
    expect(parseLsRemote(`${seen}\t${IMPORT_LOCK_REF}\n`)).toBeNull();
  });
});

describe('the import lock never times out', () => {
  const sha = 'c'.repeat(40);
  const now = Date.parse('2026-12-01T12:00:00Z');
  const held = (branch: string, ago: number): LandHolder => ({ branch, issue: '', run: '', since: now - ago });
  const me = { branch: 'feat/import-zones' };
  it('takes a free lock, renews its own, and refuses another branch however old its lock', () => {
    expect(importLockDecision(null, null, me)).toEqual({ do: 'take' });
    expect(importLockDecision(sha, held(me.branch, 9 * 86_400_000), me)).toMatchObject({ do: 'renew' });
    // The land lock would take this over after 45 min; the import lock waits for days.
    for (const ago of [60_000, LAND_LOCK_TTL_MS + 1, 30 * 86_400_000]) expect(importLockDecision(sha, held('feat/other', ago), me)).toEqual({ do: 'refuse', holder: held('feat/other', ago) });
    expect(importLockDecision(sha, null, me)).toEqual({ do: 'refuse', holder: null });
  });
  it('says who holds it and since when, and the explicit override', () => {
    const line = importLockLine(held('feat/other', 2 * 86_400_000 + 3 * 3_600_000), now);
    expect(line).toContain('feat/other');
    expect(line).toContain('2 d 3 h');
    expect(line).toContain('free --force');
    expect(importLockLine(null, now)).toContain('nobody can read');
  });
  it('is a script that has no takeover, and a `free` that needs the holder or --force', () => {
    const src = readFileSync('tools/workflow/import-lock.ts', 'utf8');
    expect(src).not.toMatch(/landLockDecision|'takeover'/);
    expect(src).toContain("holder?.branch !== branch && !values.force");
    expect(readFileSync('package.json', 'utf8')).toContain('"import:lock": "node tools/workflow/import-lock.ts"');
  });
});

describe("a new worktree's fragment name", () => {
  it('is its own name, unless origin/main holds that fragment already', () => {
    expect(fragmentFolderFor('issue-36', 'feat/combat', false)).toBe('issue-36');
    expect(fragmentFolderFor('issue-36', 'feat/combat-details', true)).toBe('combat-details-issue-36');
    // A base that is not a feat/ branch, or a topic that is the name itself, still gives a distinct folder.
    expect(fragmentFolderFor('tweak', 'work/x y', true)).toBe('work-x-y-tweak');
    expect(fragmentFolderFor('tweak', 'feat/tweak', true)).toBe('tweak-2');
  });
  it('keeps the base feature\'s own fragment (the resume case), and never one main holds', () => {
    const dir = mkdtempSync(join(tmpdir(), 'ga-fragment-name-'));
    try {
      // The feature's own fragment is in the worktree: not main's, so the folder is its name and ensureFragment keeps it.
      mkdirSync(join(dir, 'release', 'next', 'topic'), { recursive: true });
      writeFileSync(join(dir, 'release', 'next', 'topic', 'changelog.md'), '- Une ligne.\n');
      expect(ensureFragment(dir, fragmentFolderFor('topic', 'feat/topic', false))).toBe('kept');
      // The same name held by main (a landed issue's, present in the tree through the base): another folder is made beside it.
      const folder = fragmentFolderFor('topic', 'feat/topic', true);
      expect(ensureFragment(dir, folder)).toBe('created');
      expect(readFileSync(join(dir, 'release', 'next', 'topic', 'changelog.md'), 'utf8')).toBe('- Une ligne.\n');
      expect(readFileSync(join(dir, 'release', 'next', folder, 'changelog.md'), 'utf8')).toBe('');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
  it('is chosen from origin/main by worktree:new and cleaned up by worktree:remove', () => {
    const src = readFileSync('tools/workflow/worktree.ts', 'utf8');
    expect(src).toContain('origin/main:release/next/${name}');
    expect(src).toContain('fragmentFolderFor(name, base, mainHolds)');
    expect(src).toContain('info?.fragment ?? name');
  });
});

describe('a landing whose branch conflicts with main (#174)', () => {
  it('sees a conflict whatever the path, and none when the two sides merge', () => {
    const dir = mkdtempSync(join(tmpdir(), 'ga-conflict-'));
    const g = (...args: string[]): void => {
      const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...args], { cwd: dir });
      expect(r.status, args.join(' ')).toBe(0);
    };
    const commit = (file: string, text: string): void => {
      writeFileSync(join(dir, file), text);
      g('add', file);
      g('commit', '-m', file);
    };
    try {
      g('init', '-b', 'main');
      commit('a.test.ts', 'base\n');
      g('checkout', '-b', 'feat');
      commit('a.test.ts', 'ours\n');
      g('checkout', 'main');
      commit('other.md', 'x\n');
      expect(mergeConflicts('feat', 'main', dir)).toBe(false);
      commit('a.test.ts', 'theirs\n');
      expect(mergeConflicts('feat', 'main', dir)).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('catches up before CI and before the merge, and the pipeline pushes the rebased branch of an open pull request', () => {
    const merge = readFileSync('tools/workflow/land.ts', 'utf8');
    expect(merge.indexOf('let why = conflict()')).toBeLessThan(merge.indexOf('waitChecks(pr);'));
    expect(merge).toContain('why = conflict() ??');
    expect(readFileSync('tools/pipeline/land.ts', 'utf8')).toContain('if (!prNumber || stale) {');
  });
});

describe('land.ts writes only what a landing may', () => {
  const src = readFileSync('tools/workflow/land.ts', 'utf8');
  /** A function's text, from its declaration to the next top-level section comment. */
  const part = (from: string, to: string): string => src.slice(src.indexOf(from), src.indexOf(to, src.indexOf(from)));

  it('takes the land lock before it merges', () => {
    const merge = part('async function mergeHalf', '/* ---------- main');
    expect(merge.indexOf('await takeLandLock(branch)')).toBeGreaterThan(0);
    expect(merge.indexOf('await takeLandLock(branch)')).toBeLessThan(merge.indexOf('mergePr(pr)'));
    expect(merge.indexOf('guardStop()')).toBeLessThan(merge.indexOf('mergePr(pr)'));
    // The moved-main exit keeps the lock it holds; a failure or a stop frees it (landing.ts).
    expect(src).toContain('keepLockOnExit: MOVED_EXIT');
    expect(merge.indexOf('process.exit(MOVED_EXIT)')).toBeGreaterThan(merge.indexOf('await takeLandLock(branch)'));
  });

  it('has a gate half and a catch-up half that push nothing and call no gh write', () => {
    for (const [from, to] of [['async function gate(', '/* ---------- the push'], ['async function catchUp', '/* ---------- the merge']] as const) {
      const code = part(from, to);
      expect(code.length, from).toBeGreaterThan(300);
      expect(code, from).not.toMatch(/remote\(|'push'|ensureLaneLabels|mergePr|takeLandLock|'gh'/);
    }
    // The halves are told apart before any write: gate-only runs checks and the gate, nothing else.
    expect(src).toMatch(/half === 'gate-only'\) \{\s*const f = checks\([^\n]*\n\s*await gate\(f\.changed\);\s*\}/);
  });

  it('makes no commit and no milestone, and no tag', () => {
    expect(src).not.toMatch(/'commit'|git commit|--amend/);
    const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    expect(code).not.toMatch(/milestone/i);
    expect(code).not.toMatch(/--tags|wait for the tag/);
  });

  it("reads its own fragments only: the unfiltered readFragments never reaches the body, the level or the Closes lines", () => {
    expect(src).toContain('readFragments(top).filter((f) => names.includes(f.name))');
    // The only call of readFragments is the filtered one.
    expect(src.match(/readFragments\(/g)).toHaveLength(1);
    expect(src).toContain('prBody({ sections: foldFragments(f.own), notes: foldNotes(f.own), closes })');
    expect(src).not.toMatch(/prBody\(\{[^}]*readFragments/);
    expect(src).toContain('fragmentLevel(own)');
  });

  it('asks the import lock only when the diff touches the imported files, and frees it once merged', () => {
    expect(src).toContain('importLockHeld: touchesImport && readLockRef(IMPORT_LOCK_REF, top).holder?.branch === branch');
    const merge = part('async function mergeHalf', '/* ---------- main');
    expect(merge.indexOf('freeArgs(lock.sha, IMPORT_LOCK_REF)')).toBeGreaterThan(merge.indexOf('followMain()'));
  });

  it('is an npm script, and its messages say what to rerun for a landing', () => {
    expect(readFileSync('package.json', 'utf8')).toContain('"land": "node tools/workflow/land.ts"');
    expect(src).toContain("rerun: 'rerun --merge'");
    expect(readFileSync('tools/workflow/landing.ts', 'utf8')).toContain("ctx.rerun ?? 'rerun --land'");
  });
});

/* ---------- the cut: the pure helpers ---------- */

import {
  CUT_BODY_MAX,
  cutBody,
  cutMeasured,
  generatedSummary,
  cutPositionalRefusal,
  cutProblems,
  localPending,
  type CutInput,
  neutralizeCloses,
  newCutState,
  parseCarried,
  parseLanded,
  previousBlocks,
  previousFullRun,
  releaseBranchesOf,
  shippedComment,
  staleCut,
  tagOfVersion,
  timedOutBlocks,
  usableParts,
  withLanded,
} from '../../tools/workflow/lib.ts';

describe('stage 1 of a cut refuses', () => {
  const ok: CutInput = { atOriginMain: true, clean: true, releaseBranches: [], draftPresent: false, fragments: ['a', 'b'], fragmentProblems: [], level: 'minor', majorRefusal: null };
  const one = (over: Partial<CutInput>) => cutProblems({ ...ok, ...over });

  it('lets a clean origin/main with a player line go', () => {
    expect(one({})).toEqual([]);
    expect(one({ level: 'fix' })).toEqual([]);
  });
  it('refuses a fragment whose notes say a (local) step is still pending', () => {
    const frag = (name: string, notes: string) => ({ name, changelog: '', notes, hasVault: false });
    const names = localPending([
      frag('a', '## Open\n- Step 10 (local): the import is pending.'),
      frag('b', '## Summary\n- Refs #5, step 10 (local) done.'),
      frag('c', '- import not done (local)'),
    ]);
    expect(names).toEqual(['a', 'c']);
    const p = one({ localPending: names });
    expect(p).toHaveLength(2);
    expect(p[0]).toContain('release/next/a/notes.md');
  });
  it('finds no pending local step in the fragments release/next holds', async () => {
    const { readFragments } = await import('../../tools/workflow/lib.ts');
    expect(localPending(readFragments(resolve(import.meta.dirname, '..', '..')))).toEqual([]);
  });
  it('reads the cut in flight from the release/v* branches origin holds', () => {
    const ls = `${'a'.repeat(40)}\trefs/heads/release/v0.197.0\n${'b'.repeat(40)}\trefs/heads/release/v0.196.1\n`;
    expect(releaseBranchesOf(ls)).toEqual(['release/v0.196.1', 'release/v0.197.0']);
    expect(releaseBranchesOf('')).toEqual([]);
    expect(releaseBranchesOf(`${'a'.repeat(40)}\trefs/heads/feat/release/v1\n`)).toEqual([]);
    const p = one({ releaseBranches: ['release/v0.197.0'] });
    expect(p).toHaveLength(1);
    expect(p[0]).toContain('release/v0.197.0');
    expect(p[0]).toContain('git push origin --delete');
  });
  it('refuses nothing to cut: no fragment, or no player line in any', () => {
    expect(one({ fragments: [], level: 'none' })[0]).toContain('main holds no fragment');
    expect(one({ level: 'none' })[0]).toContain('a line for the player');
    expect(one({ level: 'none' })).toHaveLength(1);
  });
  it('refuses a checkout that is not a clean origin/main, a draft already there and malformed fragments', () => {
    expect(one({ atOriginMain: false })[0]).toContain("origin/main's head");
    expect(one({ clean: false })[0]).toContain('not clean');
    expect(one({ draftPresent: true })[0]).toContain(TITLE_MARKER);
    expect(one({ fragmentProblems: ['release/next/x/changelog.md: line 1: an empty item'] })[0]).toContain('malformed');
  });
  it('refuses a major before 1.0, through majorRefused', () => {
    expect(one({ majorRefusal: majorRefused('0.196.0', { major: true }) })[0]).toContain('nothing is major before 1.0');
    expect(one({ majorRefusal: majorRefused('0.196.0', { major: true, launch: true }) })).toEqual([]);
  });
  it('tells every reason at once', () => {
    expect(one({ atOriginMain: false, clean: false, releaseBranches: ['release/v1.0.0'], fragments: [], level: 'none' }).length).toBeGreaterThanOrEqual(4);
  });
  it('takes no branch: a feat/ argument points at npm run land', () => {
    expect(cutPositionalRefusal(undefined)).toBeNull();
    expect(cutPositionalRefusal('feat/zone-road')).toContain('npm run land -- feat/zone-road');
    expect(cutPositionalRefusal('whatever')).toContain('takes no argument');
  });
});

describe("the cut's state", () => {
  it('names the branch, the folded folders (all of them, sorted) and the issues they carry', () => {
    const fragments = [
      { name: 'zone-road', notes: '## Summary\n- x\n\nCloses #12\nRefs #3' },
      { name: 'combat-details', notes: 'Fixes #40' },
      { name: 'tooling', notes: '' },
    ];
    expect(newCutState({ version: '0.197.0', bump: 'minor', fragments })).toEqual({ branch: 'release/v0.197.0', version: '0.197.0', bump: 'minor', folded: ['combat-details', 'tooling', 'zone-road'], carried: [3, 12, 40] });
  });
  it('finds the tag of a version, the legacy vNN included, and the previous full run among the files', () => {
    expect(tagOfVersion(['v175', 'v0.196.0', 'nope'], '0.175.0')).toBe('v175');
    expect(tagOfVersion(['v175', 'v0.196.0'], '0.196.0')).toBe('v0.196.0');
    expect(tagOfVersion(['v175'], '0.196.0')).toBeNull();
    const files = ['full-v0.195.0.json', 'main-v0.196.0@aaaaaaaaaa-climb.json', 'full-v0.196.0.json'];
    const whole = () => ['zone', 'set', 'climb'];
    expect(previousFullRun(files, '0.196.0', ['zone', 'set', 'climb'], whole)).toBe('full-v0.196.0.json');
    expect(previousFullRun(files, '0.194.0', ['zone'], whole)).toBeNull();
    expect(previousFullRun([], '0.196.0', ['zone'], whole)).toBeNull();
  });
  it('does not use a previous full run that lacks a block the previous tag knows (#637)', () => {
    const files = ['full-v0.200.0.json'];
    expect(previousFullRun(files, '0.200.0', ['zone', 'set', 'climb'], () => ['climb'])).toBeNull();
    // Unreadable, or a tag that cannot list its blocks: nothing says it is whole.
    expect(previousFullRun(files, '0.200.0', ['zone'], () => null)).toBeNull();
    expect(previousFullRun(files, '0.200.0', null, () => ['zone'])).toBeNull();
    // A block newer than the previous tag is not asked of its run.
    expect(previousFullRun(files, '0.200.0', ['zone'], () => ['zone'])).toBe('full-v0.200.0.json');
  });
  it('gives the previous tag no block it does not know (#637)', () => {
    expect(previousBlocks(['zone', 'newer', 'climb'], ['zone', 'climb', 'gone'])).toEqual(['zone', 'climb']);
    expect(previousBlocks(['zone'], null)).toEqual([]);
    const src = readFileSync('tools/workflow/release.ts', 'utf8');
    expect(src).toContain('balanceParts(prevBlocks, ');
    expect(src).toContain('takeSnapshot(theirs, prevBlocks, prevOut, tree)');
    expect(src).toContain('previousFile ?? (prevMeasured ? ');
  });
  it("a crashed balance part is left out, and so are the other shards of its block", () => {
    const r = (id: string, ok: boolean, shard?: string, block = id) => ({ ok, part: { id, shard, args: [block] } });
    const results = [r('balance-climb', true, undefined, 'climb'), r('raid-1', true, '1/4', 'raid'), r('raid-2', false, '2/4', 'raid'), r('raid-3', true, '3/4', 'raid'), r('balance-routes', false, undefined, 'routes')];
    expect(usableParts(results).map((x) => x.part.id)).toEqual(['balance-climb']);
    expect(usableParts([r('a', true), r('b', true, '1/2', 'raid'), r('c', true, '2/2', 'raid')])).toHaveLength(3);
  });
});

describe("the cut's pull request body", () => {
  const notes = [
    { head: 'Summary', body: '- Adds the thing.\n\nCloses #12' },
    { head: 'Decisions', body: 'This fixes #40 for good, and closes #41 too.\nResolves #42' },
    { head: 'Measured', body: 'The climb: 100 h.' },
  ];
  const sections = [{ head: 'Changements', items: ['Une ligne.'] }];

  it('turns a closing word into see, anywhere in a line', () => {
    expect(neutralizeCloses('fixes #3, Closed #4 and resolved #5; refs #6')).toBe('see #3, see #4 and see #5; refs #6');
    expect(neutralizeCloses('no number: closes soon')).toBe('no number: closes soon');
  });
  it('carries the issues, never closes one, and merges the fragments\' measures with the cut\'s', () => {
    const body = cutBody({ sections, notes, carried: [12, 40, 41, 42], measured: 'The full balance report: nothing moved.' });
    expect(body).not.toMatch(/\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)\s+#\d+/i);
    expect(body).toContain('Carried: #12, #40, #41, #42');
    expect(body).toContain('## Summary\n\n- Adds the thing.');
    expect(body.indexOf('Carried:')).toBeLessThan(body.indexOf('## Measured'));
    expect(body.match(/## Measured/g)).toHaveLength(1);
    expect(body).toContain('The climb: 100 h.\n\nThe full balance report: nothing moved.');
    expect(body).toContain('see #40');
  });
  it('has no Carried line when nothing is carried, and no Measured when nothing was measured', () => {
    const body = cutBody({ sections, notes: [{ head: 'Summary', body: '- x' }], carried: [], measured: null });
    expect(body).not.toContain('Carried');
    expect(body).not.toContain('## Measured');
  });
  it('fits GitHub\'s limit: it drops the notes past the Summary, then the Summary, then the end of the balance report, never Carried (#466)', () => {
    const big = (head: string, n: number) => ({ head, body: `- ${'x'.repeat(n)}` });
    const report = Array.from({ length: 400 }, (_, i) => `    metric.${i}: 1 → 2 (+100 %)`).join('\n');
    expect(CUT_BODY_MAX).toBeLessThan(65_536);
    // The v0.197.0 cut: Decisions alone past the limit, the Summary under it.
    const lean = cutBody({ sections, notes: [big('Summary', 20_000), big('Decisions', 75_000), big('Open', 28_000), big('Measured', 9_000)], carried: [7, 16], measured: 'The full balance report: nothing moved.' });
    expect(lean.length).toBeLessThanOrEqual(CUT_BODY_MAX);
    expect(lean).toContain('## Summary\n\n- xxx');
    expect(lean).not.toContain('## Decisions');
    expect(lean).not.toContain('## Open');
    expect(lean).toContain("each carried issue's own landing pull request holds them");
    expect(lean).toContain('## Measured\n\nThe full balance report: nothing moved.');
    expect(parseCarried(lean)).toEqual([7, 16]);
    // The Summary itself too long.
    const bare = cutBody({ sections, notes: [big('Summary', 70_000)], carried: [7], measured: report });
    expect(bare.length).toBeLessThanOrEqual(CUT_BODY_MAX);
    expect(bare).toContain(generatedSummary(sections));
    expect(bare).toContain(report);
    // The balance report too long: cut at a line's end.
    const short = cutBody({ sections, notes: [], carried: [7], measured: report }, 5_000);
    expect(short.length).toBeLessThanOrEqual(5_000);
    expect(short).toMatch(/\(\+100 %\)\n\n_The balance report is cut short here/);
    expect(parseCarried(short)).toEqual([7]);
    // Under the limit, nothing changes.
    expect(cutBody({ sections, notes, carried: [12], measured: null })).toBe(cutBody({ sections, notes, carried: [12], measured: null }, Infinity));
  });
  it('reads the carried issues back from a body', () => {
    const body = cutBody({ sections, notes, carried: [41, 12, 40], measured: null });
    expect(parseCarried(body)).toEqual([12, 40, 41]);
    expect(parseCarried('## Summary\n\nNothing carried.')).toEqual([]);
    expect(parseCarried('Carried: #7, #7, #3\r\nmore')).toEqual([3, 7]);
  });
  it('says what the balance report did: skipped, compared, crashed', () => {
    expect(cutMeasured({ skipped: true, baseline: null, lines: [], crashed: [] })).toContain('--no-balance');
    const text = cutMeasured({ skipped: false, baseline: "v0.196.0's full run", lines: ['climb: 12 metrics compared, 0 moved beyond the noise.', '    xp: 1 → 2'], crashed: ['raid'] });
    expect(text).toContain("against v0.196.0's full run");
    expect(text).toContain('- climb: 12 metrics');
    expect(text).toContain('\n    xp: 1 → 2');
    expect(text).toContain('Crashed, so not in the comparison: raid.');
    expect(cutMeasured({ skipped: false, baseline: null, lines: [], crashed: [] })).toContain('could not be compared');
    const late = cutMeasured({ skipped: false, baseline: null, lines: ['a'], crashed: ['set', 'gear', 'raid'], timedOut: ['set', 'gear'] });
    expect(late).toContain('Cancelled at the time limit, so not in the comparison: set, gear.');
    expect(late).toContain('Crashed, so not in the comparison: raid.');
    const r = (args: string, ok: boolean, timedOut?: boolean) => ({ ok, timedOut, part: { kind: 'balance', args: args.split(',') } });
    // A group with one shard out of time loses its blocks to the limit; one that also crashed is a crash.
    expect(timedOutBlocks([r('set,gear', true), r('set,gear', false, true), r('zone', false, true), r('zone', false), r('climb', true)])).toEqual(['set', 'gear']);
    expect(cutMeasured({ skipped: false, baseline: null, lines: ['a'], crashed: [] })).toContain('the committed refs');
  });
});

describe('what landed during a cut', () => {
  const log = `${'a'.repeat(40)}\tAdd the road\n${'b'.repeat(40)}\tFix the bar\n\n`;
  it('reads the subjects of the commits main gained', () => {
    expect(parseLanded(log)).toEqual([
      { sha: 'a'.repeat(40), subject: 'Add the road' },
      { sha: 'b'.repeat(40), subject: 'Fix the bar' },
    ]);
    expect(parseLanded('')).toEqual([]);
  });
  it('lists them oldest first under « Landed during the cut: », a second round adding to the first', () => {
    const body = '## Summary\n\n- x\n\nCarried: #3\n';
    const first = withLanded(body, [
      { sha: 'a', subject: 'Add the road', pr: 12 },
      { sha: 'b', subject: 'Fix the bar', pr: null },
    ]);
    expect(first).toBe('## Summary\n\n- x\n\nCarried: #3\n\nLanded during the cut:\n- Fix the bar\n- Add the road (#12)\n');
    const second = withLanded(first, [{ sha: 'c', subject: 'Tune the climb', pr: 14 }]);
    expect(second).toContain('Landed during the cut:\n- Fix the bar\n- Add the road (#12)\n- Tune the climb (#14)\n');
    expect(second.match(/Landed during the cut:/g)).toHaveLength(1);
    expect(second.startsWith(body.trimEnd())).toBe(true);
    // The same landing twice is listed once; nothing landed leaves the body alone.
    expect(withLanded(second, [{ sha: 'c', subject: 'Tune the climb', pr: 14 }])).toBe(second);
    expect(withLanded(body, [])).toBe(body);
  });
});

describe('a stale cut fails, it is never renumbered', () => {
  it('names the tag that exists, or the version that is next now', () => {
    expect(staleCut({ version: '0.197.0', tags: ['v0.196.0'], next: '0.197.0' })).toBeNull();
    expect(staleCut({ version: '0.197.0', tags: ['v0.196.0', 'v0.197.0'], next: '0.198.0' })).toContain('The tag v0.197.0 exists already');
    expect(staleCut({ version: '0.197.0', tags: ['v0.196.0'], next: '0.196.1' })).toContain('v0.196.1 is');
    expect(staleCut({ version: '0.197.0', tags: ['v196'], next: '0.198.0' })).toContain('no longer the next version');
  });
  it('comments on a carried issue with the version and the pull request', () => {
    expect(shippedComment('0.197.0', 'https://github.com/o/r/pull/9')).toBe('Shipped in v0.197.0: https://github.com/o/r/pull/9');
  });
});

describe('flaky e2e tests', () => {
  const log = [
    '  1 flaky',
    '    [chromium] › tests/e2e/alchemy.spec.ts:4:1 › Alchemy and the timed buffs ─────',
    '  1 failed',
    '    [chromium] › tests/e2e/story-dungeon.spec.ts:13:1 › story: a dungeon ',
    '  30 passed (8.2m)',
  ].join('\n');

  it('names the tests that passed on a retry, not the failed ones', () => {
    expect(flakyTests(log)).toEqual(['tests/e2e/alchemy.spec.ts › Alchemy and the timed buffs']);
    expect(flakyTests('  30 passed (8.2m)')).toEqual([]);
  });

  it('reaches QA through what the gate prints, a green part included', () => {
    const part: Part = { id: 'e2e', kind: 'e2e', args: [] };
    const out = resultLines([{ part, ok: true, seconds: 1, log, dir: null }]).join('\n');
    expect(flakyOfGate(out)).toEqual(['tests/e2e/alchemy.spec.ts › Alchemy and the timed buffs']);
  });
});

import { scopeBase } from '../../tools/workflow/lib.ts';

describe("integrate's scope: the branch's own paths, not main's (#613)", () => {
  it('leaves out the commits of a newer main the work caught up with, and keeps a feature ahead of main', () => {
    const dir = mkdtempSync(join(tmpdir(), 'ga-scope-'));
    const g = (...args: string[]): string => {
      const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...args], { cwd: dir, encoding: 'utf8' });
      expect(r.status, args.join(' ')).toBe(0);
      return r.stdout.trim();
    };
    const commit = (file: string): void => {
      writeFileSync(join(dir, file), `${file}\n`);
      g('add', file);
      g('commit', '-m', file);
    };
    const paths = (feature: string, branch: string): string[] => g('diff', '--name-only', scopeBase(feature, branch, dir, 'main'), branch).split('\n').filter(Boolean).sort();
    try {
      g('init', '-b', 'main');
      commit('base.ts');
      // The feature left on the old main, the work caught up with a newer one (#570: feat at 03b72c0, the work on 350ad35).
      g('branch', 'feat');
      commit('world.json');
      commit('sim.ts');
      g('checkout', '-b', 'work');
      commit('ui.ts');
      expect(paths('feat', 'work')).toEqual(['ui.ts']);
      // A feature ahead of main (an earlier integration) keeps its own base: its commits are not the work's.
      g('checkout', '-b', 'feat2', 'main');
      commit('earlier.ts');
      g('checkout', '-b', 'work2');
      commit('mine.ts');
      expect(paths('feat2', 'work2')).toEqual(['mine.ts']);
      // The feature already fast-forwarded to the work (QA's gates, then a QA rerun, #622): the work's paths since main, not none.
      g('checkout', 'feat2');
      g('merge', '--ff-only', 'work2');
      expect(paths('feat2', 'work2')).toEqual(['earlier.ts', 'mine.ts']);
      // No upstream ref: the feature's merge-base, as before.
      expect(scopeBase('feat', 'work', dir, 'refs/remotes/origin/main')).toBe(g('merge-base', 'feat', 'work'));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
