---
name: release
description: How to release a finished feature of Azeroth Idle Companion as one version - checking the fragment, the three stages of npm run release, the French changelog entry, curating the pull request's description, landing, and cleaning up. Used by a session that built a feature by hand, and by the manager when the pipeline's release stage stopped; one release at a time, after the owner's OK.
---

# Releasing a version

A version is a finished feature: one pull request `vX.Y.Z: <English title>`, squash-merged, tagged by the Action. `docs/commands/workflow.md` describes the tool in full. One release at a time: the second catches up with `origin/main` first and takes the next version. A version is `X.Y.Z` (the old `vNN` is `v0.NN.0`).

## Before

- The owner said yes to **this** release (the changelog lines, the titles, the measured numbers).
- `git fetch`. The feature holds `origin/main`'s head; if not, catch up and integrate again first (the `catch-up` skill).
- Read every fragment under `release/next/`: `changelog.md` in French (what a player sees; Classic's names in English; nothing claimed that the game doesn't do; empty when players see nothing), `notes.md` in English under its five headings.
- `git status` in the **main checkout**: `--land` switches it to `main` and pulls. It must be clean and not serving the owner's dev server on another branch.

## Where to run it

The tool runs from any checkout that has `feat/<topic>` checked out. Use a release worktree when the main checkout is busy or dirty:

```
git worktree add ..\<checkout>-release-<topic> feat/<topic>
# junctions, from PowerShell only (the Bash tool eats the backslashes):
cmd /c mklink /J ..\<checkout>-release-<topic>\node_modules C:\…\<checkout>\node_modules
cmd /c mklink /J ..\<checkout>-release-<topic>\local C:\…\<checkout>\local
```

## The three stages

1. **`npm run release -- feat/<topic> [--major]`** takes the next version and writes a draft entry titled `<<TITLE>>` on top of `src/ui/changelog.ts`. The bump follows the fragments: every player line under `## Corrections` is a fix (Z + 1), anything else a minor (Y + 1, Z = 0); a major (X + 1) only with `--major`, which is the owner's call (ask, never guess). It prints the bump it took: check it is the one you expected.
   Rewrite it for the player: a French title and French lines, what they will see, not how the code changed. A branch with nothing visible to a player takes **no version** (the owner, 2026-11-21): stage 1 writes no entry and says so, and the pull request is titled with the English title alone; no tag, no milestone.
2. **`npm run release -- --finish --title "<English title>" --push`** runs the full local gate (check, all the unit tests, the full e2e), commits, pushes and opens the pull request.
   - It waits for the machine's gate lock on its own (the `gate` skill); `--workers 4` on a busy machine.
   - `--skip-e2e` only for a version that touches no code the e2e plays (docs, tooling). A fix to the tools and not the game always takes it, with no balance block before or after (the owner, 2026-11-21: « don't run the balance, etc. »); check and the unit tests are its gate.
   - A failed gate commits nothing: fix or rerun, then run `--finish` again. Rerun after the commit and it only pushes.
3. **Check the pull request's description** before landing: it becomes the squash commit's body, so `git log` carries it.
   - `gh pr view <n> --json body -q .body`. The summary says what the version does; decisions carry their reason; the measured table is the final one (lanes' notes go stale); each issue is closed once; it ends with the attribution line this session was given.
   - Fix it with `gh pr edit <n> --body-file <file>`.
4. **`npm run release -- --land`** waits for CI (about 10 min: check and the unit tests), re-checks that its version is still next, squash-merges, fast-forwards the local `main`, waits for the tag and closes the milestone.

`--dry-run` on any stage prints every write and every GitHub call instead of doing it.

## If the main checkout can't be touched

Land by hand: `gh pr checks <n> --watch`, `gh pr merge <n> --squash --subject "vX.Y.Z: <title>" --body-file <file> --delete-branch`, `git fetch origin main:main` (only when `main` isn't checked out anywhere), wait for the tag `vX.Y.Z`, close the milestone.

## After

- Remove the release worktree: unlink its junctions first (`cmd /c rmdir ..\<checkout>-release-<topic>\node_modules`, the same for `local`; never a recursive delete through a junction), then `git worktree remove --force`, then `git branch -D feat/<topic>` (squash-merged, so git doesn't see it as merged).
- `git worktree list` and `git branch --list 'feat/*' 'work/*'`: nothing of the feature is left.
- Another feature in flight (a session's branch, the pipeline's issue) must catch up with the new version: say so to the owner, and what the version touched.
- Start `npm run balance:main` in the background (it waits for the gate lock): the climb's « before » of every branch on that version, `local/workflow/main-vX.Y.Z-climb.json` (the `balance-ab` skill), and every route played, `main-vX.Y.Z-routes.json` (the workshop's « Simulate » compares with it). Since issue #178 every `integrate` of a sim change runs the climb and compares it with that file: skip it only when no branch on this version touches the sim. A change that landed with no version (tooling, docs) never starts it: the last version's base still holds.
- A sim change: the balance ref is measured on `main` after the release, and pinned only when the owner says so (`vX.Y.Z: pin the … ref` is the one kind of commit made on `main`).
- A deploy is separate: the owner promotes a tag (Actions > Deploy to Netlify).
