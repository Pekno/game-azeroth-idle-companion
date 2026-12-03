---
name: land
description: How to land a finished branch of Azeroth Idle Companion on main with no version - `npm run land`, the checks it makes (a clean branch holding origin/main, an own fragment, the level, the title, the import lock), the scoped gate and what `--gated` skips, the pull request that closes the issue, a main that moved, and a landing that stopped. Used by a session that built a branch by hand (an import or a bake lands first), and by the manager when the pipeline's land stage stopped. Not for cutting a version (`release`), bringing the branch up to date (`catch-up`), or a gate that went red (`gate`).
---

# Landing a branch

A landing puts a finished `feat/<topic>` branch on `main` as **one squash commit with no version**: one pull request, its fragment left in `release/next/` for the next cut (`release`), and its issue closed by the `Closes #n` in the pull request. It makes no commit of its own: the branch goes up as it is. `docs/commands/workflow.md` (« `npm run land` ») holds the tool in full.

## Before

- The branch is finished: its work integrated into `feat/<topic>` (`npm run integrate -- <name> --into feat/<topic>`), the topic's docs page written, the fragment committed.
- `git fetch`, and the branch holds `origin/main`'s head. When it does not, catch up first (the `catch-up` skill): the tool refuses otherwise.
- **The fragment** `release/next/<name>/`: `changelog.md` (French player lines, or empty when players see nothing) and `notes.md` (English, `Closes #n` once, under `## Summary`). When `origin/main` already holds a folder of that name, yours is `<topic>-<name>`: the tool refuses a folder `main` holds and prints the `git mv` to run. It also refuses a branch that touches `src/ui/changelog.ts`: only a cut writes it.
- **The level** is what the headings say: an empty `changelog.md` is `none`, lines under `## Corrections` a `fix`, lines under `## Changements` (or no heading) a `minor`. Read each test in `LEVELS` (`tools/pipeline/lib.ts`), never from memory: the classic error is a balance change made on purpose filed as a fix. A major is not a landing's to state; it is the owner's `--major` at a cut. `--level` makes the tool check your reading against the headings.
- **An import, a pixelize or a bake** (the diff touches `src/content/world.json` or `assets.lock.json`) needs the import lock: `npm run import:lock -- take` when you start, `npm run import:lock -- status` says who holds it. That branch lands first, and the others catch up with it.
- Run it **from the checkout that has the branch checked out** (a worktree of `feat/<topic>` is fine). After the merge the main checkout fast-forwards; a dirty one is said and skipped, the merge is what counts.

## Landing

1. `npm run land -- feat/<topic> --title "<English title>" --dry-run` first: the checks' verdict, the gate's plan and every write it would make, with nothing done. The title is the squash commit's subject: English, no accent, no `vX.Y.Z:` (a landing takes no version).
2. Without `--dry-run`, from PowerShell on the upper-case `C:\…` path (the `windows-shell` skill). It checks, runs the scoped gate (check, all the unit tests, the e2e specs and balance blocks the change touches, the climb for a sim change: it takes the gate lock, so start it in the background), pushes, opens the pull request, waits for CI, takes the land lock (waiting its turn, saying who holds it), merges, frees the import lock if this branch held it, and starts `npm run balance:main` when the scope held the climb or the routes.
3. Read the pull request's description before CI ends (`gh pr view <n> --json body -q .body`): it becomes the squash commit's body, so `git log` carries the decisions. Fix it with `gh pr edit <n> --body-file <file>`.

**`--gated <sha>`** is the pipeline's: QA's gates ran at that commit, so `land` runs check only. A session has no use for it unless `integrate` just passed on exactly this head. It no longer holds when `HEAD` is another commit or `origin/main` gained game code since the branch's base: the whole gate then runs, and the tool says why.

## When `main` moves, or a landing stops

- `main` gained **game code** while CI ran, or **conflicts** with the branch (any path): the tool rebases the branch, plays the gate again (check, the unit tests, the scoped e2e, no balance block), force-pushes with a lease and waits for CI again, three rounds at most. Docs and tooling that landed meanwhile need none of it.
- **A conflict** in that rebase exits 11 with the rebase left in progress: resolve it (the `catch-up` skill), `git rebase --continue`, then `npm run land -- feat/<topic> --merge` (the title is kept in the git dir's `ga-land.json`).
- **CI red** on the pull request: fix on the branch, push, `npm run land -- feat/<topic> --merge`.
- **A stopped landing holding the land lock**: `npm run land -- feat/<topic> --unlock` frees it when this branch holds it; a lock older than 45 minutes is taken over by the next landing.
- The halves the pipeline uses (`--gate-only`, `--push`, `--merge --moved-exit`, `--catch-up`) are in `docs/commands/workflow.md`; a session rarely needs them.

## Gotchas

- **`does not contain origin/main's head`** → another landing merged first. Catch up (the `catch-up` skill), integrate again, rerun.
- **`The branch adds no fragment`** → a branch with nothing for players still has a folder: `release/next/<name>/changelog.md`, empty. `worktree:new` makes it uncommitted; commit it.
- **`… is a fragment main already holds`** → the folder name is taken by a landed issue no cut folded yet. `git mv release/next/<name> release/next/<topic>-<name>`, then rerun.
- **`--level fix but the branch's fragments say « minor »`** → a player line outside `## Corrections` makes a minor. Move the line only if the change really restores what was intended; a number changed on purpose is a minor.
- **`take the import lock first`** → the diff touches `world.json` or `assets.lock.json`. `npm run import:lock -- take`; a refusal names the holder and since when. There is no timeout takeover: `free --force` is for an abandoned lock, and the owner's call.
- **The issue is still open after the merge** → `Closes #n` was missing from the fragment's notes. The pipeline adds it; a session writes it once under `## Summary`, then closes the issue by hand.
- **`land --merge` failed after the merge** → when `gh pr view` says MERGED it did not fail: finish the clean-up, never open a second pull request.
- **`land lock: waiting for …`** → another landing or a cut holds the merge. Wait (it gives up after 90 minutes); do not delete the ref.
- **A junction made from Bash points nowhere** → Bash ate the backslashes; make them from PowerShell (the `windows-shell` skill).

## Check

1. `gh pr view <n> --json state,mergedAt,title`: `MERGED`, titled the English title with no version.
2. `git fetch`, then `git log -1 origin/main` is that squash commit, no tag was made, and `release/next/<name>/` is on `main`.
3. The issue is closed, with no milestone (the cut sets it).
4. `npm run import:lock -- status` says no import lock when this branch held it.
5. `git worktree list` and `git branch --list 'feat/*' 'work/*'` show nothing of the branch once you removed it (`npm run worktree:remove -- <name>`, `git branch -D feat/<topic>`: a squash merge is not « merged » to git).
6. Your report names the level, whether `--gated` or the whole gate ran, and what `balance:main` was started.

## Version notes

Last checked: 2026-12-01.

- CI on the pull request (check and the unit tests) takes about 10 minutes; a scoped gate 2 to 4 minutes, about 10 with the climb.
- The land lock's takeover is 45 minutes and a waiting landing gives up after 90.
- The first landing through the pipeline's `land` stage had not run on 2026-12-01.
