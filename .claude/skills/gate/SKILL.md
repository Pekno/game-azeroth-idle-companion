---
name: gate
description: How the gates of Azeroth Idle Companion run on a shared machine - the gate lock that keeps integrate, land, release --finish and balance runs one at a time, what to do when a gate goes red (rerun alone, compare with main, fewer e2e workers), and what is never skipped without asking. Use before running integrate, land, release --finish or a balance block, and whenever one fails. Not for reading a balance move (`balance-ab`), nor for a conflict a rebase stopped on (`catch-up`).
---

# Gates on a shared machine

Several sessions share this machine, and the owner's own apps run on it. A timing test or an e2e spec that fails while another heavy job runs says nothing about your change.

The pipeline's own gates (build, QA's `integrate`, the landing's, the cut's `--finish`) run on GitHub-hosted runners since #46 (28 Nov 2026), one job per machine with fewer cores than the owner's: the lock is taken there too and never waits, and nothing else loads the CPU, but a timing test that sat at its limit on the owner's machine can time out there. Rerun the stage (`/go`) before blaming the change, then time the test alone, as below; never raise a timeout to get through.

## The gate lock

`npm run integrate`, `npm run land`, `npm run release -- --finish` and `npm run balance` take one machine-wide lock (`tools/workflow/lock.ts`, a file in the shared `local/workflow/gate.lock`) and **wait their turn**, printing who holds it:

```
gate lock: waiting for « integrate guild-people --into feat/guild-people » (pid 4242, in C:\…, running for 7 min). One heavy job at a time; --no-lock runs anyway.
```

- Waiting is normal: start the command in the background and do something else. Don't write a poller, and don't kill the holder.
- A lock whose process died is dropped on its own.
- `--no-lock` is for a deliberate, light run (one small block, a docs-only integrate) when you know what holds the lock. Not a way to jump the queue.
- An `integrate` of a sim change runs the climb since issue #178, on top of check, the unit tests, its e2e specs and its light blocks: start it in the background (its durations are under « Version notes »).
- The lock covers those four commands only. `npm test`, `npx vitest run <file>`, `npx playwright test <spec>` and the bakes don't take it: keep those short and targeted while another job holds the lock, and run the full suite when it is free.

## A red gate

1. **Rerun the failing test or spec alone**, in your worktree: `npx vitest run <file>` (PowerShell, upper-case `C:\…` cwd), `npx playwright test <spec>`.
2. If it passes alone, it was load or a flake. Check it on `main` too when in doubt (a scratch worktree): some specs flake there as well.
3. If it fails alone, it is yours until proven otherwise. A timeout is **not** proof of load: two long simulations sit at their limits in the parallel suite; time the test alone on both branches before blaming the machine.
4. Rerun the gate. For the e2e on a busy machine: `npm run integrate -- … --workers 4` (and `release --finish --workers 4`).

The balance step fails only when the report crashes. A climb (or any block) that moved against the base's run is information for the `balance-ab` skill, never a red gate; and `!! no base run of vX.Y.Z for climb` asks for `npm run balance:main`, it fails nothing. The same goes for « the base run of climb predates N commits » (a stale base, its effect is in the comparison) and « has no commit in its name » (a legacy file): warnings.

Known load-sensitive tests: `sheets.test.ts` (20 s limit), `combat-perf` (2 s budget), the sim determinism runs, `workflow-rebase`, and the e2e's boot and `story-dungeon` (360 s).

## Never without asking the owner

- `integrate --e2e none`, `land --e2e none` or `release --finish --skip-e2e` on a change that touches `src/` or `tests/e2e/` (it is for docs and tooling only; the tool prints a loud line).
- Raising a timeout, skipping or deleting a test, or marking one flaky.

On GitHub's runners a failed e2e test is retried once (`playwright.config.ts`); one that passes then is printed as `FLAKY` and QA files a `bug` issue for it. That retry is no reason to loosen the test.
- Stopping any of the owner's processes (the WoW client, his own `wow.export.exe`, his dev server). Other sessions' processes are not yours to stop either.

Say in `notes.md` when a gate ran in an unusual way (fewer workers, a rerun), and why.

## Gotchas

- **A timing test or an e2e spec fails while another heavy job runs** → load, not your change. Rerun it alone; `--workers 4` for the e2e.
- **A test times out and passes on a rerun** → not yet proof of load: two long simulations sit at their limits in the parallel suite. Time it alone on your branch and on the base before blaming the machine.
- **A full `npm test` times out on the determinism, replay and perf tests** → it ran beside another job's climb: the lock does not cover an ad-hoc vitest. While the lock is held, run only the files your change touches.
- **Green on the owner's machine, a timeout on the runner** → fewer cores there. Rerun the stage, then time the test alone; never raise the timeout.
- **An e2e spec red on the runner (its retry too) passes alone on the PC** → maybe a race, not load: play it several at once (`npx playwright test <spec> --repeat-each 8 --workers 8 --retries 0`), on the branch and on `main`, and read the failing play's screenshot. The usual one is a step that reads or clicks, between two round trips, something that lasts a second or two at ×8 (a dungeon proposal is 12 s of game, #481): freeze the game in the page on the frame awaited (`__ga.setSpeed(0)` inside the page's own poll), never widen the wait.
- **`integrate` crashes in its own code on a bug `main` already fixed** → it loads its code before it rebases, so an old base runs the old tool. Catch up first (the `catch-up` skill), and reproduce a tooling bug on current `main` before fixing it.
- **The plan prints `!! no base run for climb at this branch's base`** → nothing failed: run `npm run balance:main` (the base run is named for the commit it measured, `balance-ab`).
- **The gate waits and nothing seems to run** → another job holds the lock; the line says who and for how long. Wait: don't kill the holder, don't write a poller.

## Check

1. The command's last lines say it passed: `integrate` fast-forwarded the feature (`git log -1 feat/<topic>` is your commit), `land` merged its pull request, `release --finish` made its commit.
2. A red gate was rerun alone before anything was changed, and the rerun's result is in your report: passed alone (load), or failed alone (yours).
3. No timeout was raised, no test skipped or deleted, no `--e2e none` or `--skip-e2e` on a change that touches `src/` or `tests/e2e/`: `git diff` on the tests shows only what the change needs.
4. `notes.md` says how the gate ran when it was not the usual way.

## Version notes

Last measured: November 2026.

- An `integrate` of a sim change alone on the owner's machine (16 threads): about 10 min (564 s for a `zone.ts` change, 372 s of it the balance step, about 6 min of which the climb); more under load.
- A hosted runner has 4 cores: the unit tests take 15 to 20 minutes there, the full e2e about 25.
- The pipeline's gates run on hosted runners since #46 (28 Nov 2026).
