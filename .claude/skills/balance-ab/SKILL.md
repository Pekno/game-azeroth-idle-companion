---
name: balance-ab
description: How to measure a change's effect on Azeroth Idle Companion's balance - the same blocks before and after on matching bases, how long each really takes, reading the difference beyond the seeds' noise, tracing a move to its cause, and writing the Measured table. Use whenever a change touches fights, XP, gold, loot or pace, before integrating it. Not for the gate lock or a gate that went red (`gate`), and not for pinning a ref (the owner's call, on `main` after a cut).
---

# Balance, before and after

`docs/commands/balance.md` lists every block and flag; `docs/design/balance.md` says what the numbers are read against. This is the method.

## The rule

A change's effect is the difference between **two runs of the same blocks on matching bases**: the base your branch was cut from (or `origin/main` after a catch-up), and your branch. Not your branch against a committed ref: an old ref mixes every version since (the full ref `balance/refs/124-5656447-full.json` predates the talents; the climb went from 120 h to about 175 h by v138 and moved again in v142). `integrate`'s own comparison with the refs is information, not your A/B.

## Which blocks

`npm run integrate -- <name> --into feat/<topic> --plan` names the blocks your changed paths touch, and lists the heavy ones it never runs (`set`, `raid`, `offline`, `professions`, `reputation`, `pvp`). Run a heavy block only when the change really moves it: say in the plan which and why.

The climb is no longer heavy (issue #178): every `integrate` and every `land` whose paths can move XP, gold, loot, fights or zone play runs it (about 6 min more) and compares it with the base run of the branch's merge-base. That comparison is your climb A/B when you kept the default flags: read it in the output instead of running the climb again by hand. When the plan says `!! no base run for climb at this branch's base`, run `npm run balance:main` first. The heavy blocks are measured by the cut's full report, as information (`local/workflow/full-vX.Y.Z.json`, compared with the previous version's); run one yourself only when a decision rests on it.

Before quoting a block, check **what it builds**: does its hero spend talent points, field a pet, pay the trainer? (`tools/balance/lib.ts`, the block's measure in `tools/balance/measures.ts`.) A « with its real build » figure from a block that spends no points is the no-talent floor.

## How long

A light block takes seconds to a few minutes, the climb and each heavy block several minutes, the full report about half an hour: the measured durations are under « Version notes ». A balance run takes the machine's gate lock and waits its turn (`gate` skill), so two runs never overlap. Use the default `--jobs` when you hold the lock. Start the long ones in the background and keep working on what doesn't change what they read: **stop a running balance before you edit the sim, `base.json` or the world**, its workers would mix states.

## Running it

**The climb's « before » is run once per commit of `main`, not once per feature** (issue #170): `local/workflow/main-vX.Y.Z@<sha10>-climb.json`, the `climb` block on `origin/main` at that commit, `X.Y.Z` the changelog's top entry there. Every branch cut from that commit reuses it: the tool picks the file of the branch's merge-base (**exact**), or of the nearest older commit with a warning that a commit touching the block lies between (**stale**: its effect is in the comparison), or a legacy file with no commit in its name (`main-vX.Y.Z-climb.json`, `main-vNN-climb.json` read as 0.NN.0, last resort and warned); else the committed refs.

```
# before of the climb: once per commit of main, whoever needs it first (a landing whose scope held the climb starts it after its merge)
npm run balance:main                                   # nothing to do when local/workflow/main-vX.Y.Z@<sha10>-climb.json is there for origin/main's head
# after: your branch, the same block and the default flags
node tools/balance.ts --blocks climb --json local/workflow/<name>-after.json --label "<name> after"
npm run balance:main -- --compare local/workflow/<name>-after.json
```

`npm run integrate -- … --blocks climb` compares its run with the same file before the committed refs. After a catch-up the base is the new merge-base: its own `main-vX.Y.Z@<sha10>-climb.json` (run `balance:main` again if it isn't there, once `main` is the commit you want).

Any other block, or flags other than the defaults: run the before yourself, on a clean worktree of the base.

```
# before: a clean worktree of the base, with node_modules and local as junctions (npm run worktree:new -- <name>-base --base <base branch>)
node tools/balance.ts --blocks <a,b> --json local/workflow/<name>-before.json --label "<name> before"
# after: your branch
node tools/balance.ts --blocks <a,b> --json local/workflow/<name>-after.json --label "<name> after"
```

Same blocks, same flags, same seeds (a block run alone has the same seeds as in a full run). Give each lane its own file names: `local/` is shared by every worktree.

Compare with the dashboard (`npm run dashboard`, « Compare »: the CONFIG diff and the metrics beyond the noise) or with `diffSnapshots` / `significant` of `tools/balance/report.ts`, the rule `integrate` uses.

`--stuckH <h>` stops a climb seed that gains no level in that many hours and counts it in `climb.stuck`; it is 48 by default since issue #176 (`--stuckH 0` runs a seed to the 300 h cap), and a before and an after must agree on it: the base runs of v149 and older used 0. A seed named stuck is a bug to trace, not a number to average.

## Reading it

- A difference inside the seeds' noise is no difference: say « within noise », don't quote it as a gain.
- The climb's mean hides spirals: read `climb.simH` **per seed**. A new gold sink shows as a few seeds at 100 h and more while the rest look normal (supplies and repairs already take 59 to 70 % of gold in every band). A soft-locked seed is a bug to trace, not noise.
- A behaviour change that multiplies events (twice the pulls a run) skews every chance rolled per event: audit those rolls in the same change.

## Tracing a move you didn't expect

Switch the suspect off and rerun **one unit**:

```
node tools/balance.ts --blocks class-gear --only zone:classGear:Warlock --json local/workflow/<name>-probe.json
```

One seed of one measure, with and without the suspect, splits a move into its causes in minutes. It has found real bugs the unit tests missed (conjured stones sold as junk: −15 % warlock XP).

## What you never do

- Tune a number to cancel a move. Classic's rules are the reference; a move is reported, with its cause.
- Pin a new ref. Refs are measured on `main` after a cut and pinned only when the owner says so.

## The `## Measured` section of notes.md

```
## Measured

Base: <sha> (vX.Y.Z). Branch: <sha>. Blocks: <list>, <seeds> seeds, default flags.

| Metric | Before | After | Change | Beyond noise |
|---|---|---|---|---|
| climb.simH (mean of 8) | 174.6 h | 181.2 h | +3.8 % | yes |

Per seed where it matters. What moved and why, in one line each. What was not run, and why.
```

## Probes that cost less than a block

- **What the climb plays:** `climbSeed` (`tools/balance/lib.ts`) takes `content.hero.defaultClass` (the druid) when the seed's race can be one, else `everyRaceClass` (the warrior); races cycle `(s - 1) % 8`, so seeds 3 and 7 are druids and the other six warriors. A change to another class shows in `climb` only through partners: when two variants give an identical climb, suspect the climb never reaches the code. Measure such a class with a scratch script that sets both fields to it, on the seeds whose race can play it.
- **One seed, or one seed per cause:** `--only` filters zones, not climb seeds. A scratch script that imports `makeCtx`, `climbSeed` (`tools/balance/lib.ts`) and `loadContent` (`tools/lib/content.ts`) by `pathToFileURL(<worktree>)` reproduces the block's values seed for seed. Run one process per (worktree, seed); take the gate lock (`takeGateLock`, `tools/workflow/lock.ts`) when you start many.
- **The snapshots hold no per-seed values** (a mean, sd, min and max per metric): a move whose cause sits at some levels or seeds needs that script. To count what no metric counts, patch `Game.prototype.emit` in the probe; to switch a suspect off, guard it with a temporary `globalThis` flag in the sim, and `git checkout --` the file before any commit. A seed that never meets the rule must come out identical.
- **A change meant to move nothing** (performance, a refactor): hash `JSON.stringify` of whole `climbSeed` results for a few seeds at a capped number of hours, base against branch, before any full run. `node --cpu-prof` on one seed, self and inclusive time summed by function, names the hot path.
- **One encounter:** the `bosses` block says won x/10 and a length. A scratch script that builds `raidGame`, dispatches `startRaid`, starts the boss's fight and prints every 10 s the foes' life, the raid alive by role and the foes' `meter.bySpell` shows what kills the raid in seconds.
- **A long run in the background:** the PowerShell tool with `run_in_background` and `node tools/balance.ts … *> <log>`, a label without spaces, and the log's first lines read a minute later.

## Gotchas

- **The plan prints `!! no base run for climb at this branch's base`** → nobody has run the climb on that commit yet. Run `npm run balance:main` first; it fails nothing.
- **`!! the base run of climb … predates N commits of main that touch it`** → the nearest base is older than your merge-base and a commit that moves the climb came between: its effect is in the comparison. Measure the base again on the commit you branch from, or say so in `## Measured`.
- **Two variants give an identical climb** → the climb never reaches the code: it plays a druid or a warrior, so another class shows only through partners. Measure that class with the scratch script of « Probes ».
- **A « with its real build » figure looks too low** → the block's hero spends no talent points, fields no pet or pays no trainer: it is the floor. Read what the block builds before quoting it.
- **A heavy block collapses to 0** → often its setup, not the game: its synthetic hero (`repFarmSeed`: a 60 dropped in a zone) lacks a quest or an item the world now asks for. Check what the hero has done and give the setup the gate before reporting the move.
- **The before and the after disagree on stuck seeds** → their `--stuckH` differ (48 by default, 0 on the base runs of v149 and older). Run both with the same value.
- **A run's numbers make no sense after an edit** → the sim, `base.json` or the world changed while its workers ran, and they mixed states. Stop the run, then edit, then start again.
- **A background run dies in a second, unseen** → `Start-Process -ArgumentList` split a quoted label into positionals. Use the PowerShell tool's `run_in_background` and a label without spaces.
- **A gain that vanishes on a rerun** → it was inside the seeds' noise. Say « within noise ».
- **The mean barely moved but the game feels broken** → a few seeds spiral (100 h and more) while the rest look normal. Read `climb.simH` per seed.
- **Two lanes' snapshots overwrite each other** → `local/` is shared by every worktree. Name the files after your lane.

## Check

1. Both snapshots exist (`local/workflow/<name>-before.json`, `-after.json`, or the base's `main-vX.Y.Z@<sha10>-climb.json`), made with the same blocks, flags and seeds: the two commands differ only by the checkout.
2. `npm run balance:main -- --compare <after.json>` (or the dashboard's « Compare ») prints the differences without an error.
3. `## Measured` names the base's sha and version, the branch's sha, the blocks, the seeds and the flags; every row says whether it is beyond the noise; every move has its cause in one line, or « within noise »; what was not run is listed with its reason.
4. No temporary flag or probe is left in the sim: `git status` shows only the change itself.

## Version notes

Last measured: November 2026, alone on the owner's machine (the climb on 16 Nov, after #170). Durations grow with the machine's load.

| Run | Time |
|---|---|
| A light block | seconds to a few minutes |
| `raid`, `bosses` | several minutes each |
| `climb` (8 seeds, the three climbs) | about 6-7 min since #170 (374 s on v148's `balance:main`; 78 min on v147, 1.5 to 4 h under load before it); run by `integrate` since #178 |
| The full report | about 30 min with `--jobs 15` |
