---
name: release
description: How to cut a version of Azeroth Idle Companion from what has landed on main - when to cut, the three stages of npm run release (or the « Cut a version » workflow), the French changelog entry and the English title, the full balance report in the pull request, resuming a cut that stopped, and a landing that arrives during a cut. Used by a session on the owner's command, or by the manager when the cut workflow stopped; one cut at a time. Not for landing a branch (`land`), bringing a branch up to date (`catch-up`), or a gate that goes red (`gate`).
---

# Cutting a version

A cut folds every fragment `main` holds (`release/next/`, left there by each landing) into **one version**: one pull request `vX.Y.Z: <English title>` on a branch `release/vX.Y.Z`, squash-merged and tagged by the Action. The landings already closed their issues, so the cut closes none: it sets the milestone `vX.Y.Z` on the issues it carried and comments « Shipped in » on each. `docs/commands/workflow.md` (« `npm run release`: the cut ») describes the tool in full, `docs/commands/pipeline.md` (« The cut ») the workflow. A version is `X.Y.Z` (the old `vNN` is `v0.NN.0`).

## When

- **The owner says so**, never inferred. Before, show him what the cut would take: `git fetch`, then `npm run release -- --dry-run` from a clean detached checkout of `origin/main` prints the version and its bump, the folded fragments, the carried issues and the draft entry, and writes nothing. A cut is refused when no fragment has a line for the player: a version is a game change.
- The bump follows the fragments' headings (a fix when every player line is under `## Corrections`, a minor otherwise). A major is `--major`, **his call**, refused on 0.x; `--major --launch` makes 1.0.0. Ask, never guess.

## The workflow (the usual way)

`gh workflow run pipeline-cut.yml`, with `-f dry_run=true` first the first time and whenever in doubt: every stage prints what it would write and nothing is done, and the job summary says what each printed. The inputs are `major`, `launch`, `dry_run` and `no_balance` (the full balance report skipped, said in the pull request). It does the three stages below, with the release editor writing the French entry and the English title, as the owner's token for the push and the merge. One at a time; the full gate takes about two hours of wall clock. A run that stopped is run again: it resumes from what GitHub holds (an open pull request goes straight to the landing).

## By hand

Run it from a clean **detached** checkout of `origin/main`: a worktree beside the main checkout when that is busy.

```
git worktree add --detach ..\<checkout>-cut origin/main
# junctions, from PowerShell only (the Bash tool eats the backslashes):
cmd /c mklink /J ..\<checkout>-cut\node_modules C:\…\<checkout>\node_modules
cmd /c mklink /J ..\<checkout>-cut\local C:\…\<checkout>\local
```

1. **`npm run release [-- --major [--launch]]`** takes the next version, makes `release/vX.Y.Z` and writes a draft entry titled `<<TITLE>>` on top of `src/ui/changelog.ts`. It prints the bump: check it is the one you expected. Rewrite the entry for the player: a French title and French lines, what they will see, not how the code changed, Classic's names in English, nothing the fragments do not say; keep the headings (they are the bump) and merge the lines two fragments share. Pick the English title for the commit, the pull request and the tag: what the version is as a whole, no accent.
2. **`npm run release -- --finish --title "<English title>" --push`** runs the full gate (check, all the unit tests, the whole e2e) and the full balance report, heavy blocks included, **as information** (`local/workflow/full-vX.Y.Z.json`, compared with the previous version's; only a crashed block is listed), deletes only the folded fragments, commits and opens the pull request with the milestone.
   - It waits for the machine's gate lock (the `gate` skill) and takes hours: start it in the background; `--workers 4` on a busy machine.
   - `--no-balance` skips the report, loudly. `--skip-e2e` only for a cut that touches no code the e2e plays, and only with the owner's word: a cut has player lines, so it almost never does.
   - A failed gate commits nothing: fix it on `main` by a landing, drop this cut, start again. Rerun after the commit and it only pushes.
3. **Read the pull request's description** before landing it: it becomes the squash commit's body. `Carried: #…` lists the issues (never a `Closes`), `## Measured` holds the balance comparison, « Landed during the cut: » lists what reached `main` meanwhile. `gh pr edit <n> --body-file <file>` fixes it.
4. **`npm run release -- --land`** waits for CI (check and the unit tests), takes the land lock, merges, waits for the tag, then sets the milestone and comments on each carried issue and closes the milestone.

`--dry-run` on any stage prints every write and every GitHub call instead of doing it.

## A cut that stopped

- **By the workflow:** its summary says where and how to resume; run it again. To drop the cut: `git push origin --delete release/vX.Y.Z`, close its pull request, run it again.
- **The gate or CI went red:** a flake reruns (`gh run rerun`); a real failure is `main`'s and is fixed by a landing, after which the cut is dropped and started again, since its fragments changed.
- **`--land` exits 11** (the rebase on a `main` that moved stopped on a conflict, often the changelog or a fragment): resolve it by hand on the branch (the `catch-up` skill), `git rebase --continue`, rerun `--land`. The workflow has no merge agent for it.
- **`v… is no longer the next version`** (someone tagged by hand): nothing is renumbered. Drop the cut and start again.
- **A landing arrives during the cut** and is not blocked. Its code is in the tagged commit, its player lines wait for the next version, and its fragment stays on `main`: the cut deleted only the folders it folded.

## After

- Remove the cut's worktree: unlink its junctions first (`cmd /c rmdir ..\<checkout>-cut\node_modules`, the same for `local`; never a recursive delete through a junction), then `git worktree remove --force`, then `git branch -D release/vX.Y.Z` (squash-merged, so git does not see it as merged).
- A sim change in the version: the balance ref is measured on `main` after the cut and pinned only when the owner says so (`vX.Y.Z: pin the … ref` is the one kind of commit made on `main`).
- A deploy is separate: the owner promotes a tag (Actions > Deploy to Netlify).

## Gotchas

- **`HEAD is not origin/main's head`** → a cut runs from a clean checkout of `origin/main`, not from a feature branch: `git switch --detach origin/main`.
- **`A cut is already in flight`** → a `release/v*` branch is on origin. Finish it with `--land`, or drop a dead one (`git push origin --delete <branch>`).
- **`Nothing to cut`** → no fragment on `main` has a player line. Landings with none wait for one.
- **The bump is not the one you expected** → it follows the headings of the fragments on `main`: a line outside `## Corrections` makes a minor. The fix is a landing before the cut, not an edit on the cut's branch.
- **`--land` stops after the merge** → the main checkout was dirty or on another branch and could not fast-forward. When the pull request is MERGED on GitHub it did not fail: finish the clean-up, never open a second cut.
- **The workflow does not start from a branch** → a workflow file that is not on the default branch cannot be dispatched. Land it first; the first run is a dry run.
- **A junction made from the Bash tool points nowhere** → Bash ate the backslashes. `cmd /c mklink /J` from PowerShell only (the `windows-shell` skill).
- **Removing the cut's worktree emptied `node_modules` or `local`** → a recursive delete went through a junction. Unlink the junctions with `cmd /c rmdir` first, always.
- **A file was written in the main checkout, not the worktree** → a relative path resolved against the process's folder. Absolute paths.

## Check

1. `gh pr view <n> --json state,mergedAt,title`: `MERGED`, titled `vX.Y.Z: <English title>`.
2. `git fetch --tags`, then `git tag -l vX.Y.Z` prints the tag and `git log --oneline origin/main` holds the cut's squash commit.
3. The milestone `vX.Y.Z` is closed, and each issue the pull request carried has it and a « Shipped in vX.Y.Z » comment.
4. `release/next/` on `main` holds only what landed during or after the cut.
5. The top entry of `src/ui/changelog.ts` on `main` is the version, in French, with no `<<TITLE>>` left.
6. `git worktree list` and `git branch --list 'release/*'` show nothing of the cut; `node_modules` and `local` of the main checkout are still full.

## Version notes

Last checked: 2026-12-01.

- The full gate on runners takes about two hours of wall clock, then CI (about 10 minutes) and the land lock; the workflow's limit is 360 minutes.
- The « Cut a version » workflow had not been dispatched on 2026-12-01: its first run is `dry_run=true`.
- A version is `X.Y.Z` since 2026-11-28; a legacy `vNN` is `v0.NN.0`.
