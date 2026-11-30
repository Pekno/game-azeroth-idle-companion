## Summary

- A release whose version went stale before its landing is renumbered in place at `--land` (and before the gate at `--finish`), not redone: the rebase on `origin/main`, the top entry's version and date, the release commit's subject, a lease-guarded force-push, the pull request's title and the milestone `vNEW` (made or reused, `vOLD` never renamed).
- The bump is read from the version (Z >= 1 fix, Z = 0 minor, Y = Z = 0 major), which fixes `--land` refusing a fix release from a fresh runner (no state file).
- One release at a time goes from « is this still next? » to the merge, behind a lock ref of origin, `refs/locks/release-land`.
- The pipeline's release stage handles a stale open pull request itself, keeping the owner's token away from the branch's tests.

Closes #156

## Decisions

- **The split.** `--land --stale-exit` takes the lock, finds the number stale and exits 10 with the lock kept; the stage runs `release --renumber` with the job's token (rebase, entry, amended commit, the e2e when the rule asks for it: all the code that runs the branch's tests), then `release --renumber --push` with the owner's token (force-push, retitle, milestone), then `--land --stale-exit` again. A hand `--land` without `--stale-exit` does both halves in one process with the session's own `gh` login. Exit 11 means the rebase stopped on a conflict, left in progress: the stage gives it to the merge agent and reruns `--renumber`.
- **The lock** is a ref `refs/locks/release-land` on origin pointing at a small commit that names the holder (branch, issue, run URL, time). Taken with `--force-with-lease=<ref>:` (create only if absent); the holder is identified by its branch, so a release's later process renews its own lock (a release goes through several processes); a holder older than 45 min (the longest one holder's segment: a renumber, its push and CI again, or the merge; the stage gives `--land` 75 min, CI plus that wait) is taken over with a lease on the sha seen; freed with a delete leased on its own sha, on any exit but `--stale-exit`'s, and by `--unlock` when the stage stops or halts. A push to a ref outside `refs/heads/` and `refs/tags/` starts no workflow (a unit test checks the only `push:` trigger left is main's), so the job's token takes it. The decisions are pure functions over what `git ls-remote` returns and the time (`tools/workflow/land-lock.ts`). A release with no version takes no lock.
- **The e2e rule** (the owner, 2026-11-30: « Ok with suggestion »): after the rebase, the e2e reruns only when the commits `origin/main` gained since the release's base (where the pushed branch met `main`) touch game code (`touchesGame`); an unknown base means it runs.
- **The milestone:** `vOLD` is never renamed; `vNEW` is made or reused and the pull request moved onto it.
- **`--finish`** renumbers before its gate too, but only the entry and the state (a commit an earlier `--finish` made is amended): the rebase is the landing's.

## Rejected

- Releasing one at a time, from catch-up to land: releases would queue behind each other's gate and climb, and a blocked one still needs renumbering.
- Leaving the number blank until the merge: a placeholder spreads into the changelog, its tests, the login's version, the tag workflow and the title, and stamping it needs a push and a CI run.
- #154's way (close the pull request, redo the draft, the editor and the whole gate): it loses the pull request and its thread to change a number.
- A GitHub `concurrency` group for the lock: it holds at most one pending job and cancels the older one when a third arrives, and it would hold the whole release job.
