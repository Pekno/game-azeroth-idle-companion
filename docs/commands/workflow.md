# The worktree, integrate and release scripts

Part of the commands' docs (docs/commands.md).

## `npm run worktree:new`

`node tools/workflow/worktree.ts new <name> [--base <branch>]`: **local only**.
A worktree beside the main checkout (`..\<checkout>-<name>`: the main checkout's folder name, then the worktree's, found from `git worktree list`'s first entry, so it works from inside another worktree too) on a new branch `work/<name>` off `--base` (default: the current branch; refused on `main`).
The client's pictures are fetched into it from their store (`npm run assets:fetch`, `docs/commands/assets.md`: git checks none of them out), as they are after `integrate`'s rebase, before `release --finish`'s gate and after `release --land` moved the main checkout.
`local/` is a junction to the main checkout's; `node_modules/` too while the two `package-lock.json` have the same text, otherwise `npm ci` runs in the worktree.
It writes the gitignored `.worktree.json` (`name`, `e2ePort`, `dashboardPort`, `main`, `base`: the first free ports from 4174 and 5181 that no other worktree holds and that can be bound now) copies the main checkout's `.claude/settings.local.json` into the worktree's `.claude/` (a git-ignored per-folder file: without it a session opened there starts without the main checkout's permissions and plugins; a copy, not a link, so a session may add permissions there; `worktree:remove` needs no special case, since `git worktree remove` deletes ignored files) and creates the empty `release/next/<name>/changelog.md` (uncommitted: the branch's fragment; `notes.md` is written when there is something to decide or measure), only when the base branch doesn't already hold one: a worktree recreated off a branch that holds the fragment (resuming a feature after `worktree:remove`) keeps it and says « kept » (`ensureFragment` in `lib.ts`; it used to empty it, issue #173).
`playwright.config.ts` takes `E2E_PORT`, else the `.worktree.json` port, else 4173 (off 4173 it never reuses a running server), and the dashboard's Vite config takes `DASHBOARD_PORT`, else `.worktree.json`, else 5180.
Run `npm test` and the bakes from the worktree's upper-case path (`C:\…`)
## `npm run worktree:remove`

`node tools/workflow/worktree.ts remove <name>`: refuses if `local/` is not a junction or another link sits at the top of the worktree;
unlinks the junctions (`rmdir` on the link itself, after `lstat` says it is one, never a recursive delete through it; a real `node_modules/` from `npm ci` is left to git), checks the main checkout's `local/` is unchanged, deletes the untouched empty fragment, then `git worktree remove` (it keeps the worktree when it has changes).
`work/<name>` is deleted only when merged into the branch it was cut from (`base` in `.worktree.json`) or into the current branch; otherwise it says it is kept
## `npm run integrate`

`node tools/workflow/integrate.ts <work/name or name> --into <feat/topic> [--full] [--e2e all|none|a,b] [--blocks none|a,b] [--workers n] [--no-lock] [--plan [--paths a,b]]`: **local only**.
Finds the branch's worktree (an error if it has none or is dirty: `git status --porcelain` must be empty, so the untracked empty `release/next/<name>/changelog.md` counts unless it is committed first), rebases it on the feature there (a conflict exits 1 and leaves the rebase to resolve;
after `git rebase --continue` a rerun skips the rebase because the branch already holds the feature's head), runs `npm ci` when its `package-lock.json` differs from the main checkout's (unlinking the `node_modules` junction first), then check (both tsconfigs) and all the unit tests, then only what the change touches, from the worktree's upper-case path (the e2e on its `.worktree.json` port, `E2E_PORT`), stopping at the first failure with its output;
on green it fast-forwards the feature (`git merge --ff-only` in the worktree that has it checked out, which must be clean, else `git fetch . <branch>:<feature>`).
Prints each step's time and the total.
**The conflict path** (tried on 2026-11-13 with two throwaway worktrees editing the same line, issue #93):
the rebase stops, `integrate` exits 1 and prints the conflicting files (`git diff --diff-filter=U`) and what to do; the worktree is left in the middle of the rebase, on a detached HEAD.
Resolve there (`git add`, `git rebase --continue`, or `git rebase --abort`), then rerun: the branch holds the feature's head, so the rebase is skipped and the gates run.
Rerunning before the rebase is finished stops at once with the same list (`rebaseInProgress`), where it once said « has no worktree » (git lists a worktree mid-rebase without its branch; `worktreeOf` now also finds the worktree whose `rebase-merge/head-name` is the branch) and then « uncommitted changes ».
A `git rebase` that fails without leaving a stopped rebase (a dirty tree, a bad ref) says so, instead of calling it a conflict.
`tests/unit/workflow-rebase.test.ts` plays it on a temp repository with two worktrees.
**Its own code and the rebase:** the process loads its modules before it rebases, so when the rebase changes integrate's own code in the worktree it runs from (`tools/workflow/`, or `tools/balance/report.ts` the comparison reads: `INTEGRATE_CODE`, `ownCodeChanged` in `lib.ts`), it prints « integrate's own code changed in this rebase (…): this run goes on with the old one; rerun it to use the new one. » and goes on; it does not rerun itself (the owner, 2026-11-15, issue #162: a branch on a pre-v139 base kept running the comparison v139 had fixed).
Run from another checkout, the rebase doesn't change the running code and nothing is printed.
Three levels of checking: while working, check and the related unit tests; here, the scope; at `release --finish`, the full e2e once.
Unit tests are scoped only for a docs-only change: when every changed path falls under the « nothing replayed » rules (`NOTHING_PATHS`: `docs/**`, `*.md`, `release/next/**`, `balance/refs/**`, `.github/**`, `.gitignore`, `.gitattributes`), `scopeOf(...).unit` is the four files that guard them (`release-fragments`, `changelog`, `workflow`, `workflow-scope`), the plan says « unit tests: 4 files (docs-only change) » and `vitest run <files>` takes a few seconds; any other change keeps `unit: 'all'` (the suite is the cheap safety net for code: no picking of related tests), `--full` forces all, and `release --finish` always runs all.
When the unit tests fail, integrate prints a hint: a timeout while another worktree runs the e2e or a balance is a known cause, rerun on a quieter machine.
The scope is `tools/workflow/scope.ts`: a table of rules (changed paths → e2e specs, balance blocks, why) and `scopeOf(paths)`, checked by `tests/unit/workflow-scope.test.ts` (real blocks, real specs, every spec reachable).
It runs on `git diff --name-only <feature>...<branch>`, prints its plan (specs, blocks, what is skipped and why) after the rebase, runs `playwright test` on those specs when there are any (`all` for a change every screen shows: the fixture, the boot, the HUD, the world, the client art), then `node tools/balance.ts --blocks … --json local/workflow/<name>-<sha7>.json`.
A spec the table names that is not on disk is skipped with a warning; a source file no rule knows runs the zone story (UI) or the `zone`, `combat` and `dungeons` blocks (sim), and the plan says `unmapped`.
The heavy blocks (`set`, `raid`, `offline`, `professions`, `reputation`, `pvp`: the bulk of the report's ≈ 32 min) are never run by the scope: the plan prints « not run (heavy) » with them; `--blocks pvp` runs one, and the release is the place for the full report.
The climb is not one of them since v148 made it ≈ 6 min (issue #178, the owner, 2026-11-16: « If it takes 6 minutes I think we can have Climb in every sim integrate »): v148's `balance:main` ran it in 374 s of wall on 15 workers, 5,043 s of compute over its 492 units, its slowest seed (one 1→60 climb, 306 s) setting the wall; an integrate of a comment in `src/sim/zone.ts` on 2026-11-16, alone on the machine, took 564 s: 72 s of unit tests, 119 s of e2e and 372 s of balance (`zone`, `zone-grouped`, `outing-length`, `zones` and the climb, 0 of its 232 metrics moved against `main-v148-climb`).
Every sim rule that can move XP, gold, loot, fights or zone play names it: the core, the hero and the genre numbers, zone play, the world, `buildContent` and the talent gates, the fight engine, poisons, pets and totems, loot, items, gear and repairs, sets, bags, supplies and buffs, dungeon runs and the queue, kick votes, the trainer and the talents, world PvP, rares, mounts, the hero's reputation and the factions, and mastery.
It leaves out what the climb's hero never plays: the guild and the other guilds, the raid, the offline catch-up, the professions and crafts, the dummy, the Town goals, achievements and what the bar shows (and the save, the UI and `tools/balance/**`).
After the blocks, each one's metrics are compared with the newest committed ref that holds it, by the dashboard's rule (`diffSnapshots`, `significant`, `diffConfig` of `tools/balance/report.ts`): the metrics that moved beyond the noise, the CONFIG values that differ, « no ref holds this block » when none does.
The base's own run comes first: a `local/workflow/main-vX.Y.Z-<blocks>.json` of the branch's version (its `src/ui/changelog.ts`'s top entry: a branch never edits it; the legacy `main-vNN-<blocks>.json` of the versions up to v176 is read as `main-v0.NN.0-<blocks>.json`, `parseMainBefore`, `mainBeforeFile`), made once per version by `npm run balance:main` (`docs/commands/balance.md`), is put in front of the refs (`loadMainBefores` in `compare.ts`), so the climb is compared with its true « before » rather than a ref several versions old (issue #170).
When the plan runs a block `balance:main` makes (the climb, the routes) and no such run of the branch's version holds it, integrate says so with the plan, before anything long runs, and again under the comparison: « !! no base run of v0.148.0 for climb: local/workflow/main-v0.148.0-climb.json is missing, so it is compared with the committed refs only (several versions old: read it as noise). » and the command, `npm run balance:main` (`missingMainBefores`, `mainBeforeMissingLines` in `lib.ts`, tested in `tests/unit/workflow.test.ts`, issue #178); `--plan` prints the same lines.
The new snapshot and the refs are read by one reader, `readSnapshot` of `tools/workflow/compare.ts`, which revives them: JSON writes a metric no seed reached (NaN) as `null`, and a snapshot compared unrevived reads it as 0 (before v139 the new one was, and the formatter crashed on it: issue #162).
A value missing on one side prints `n/a`, without a percentage, and the formatter prints `n/a` for anything that is not a number rather than throw.
A balance difference is information to read, never a failure; only a crash of the report fails the step.
`--plan` prints the plan and exits without rebasing or running anything; `--paths a,b` plans for those paths instead of the branch's diff (« what would this change run? »).
`--full` runs the full e2e and no balance; `--e2e all|none|a,b` and `--blocks none|a,b` (heavy blocks allowed) replace the scope's choice.
`--no-e2e` is `--e2e none`, with a loud line: for a branch that cannot change the game (docs).
`--workers n` is passed to Playwright (`--workers=n`) for the e2e on a loaded machine; without it Playwright picks.
Before its gates (after the rebase and the plan), it takes the machine's gate lock, below; `--no-lock` skips that.

## `npm run release`

`node tools/workflow/release.ts`: three stages, **local only** except where it calls `gh`.
**A version is a semantic version `X.Y.Z`** (`src/version.ts`, the owner, 2026-11-28): the old `vNN` is `v0.NN.0` (v176 is 0.176.0, tagged `v176`), the next release is `v0.177.0`. The bump is chosen from the fragments (`bumpOf` in `lib.ts`): every player line of every fragment under `## Corrections` is a **fix** (Z + 1); anything else (`## Changements`, or no heading) is a **minor** (Y + 1, Z = 0); a **major** (X + 1, Y = Z = 0) only when stage 1 is started with `--major` (the owner's call, never inferred; refused on a release with no player line). It applies to the highest of the changelog's top entry and the `v*` tags, `vX.Y.Z` and the legacy `vNN` alike (`nextVersion`, `versionTags`).
**A branch with no line for the player takes no version** (the owner, 2026-11-21: « versions are for game changes only »): when no fragment's `changelog.md` holds an item, stage 1 writes no changelog entry and records no version in the release state; `--finish --title` runs the same gate, commits the fragments' removal as `<English title>` (a title that starts with « vX.Y.Z: » is refused, and so is a branch that edits `src/ui/changelog.ts`), and `--push` opens the pull request with that title and no milestone; `--land` accepts a title with no version only when the pull request leaves the changelog alone, squash-merges, and stops there: no tag (the tag workflow tags `vX.Y.Z:` commits only), no milestone. What follows describes a version.
`feat/<topic> [--major]`: on that clean branch, `git fetch`, refuses unless it contains `origin/main`'s head, takes the next version (above), refuses malformed fragments (`fragmentProblems`: a heading the changelog or the notes do not allow, an empty item, a `vault/` folder), folds every `release/next/*/changelog.md` (folder-name order) into one draft entry on top of `src/ui/changelog.ts` with `title: '<<TITLE>>'` (`sections: []` when no fragment has a line) and records the version and its bump in `.git/ga-release.json` (a state an older build wrote, with the number `NN`, is read as `0.NN.0`).
It prints the two things to write: the player's entry in French in `changelog.ts` (a French title, French lines), and the English title to pass to `--finish`.
`--finish --title "<English title>" [--push] [--skip-e2e]`: needs the English title of the version (the first time; it is kept in `.git/ga-release.json`, so the `--push` rerun and `--land` reuse it; a title with accented letters is refused);
the French title stays in the changelog entry only.
It refuses while the marker is in the file, when the top entry is not the recorded version or when that version is no longer next against `origin/main` (with the recorded bump);
runs the full local gate: check, all the unit tests, the full e2e on a free port (the one place the whole e2e runs; CI has none), stopping at the first failure with nothing committed;
`--skip-e2e` leaves the e2e out, loudly, for a version that touches no code the e2e plays (docs, tooling); `--workers n` goes to Playwright; the gate waits for the machine's gate lock (below) unless `--no-lock`;
folds the `notes.md` files and keeps them in `.git/ga-release-notes.json` (so a rerun that only pushes still has them);
deletes `release/next/` and then `release/` once empty (git keeps no empty folder, so the husk of `release/` stayed in the working tree: the empty folder seen at v123; `pruneEmptyDirs`);
commits `vX.Y.Z: <English title>` (with `Co-Authored-By: $GA_COAUTHOR` when set).
When the changed paths (against `origin/main`) include the sim lane, it ends with a reminder: the balance ref is measured on `main` after landing, and the heavy blocks the scope maps those paths to (the climb no longer among them) are the ones the integrations skipped.
With `--push` it also pushes the branch, makes the milestone `vX.Y.Z` and the `lane:world|sim|ui|tooling` labels the changed paths call for (`tools/import-cmangos/`, `world.json`, `client.json` and the sheets: world;
`src/sim/`, `src/save/`, `src/content/`, `tools/balance`, `balance/`: sim;
`src/ui/`, `render/`, `styles/`, `fx/`, `src/assets/`: ui;
the rest: tooling; `src/ui/changelog.ts` and `release/next/**` belong to no lane, so a release never gets `lane:ui` just for its changelog entry) and opens the pull request into `main` (title: the commit's subject; body, all English: `## Summary` merged across the fragments, or one generated line when none has one (« No player-visible change. » when the changelog entry has no line, else « Player-visible changes: see the in-game changelog entry in `src/ui/changelog.ts` (French, shown to players). »), then `## Decisions`, `## Rejected`, `## Open` and `## Measured` merged across the fragments (items in folder-name order, a heading left out when empty), then the `Closes #n` found in the fragments and commit messages, each once: a note line that only closes issues (`Closes #12`, `- Closes #12, closes #13`) is taken out of its section (`stripCloses`), since v139 to v142 each printed them twice;
run it again after the commit and it only pushes).
`--land [feat/<topic>]`: finds the PR, `gh pr checks --watch` (a failed check stops it), re-checks its version against `origin/main` (`parseVersionSubject` reads the title: `vX.Y.Z: …`, or a legacy `vNN: …`, whose tag stays `vNN`), `gh pr merge --squash --subject "vX.Y.Z: <English title>" --body-file <temp file> --delete-branch` (the body is the whole PR description, so `git log` on `main` carries the decisions; a file because a long body does not fit a command line), `git switch main && git pull --ff-only` in the main checkout, waits up to 2 minutes for the tag `.github/workflows/tag.yml` makes, closes the milestone, prints the duration.
`--dry-run` prints every write, commit, push and `gh` call instead of doing it.

## The gate lock

`tools/workflow/lock.ts`: **one heavy job at a time on the machine**, whichever worktree or session starts it.
`npm run integrate` (its gates), `npm run release -- --finish` (its gate) and `npm run balance` (the whole run) take it; nothing else does (a lone `vitest run <file>`, a spec, a bake).
The lock is the file `local/workflow/gate.lock` of the main checkout (every worktree's `local/` is a junction to it), created with the exclusive flag and holding `{ pid, cmd, dir, since }`.
A job that finds it held waits, polling every 5 s and printing who holds it once a minute (« gate lock: waiting for « integrate … » (pid …, in …, running for 7 min) »); a lock whose process is dead, or a file that is not a lock, is dropped and taken.
The holder sets `GA_GATE_LOCK` in its environment, so a job it starts itself takes nothing (integrate's own balance run); it removes the file when it exits, an interrupt included.
`--no-lock` on each of the three commands runs without it, saying so: for a deliberate light run, not to jump the queue.
Outside a checkout nothing is locked (`gateLockPath` returns null).
It came from 14–15 Nov 2026: five features in flight, and every session's gates failed on timeouts while the others ran climbs and e2e (33 load-only e2e failures in one integrate, 17 node processes at 100 % CPU); three sessions wrote their own poller.
The pure part (`parseLock`, `lockVerdict`, `lockWaitLine`) is in `tools/workflow/lib.ts`, tested in `tests/unit/workflow.test.ts` (« the gate lock »).

## `npm run decisions:audit`

`node tools/workflow/decisions.ts [--fix]`: **local only** (it reads GitHub with `gh`).
Lists the open issues whose bookkeeping lags behind the owner's answer, the rule of CLAUDE.md's « Starting work »: an answer is a comment holding « **Decided (the owner, …)** » (`DECIDED_MARK`), and such an issue must be labelled `decided` or, once the owner says it is ready, `task` (never both: the flow is decision → decided → task, one label at a time, 2026-11-14), no longer `decision`, and recorded on a page of `docs/design/decisions/` by an entry's dated line, « 13 Nov 2026 (issue #70, closed). » (`recordedIssues`; a mere mention such as « (#41) » or « reversed by issues #27 and #67 » does not count).
Four findings, by issue: `unlabelled` (answered, neither `decided` nor `task`), `still-decision` (answered, still `decision`), `still-decided` (a `task` still labelled `decided`), `unrecorded` (answered or labelled `decided`, and no dated line on any page).
`--fix` sets the labels (`gh issue edit <n> --add-label decided`, `--remove-label decision`, `--remove-label decided` on a `task`) and prints each call; the docs are written by hand, so an `unrecorded` issue is only listed.
It exits 0 when nothing is left, 1 otherwise (2 when `gh` fails).
An issue recorded once and answered again later (#14, #10 on 2026-11-13) counts as recorded: the audit sees the issue, not each answer.
Run it after the owner answers a batch of issues, and before a session starts building `decided` ones.
It came from 2026-11-13, when 34 answers sat in comments with neither the label nor a page (recorded by the same feature, `feat/decision-bookkeeping`).
The pure part (`decisionProblems`, `recordedIssues`) is in `tools/workflow/lib.ts`, tested in `tests/unit/workflow.test.ts` (« the decided issues »).

## The fragments

`release/next/<name>/` holds, per branch: `changelog.md` (French, the only text of a fragment a player reads: the player's lines: `- ` items, optionally under `## Changements` / `## Corrections`; empty when players see nothing; no version in it; the headings pick the bump: only `## Corrections` is a fix) and an optional `notes.md` (English, free Markdown, the version's design notes for the pull request description, English like everything but what a player reads).
`notes.md` allows these headings only, all optional: `## Summary` (what the version changes, for a developer reading the PR: a few bullets, English), `## Decisions` (what was decided and why, with the owner's words quoted when they settle something), `## Rejected` (ideas turned down, with the reason), `## Open` (what is left for the owner to decide: each is or becomes a GitHub issue, cite `#n`), `## Measured` (numbers a reviewer needs: before and after of a balance block, timings).
A decision or a rejected idea is also written in `docs/design/decisions/<topic>.md`, under its topic: the notes are the version's record, the docs the lasting one.
There is no `vault/` folder any more (the Obsidian vault notes were ported into `docs/` and deleted on 2026-11-13): `tests/unit/release-fragments.test.ts` and the release script refuse one, and their message says where the notes go now.

## Two features at once

Several `feat/<topic>` branches can be in flight, each with its own worktrees.
The first to release lands as `vX.Y.Z`; the second's `release` stage 1 refuses until its branch contains `origin/main`'s head (`git rebase origin/main`), and then takes the next version: the fragments make that rebase conflict-free, as no branch edits `src/ui/changelog.ts`.
`--land` re-checks that its version is still the next one against `origin/main` and refuses otherwise.

