# The GitHub pipeline

Feature work moves onto GitHub (issue #201, the owner, 2026-11-20): an issue is refined, planned, built, reviewed, tested and released by personas that hand work to each other through the issue and its pull request, and the owner drives with comments.
This page holds what is built; the reasons are in `docs/design/decisions/tooling-and-workflow.md`.

**All six stages run.** The skeleton, a feature's `refine` and the `plan` came first (v158 to v160, on hosted runners; every stage since #46, 28 Nov 2026); the build, the review, QA, a bug's refine and the release came together in one version, after #114 had gone through them from the branch (plan to release, 20-21 Nov 2026, about $2.20 at list price in eleven model runs).
The manager conversation (`/manager`, `docs/commands/agents.md`) is the pipeline's desk on the PC: it reads the board and posts the owner's answers, and builds nothing.

## The stages

| # | Stage | Persona, model | Runs on | Hands off | Then |
|---|---|---|---|---|---|
| 1a | `refine` a feature | Game Designer, Sonnet | hosted | the spec: the rule, an ASCII mock of every window changed, the questions each with a recommendation | the plan, or the queue; only questions: waits for the owner (`pipe:spec`) |
| 1b | `refine` a bug | QA, Sonnet | runner | the repro, a failing test, the proposed fix (the bug's plan) | waits for the owner (`pipe:spec`) |
| 2 | `plan` | Planner, Opus | hosted | numbered steps as a checklist, files, tests, e2e specs, balance blocks, the spec's recommendations it took; or its questions alone | waits for the owner (`pipe:planned`); questions: blocked at `pipe:plan` for his answers |
| 3 | `build` | Builder, Sonnet | runner | commits, one plan step per run; the draft pull request after the last | the review |
| 4 | `review` | Reviewer, Haiku | hosted | inline comments and a verdict | QA, or a fix run of the build |
| 5 | `qa` | the gates with no model, then QA, Sonnet | runner | the gates' result, screenshots against the spec | the release (a batch's member: `pipe:approved`) |
| 6 | `release` | `npm run release`'s three stages; the Release editor, Sonnet, for the changelog entry and the title | runner | the version | the issue leaves the pipeline |

**Every stage runs on a GitHub-hosted runner** (issue #46, the owner, 2026-11-28: « There won't be any runner on PC now, everything will be on github »; the repository is public, so the minutes are free). « hosted » is the light workflow (`pipeline-hosted.yml`: a sparse checkout, one agent that reads and writes one file); « runner » is `pipeline-runner.yml` (the full checkout, `npm ci`, the pictures, the `claude` CLI, Chromium: it runs scripts, the tests and an agent with a shell). Both on `ubuntu-latest`, one job per run: stages of several issues run side by side. « The runner job » below says what such a job starts with and what it reads from GitHub.

**The owner approves the plan alone** (2026-11-27: « I only need to approve the plan and once the QA is done it automaticaly get merged/release/batched »): from the plan's `/go`, the build, the review, QA and the release run with no stop.
- **A feature's spec goes on to its plan** (`onDone`, refine), or to the queue when no slot is free. The spec's questions each carry the designer's recommendation: the planner is told that nobody approved the spec (`SPEC_QUESTIONS_RULE`), takes each recommendation his words do not override, and lists them in the plan's « ## Choices taken from the spec », where he reads them before his `/go`. A `/redo` on the plan reworks it with his answers.
- **A spec that is only questions** (`specOutcome`: every heading is « Questions for the owner », the designer's file when the issue is too thin) stops at `pipe:spec`; `/go <your answers>` starts the plan with them.
- **A green QA starts the release**; a batch's member is approved for its batch instead (`pipe:approved`), and the batch's green gate starts its release.
- What still stops for him: a bug's spec, a blocked stage, a review's question, the planner's questions, a merge's clash of intent, a batch gate's finding. An issue already at `pipe:ready` before the change still takes his `/go` there.
- **In a batch on autopilot, none of these stops waits for him:** the Game Designer decides each one in his place (« The autopilot » below).

A bug has no plan stage: QA's refine is its plan, so the bug stops after it, and its `/go` starts the build.
**A plan with no checklist is the planner's questions** (its definition: « the file is `## Questions for the owner` alone »), never a plan to approve (`planOutcome`, #83, 2026-11-22: two questions with no step counted as a plan, the owner's `/go` with his answers started a builder with nothing to build, and the answers reached nobody). It ends the plan stage as ❓ `question`: the issue stays at `pipe:plan`, blocked, holding its slot, and `/go <your answers>` or `/redo <your answers>` reruns the planner with the questions and the answers.
The build refuses a plan with no step too, before any worktree is made.
The build keeps no step counter: the plan's checklist is the state, a build run does the first unticked step and reports how many are left.

## The state: one `pipe:*` label

- Active (a stage is running): `pipe:refine`, `pipe:plan`, `pipe:build`, `pipe:review`, `pipe:qa`, `pipe:release`.
- `pipe:deciding`, beside a stop: the Game Designer is deciding it for the owner (a batch on autopilot, « The autopilot »). The label `autopilot` on a batch's tracking issue is its switch, not a state.
- Waiting for the owner: `pipe:planned`; `pipe:spec` for a bug's fix or a spec that is only questions; `pipe:ready` no more (an issue that reached it before 2026-11-27 keeps it until his `/go`).
- A batch's (« Batches » below): `pipe:approved` on a member whose QA passed, waiting for the rest; `pipe:batch` on the batch's tracking issue while its members are on their way. Neither is a stage.
- `pipe:queued`: the spec is approved and no slot is free.
- `pipe:blocked`, beside the active label it stopped in: a stage ended early, or a fix loop ran out.
- `pipe:local`: the code shipped (the release landed) and a hand step is still due on the owner's PC (an import, a `client:pixelize`, a bake, `dungeon-maps -- webp`, or a heavy balance block measured after one; #116, the owner, 2026-11-30). It is not in `HOLDING`, so it holds **no slot**, and it is not a stop of its batch: the tracking issue closes while the member waits (`memberCell` says « waits: you, on your machine » with `you: false`). The board, the status comment and `/manager` list it as « waits for the owner's machine ». The release sets it, with a comment (`localNote`) listing the steps; `/go` and `/redo` there are answered and move nothing; it leaves with `/done [words]` (closes the issue as completed) or by closing the issue by hand. `stuckRun` and `approvalKind` ignore it.
- `needs: local` is not a state either, and **stays a separate label**: it marks a feature's refine or plan that reads `local/` (the CMaNGOS dump, the client's export), which exists only on the owner's PC and is never uploaded, so no runner can serve it. It blocks a stage before it runs, `pipe:blocked`, with a note saying it is session work (`needsLocal`, `NEEDS_LOCAL_NOTE`, #46); answer it in a session, post the answer on the issue, remove the label, then `/go`. `pipe:local` is a state after the release, set by the release, not by hand. One label whose meaning depended on the stage would rest on the plan being right, and the two are set by different hands. (Dropping the handling would have sent the planner to guess at a dump it cannot read.)

An issue enters when a human sets `pipe:refine` (the two issue forms do: `.github/ISSUE_TEMPLATE/bug.yml` also sets `bug`, `feature.yml` sets nothing else) or `pipe:plan` (an existing `task` that needs no refining; on a `bug` it starts the build).
A label set by a bot starts nothing.

**The issues written before the pipeline are adopted at `pipe:spec`** (`npm run pipeline -- adopt`, the owner, 2026-11-20: « "port" current issue to be supported by this new workflow »): every open `decision`, `task` or `bug` not yet in the pipeline gets the label, and nothing is dispatched, so adopting costs no token and no slot.
Such an issue is its own spec. Its `/go` works as any spec's: a `task` gets its plan, a `bug` its build, and a `decision` becomes a `task` and gets its plan, so answer the question in the same comment (« /go option 2, and keep the cap »).
The planner is then briefed with the issue and its whole thread instead of a spec comment (the sessions wrote there from the owner's account). `/redo <what to rework>` sends it to the game designer for a spec first, and a thumbs up on the issue itself is its `/go`.
A `decided` issue is left out (answered, but not ready by his own word), and so is one with no flow label.

## The owner's commands

A comment of the repository's owner whose first word is one of these, on an issue in the pipeline:

| Command | At `pipe:spec` | At `pipe:planned` | At `pipe:ready` | At `pipe:blocked` |
|---|---|---|---|---|
| `/go` | the plan (a bug: the build), or the queue | the build | the release | reruns the stage; with words after it on a blocked refine or plan (the questions it stopped on), reruns it with them, as `/redo` |
| `/redo <feedback>` | reruns the refine with it | reruns the plan with it | a build run with it | reruns the stage with it; a blocked review: a build run with it and that review |
| `/stop` | leaves the pipeline (every `pipe:*` label removed) | same | same | same; a release already running reads the labels again before its push, before `--land` and after CI, before the merge, and stops there (`releaseStopped`) |

`/done [words]` is valid only at `pipe:local`: it removes the label, posts « The hand steps are done » with his words (« /done v0.190.0 landed the import ») and closes the issue as completed. Anywhere else it is answered and moves nothing, and an issue already closed is never reopened.

`/batch <topic>` and `/batch off` put an issue in a batch or take it out, before its build (« Batches »), and `/batch <topic> auto` switches the batch's autopilot on with it; `/auto` and `/auto off`, on a batch's tracking issue or a member, switch it on or off (« The autopilot »); on a batched issue, `/go` at `pipe:ready` approves it for its batch instead of releasing it; `/go` on a batch's tracking issue is every waiting member's `/go`.
**A plain answer** (a comment of the owner's with no command) at a stop of a batch on autopilot is handed to the Game Designer with his words, as `/auto` would (`route`, `decide`): it takes the decision they ask for. Anywhere else a plain comment moves nothing (#54, 2026-11-29: « Question 2: A, I accept Firemaw… » had no `/go`, and the gate sat for an hour). So the router's workflow runs on every comment of the owner's, not only on one that starts with `/`.
**A command posted from Git Bash** (a session's `gh issue comment --body "/go"`) has its slash turned into a path by MSYS and arrives as `C:/Program Files/Git/go`; the router reads it back as the command (`commandText`; #54: `/batch combat-rules auto` arrived so and moved nothing).
The feedback is not copied anywhere: the rerun stage is handed the comment's id and reads it.
While a stage runs or the issue is queued, `/go` and `/redo` are answered and change nothing; `/stop` works from any state, and a stage that ends after it has its report dropped. A release already running stops at its next step (#85): before the pull request is opened, before `--land` and again after CI, right before the merge (`tools/pipeline/release-guard.ts`, run by `release --land` through `RELEASE_GUARD`), it re-reads the labels of the issue (a batch: the tracking issue's and every member's); with `pipe:release` gone it closes the pull request it opened, leaves the feature branch, posts no report and says in the log that the owner stopped it. Nothing merges after a `/stop`. `release --finish --push` reuses an existing milestone of the same title (a cancelled run's open one), it never makes a second.
Anything the owner writes after a `/go`, in the same comment or in others before it, reaches the next stage as his answers (`ownerSince`): « /go, then Q1: start at zero ». The planner gets his words since the spec, and every build run his words since the plan (before #83 the builder got neither).

## Reactions

The pipeline answers with a reaction rather than a comment (the owner, 2026-11-20: « use the eyes to tell me you've seen it »), on the command's comment, or on the issue for an entry label (`reactionOf`):

| Reaction | Means |
|---|---|
| 👀 | seen (set first on every command), and all there is when the issue was queued |
| 🚀 | a stage started |
| 👍 | stopped |
| 😕 | nothing changed: a stage is running, or the issue is already queued (a comment says which) |

**The owner's own thumbs up on a hand-off is a `/go`** (`approvalKind`: the spec at `pipe:spec`, the plan at `pipe:planned`, QA's report on an issue still at `pipe:ready`), and so is one on any comment under it (the « waits for the owner » note is where the eye lands: his first thumb went there, 2026-11-21).
GitHub starts no workflow on a reaction, so it is read by a poll, which answers with 🚀 on the same comment so the next poll leaves it alone.
The poll is `.github/workflows/pipeline-poll.yml`, on a hosted runner, scheduled every five minutes: it runs `poll`, `stuck` and `live` in turn (a sparse checkout of `tools/pipeline`, the job's token, no model; its concurrency group keeps a single pending run). GitHub's schedule is no clock (two runs in eleven hours on 2026-11-21; a run every five to thirty minutes in practice), so `gh workflow run pipeline-poll.yml` is the push of a button and a `/go` comment is the instant way. The PC's own watcher and runner window (`npm run pipeline -- pc`, `watch`; the owner, 2026-11-21: « why not have everything in one console? ») are gone with the runner they served (#46).

**A stage whose run died** (#192, 21 Nov 2026: the runner lost its connection, GitHub ended the release's run after ten minutes, and the issue said « running » until a `/go` was answered « wait for it »): `stuck` looks for an issue in an active stage whose latest run of that stage (the workflows name a run « <stage> #<issue> ») ended more than three minutes ago (`stuckRun`, `STUCK_GRACE_MS`) without moving it, and blocks it (`onStuck`), so a `/go` reruns the stage. A run in progress, a newer run queued, or no run at all is left alone.
`stuck` runs in every poll. A run that is missing or still in progress is never a reason: only a run that ended is.

**The schedule is not the only watch** (#54, 2026-11-29: GitHub skipped the poll from 00:51 to 08:09 UTC, and a build that had died at 00:53 was blocked seven hours later, as « the runner lost its connection », which the autopilot reran as a flake):
- **The job says so itself.** `pipeline-runner.yml` ends with a step that runs when the job failed or was cancelled, `stage.ts died --issue n --stage s` (`onDied`): the issue is blocked at once, with the run's link, unless its script already moved or blocked it.
- **A stage run that ends badly starts the poll** (`workflow_run` on the two stage workflows, any conclusion but success), which waits out `stuck`'s grace and runs as usual: this catches the run whose job could say nothing (a runner lost).
The poll costs no token (the repository is public: no minute either); a `/go` comment is the instant way, and the only one that carries answers. A rework always needs words, so `/redo` has no reaction.

## A stage a model runs

The agent never touches GitHub and has no shell: scripts stand on both sides of it.

1. `stage.ts brief` writes `.pipeline/brief.md` (`composeBrief`): the issue, the hand-off before it (the latest spec for the planner), the owner's answers since, and for a `/redo` the previous hand-off with his feedback. Other people's comments are left out, and everything quoted is fenced and named as material, not instructions.
2. `anthropics/claude-code-action@v1` runs the persona (`personaOf`: `.claude/agents/game-designer.md` on Sonnet, 25 turns; `planner.md` on Opus, 40 turns; both on Claude Fable when the issue is labelled `model: fable`) with `Read`, `Grep`, `Glob` and `Write` only. It writes one file, `.pipeline/handoff.md`.
3. `stage.ts finish` posts that file as the hand-off comment, adds the stage's row to the status comment and moves the issue. No file, or an empty one: the stage is blocked.

**One comment per stage run** (the owner, 2026-11-21). A hand-off opens with its marker and a heading that says the step, who wrote it and how it ended (`### 🧪 5/6 QA · QA (sonnet) · 🟢 passed`, `outcomeBadge`), then the issue's progress bar (`handoffBar`: `🟢 Refine → 🟢 Plan → 🟢 Build → 🟢 Review → 🟢 QA → ⚪ Release`; a bug has no Plan), then the report's **summary**, then the report, and ends with a foot that says what comes next (`footOf`): who it waits for and what he can answer, the stage that started (with its fix round, « 1 of 10 »), or why it is blocked and how to rerun it, with a link to the run. No note is posted between two reports; only a stage that died with no report gets a comment of its own, with its run.

**The summary** (the owner, 2026-11-21: one or two lines to glance at a step): every brief asks its agent for a `SUMMARY:` line first (`SUMMARY_RULE`; right after the `VERDICT:` line in a review or a QA report, which `verdictOf` still reads first), and the agents' definitions show it in their layouts. `summaryOf` lifts that line out of the report into `> 📝 **Summary:** …` under the heading; with none, a plan's own « ## Summary » gives its first line, or the pipeline's « Stopped by the pipeline » reason; else there is no summary line. The reports the scripts write themselves (QA's red gates, the release's stop and landing, the build with nothing to do) carry one too.

**The look** (the owner, 2026-11-21: « color emojis instead of plaintext »): one icon a stage (`STAGE_ICON`: 🧭 Refine, 🗺️ Plan, 🔨 Build, 🔍 Review, 🧪 QA, 🚀 Release) and one sign a state: 🟢 passed, 🟡 changes asked, ❓ a question for the owner, 🔴 failed, ⛔ blocked, ⏳ running, 👀 waits for the owner, ⏸️ queued, 🏁 done, 🛑 stopped; the commands as ▶️ `/go`, 🔁 `/redo`, 🛑 `/stop`. Only the scripts write them: the agents' files, the markers and the `VERDICT:` line stay plain text. The terminal's `board` keeps its plain words (`boardLine`), which line up in columns.

The **status comment** (`<!-- pipe:ledger -->`, the first comment the pipeline writes on an issue) is rebuilt at every move from its parts (`ledgerNow`, `ledgerWith`): a « Now » line (`nowLine`: who has the hand, and since when), the progress bar from the labels (`statusBar`, ⏳ where it runs, ⛔ where it is blocked, 👀 where it waits), then the step list of the stage the issue is at (kept at every move: see « Progress and waits »), then the ledger: one row per stage run with how it ended, linked to its report, and a total row (`ledgerTotal` leaves it out when it adds a ledger up). A status comment written before this look is read and rewritten in it, its rows given an empty state cell.

**Progress and waits** (#287, the owner, 2026-11-27: a release looked frozen for 20 minutes). While a runner stage runs, `tools/pipeline/progress.ts` rewrites that one comment (an edit, never a new comment, so no notification): the « Now » line says `🚀 Release · step 5/6: CI on #285 (running 6 min, usually ≈ 11) · ETA ≈ 18:41 UTC`, and a list under the bar ticks the steps (`✔` done, `▶` current, `·` to come, `✖` where it stopped; `progressSteps`, kept across rewrites by `parseLedger`/`renderLedger`). **The list stays between stages** (#308): a plain move of the labels (`ledgerNow`, from `status()`) keeps the last stage's list, ticked (`statusSteps`: every `▶` becomes `✔`, or `✖` when the issue is blocked), and ends it with a wait step, ``- ▶ 4 ⏸ waits for your `/go` on the plan``, named by `waitStep` from the labels (a `/go` on the spec, the plan or the report, a blocked stop, the batch, the queue for a slot, a runner to take the stage, the autopilot's decision), so the current line always says who has the hand. A `/stop` or a landed release keeps the list ticked with no wait step until the issue re-enters the pipeline. The hand-off comments keep their bare bar: the list belongs to the status comment. A failure to edit is logged and never stops the stage.
- **Where the steps are:** the hosted stages (the refine, the plan, the review) declare three, `handoffSteps` (brief written, the persona at work, hand-off posted), from `stage.ts brief` and `finish`, and `qa.ts` for a hand-off written on the runner (a bug's refine): a hosted job has no duration history, so no « usually » and no ETA, the time on the agent's step is kept true by a heartbeat (capped at 30 min), and the turns appear on the hand-off step (`claude-code-action` gives its output only when it ends). The build shows the plan (`buildFrame`): the plan's steps ticked from the plan comment's checklist, one ticked line per earlier review or QA round, the running one (a plan step, or the fix round) with the build's own sub-steps nested under it. The runner's stages: `release.ts` (catch-up with `origin/main`, changelog entry and title, the gate and the pull request, CI + squash-merge + tag, clean-up, the base climb), `build.ts` (worktree, the builder on plan step n/N, its checks, the push), `qa.ts` (the gates `integrate` runs as one step, the push, QA's read, the screenshots) and `gate.ts` (the batch's catch-up, its balance blocks once, QA's read). `integrate`'s own gates (check, unit tests, each e2e spec, each balance block) are one step: it runs as a child and says nothing of them until it ends.
- **The ETA:** `local/workflow/pipeline-progress.json` (the home checkout's, gitignored, kept between jobs by the Actions cache) keeps the last nine durations of each step (`stage:key`) and of each whole stage (`stage`); the step's median is « usually ≈ n » (`stepTiming`), and the ETA (`stageEta`) is now + what is left of the current step + the medians of the steps after it, shown only when every one of them has a history (never a guess). A step past twice its median says « longer than usual » beside the time waited, so a hang shows before `stuck` catches it.
- **The heartbeat** (the owner, 2026-11-28, on #149's build: « it's been building for ages now, with no updates, no message we need something to give feedback »). A stage's steps run synchronously, so before it the comment was only written when a step started, and « running 1 min » stayed for half an hour. Now `begin()` starts a child, `progress.ts beat <issue> <began> <pid>`, which rewrites the comment every minute (`BEAT_MS`, an edit) until the stage settles, stops, is replaced by a new stage on the issue, or its process is gone. The time waited stays true, and « longer than usual » shows as soon as it is.
- **The agent at work:** every persona the runner runs goes through `claudeAgent` (`pc.ts`; the builder too, which had its own copy) with `--output-format stream-json --verbose` into `.pipeline/<agent>-stream.jsonl` of its worktree, registered on the stage (`agentStarted`, `agentEnded`). The heartbeat reads it (`agentActivity`: the turns, counted by message id, and the tool calls) and shows under the current step `🤖 Builder: 37 turns · last move 2 min ago`, then its last three actions, newest first (`activityLines`, `toolLine`: the command run, the file read or edited, the pattern searched, the skill). The run's result is the stream's last `result` message (`resultOf`), the same JSON as before for the ledger and the checks.
- **The runner:** the « Now » line ends with `on \`GitHub Actions 7\``, from `RUNNER_NAME`, which GitHub sets on every runner.
- **Side by side:** a stage no longer queues behind another for one machine, so the « ⏸ waiting for the PC (3rd in line) » line is gone from the stages (`queueLine` stays in `lib.ts` with its tests, unused: a later cleanup). A job that waits for GitHub to give it a runner is « waits for a runner to take … » (`waitStep`).
- **The poll's refresh** (`stage.ts live`, every poll run): each open batch's table is rewritten (below), with the runs on its members. A label alone says « Build » whether the run is on a runner or still waiting for one: this is what tells them apart.
- **The gate lock:** `takeGateLock` takes an optional `onWait(holder)`, called when a wait begins and with `null` once the lock is taken. Without one, a stage's children use `pipelineNote`: the stage set `PIPE_PROGRESS_ISSUE` (`begin`), and the note runs `progress.ts lock <issue> <cmd> <since>`, so the « Now » line says `🔒 waiting for the gate lock, held by integrate … since 18:02` (`lockLine`, from the lock file's own record); when the lock is taken it goes back to the step's line. The wait is also a `  - ⏸ waits for the gate lock, held by …` sub-line under the current `▶` step (`Saved.wait`), kept by the heartbeat instead of overwritten. Between stages, the PC's queue is a numbered wait step of its own (`waiting`, `ledgerWaiting`).
- **A batch:** a member's line ends with `📦 batch `topic`, member 2/3, its release on #n` (`batchLine`, `batchWhere` in `pc.ts`), the tracking issue's with its member count.
- **A blocked stage** names its step: `stop()` in each script calls `stopped()`, and the « Now » line reads `⛔ stopped at step 5/6: CI went red` with the step marked `✖`; `status()` keeps that line and the list while the label `pipe:blocked` holds, and a `/go` clears them.

The checkout leaves out the world, the client's pictures, the baked sheets and the balance refs (about 75 MB no text stage reads).
The action is told `allowed_bots: '*'`: the router starts the stage with the default token, so the run's actor is the `github-actions` bot, which the action refuses by default (v159's first real `/go`, on #114, ended blocked on it in twenty seconds, no model called). It is safe here because the workflow's only trigger is `workflow_dispatch`, which takes write access to a private repo; a test holds both.
A feature's spec sets the issue flow's `decision` label, and its `/go` swaps it for `task` (the issues skill's flow); a bug keeps `bug`.

## The build

`tools/pipeline/build.ts`, run by `pipeline-runner.yml` from the runner's checkout, does one run of the build, on a machine that has seen nothing of the runs before it:

1. **The branch and the worktree** (`openWork`): the feature branch the plan names (`branchOf`: its « feat/<topic> », or `feat/issue-<n>` for a bug, which has no plan), off `origin/main` (and pushed) when origin has none, and the issue's worktree `../<checkout>-pipe-<n>` on `work/pipe-<n>`: cut off the feature (`npm run worktree:new`) on the issue's first run, checked out again around the branch origin holds (`--resume`) on every later one, since each run is a fresh clone. The worktree's empty fragment, `release/next/pipe-<n>/`, is committed at once, so the tree starts clean; that commit's message records the feature (`Feature: feat/<topic>`, `fragmentMessage`).
   The worktree records that branch (`.worktree.json`'s `base`; a stage that starts with no worktree reads it from the opening commit, `recordedWorktree`), and QA's gates and the release take it from there (`featureBranch`), not from the latest plan: a plan rewritten after the worktree was made can name another branch, which nobody creates (#83: QA's gates looked for `feat/native-ui`, the worktree was off `feat/issue-83`).
2. **The brief** (`composeBuildBrief`): the first unticked step of the plan's checklist that is not local (`nextStep`) and only it, or for a fix round what the review or QA found, or the owner's `/redo` comment, with the owner's words since the plan. An issue with no plan (a bug) is one step.
3. **The builder** (`claude -p --agent builder`, Sonnet, 120 turns, in the worktree): it edits, tests and commits. It has a shell, as the lanes' builders always had, but no way to GitHub: the workflow's token is taken out of its environment, and `git push` and `gh` are refused to it. MCP servers are off, and the user's own settings are not loaded (`--setting-sources project,local`).
   **A measure is asked for, not run** (#54, 2026-11-29: #13's fix round ran two `raid` blocks, its branch and its base, inside the builder's run and passed its 85 minutes twice, committing nothing). The builder writes `.pipeline/measure.json` and ends its run; the build stage (`tools/pipeline/measure.ts`) then measures every side at once on GitHub's runners (`runSides`, below) and starts the builder again with the comparison (`.pipeline/measured.md`, and its brief), up to twice a run (`MEASURE_ROUNDS`; the first run has 85 minutes, a later one 45, a measure 90).
   - The request: `{ "blocks": ["raid"], "why": "…" }`, at most eight blocks, any block the worktree's `balance.ts --list` knows, the `raid` and the `climb` included.
   - The sides: the base (where the work left its feature branch, or `"base": "<a branch or commit of the worktree>"` when the base needs a fix to run at all), the branch's head, and up to three `"variants": [{ "label", "ref" }]`, candidate values each committed on a branch of its own. Each side is compared with the base by `compareToRefs`, the dashboard's own rule for « moved ».
   - A request that cannot be read, a ref that is no commit, a side whose run failed (with the end of its output): all are said in `measured.md`, never a stop of the stage. The comparisons end the builder's report on the issue, and the ledger's row adds the runs up (`sumRuns`).
   - This is the way an agent tries values: a value is chosen from numbers of the same seeds on matching bases, not from a guess. The batch gate still runs every block the batch calls for, once, at the end.
4. **What no model checks for itself:** a commit was made, nothing under `.pipeline/` is tracked (a force-added report is taken out with `git rm --cached` in a commit of the pipeline's own, and the report says so), nothing is left uncommitted, `npm run check` passes. Any of them failing stops the stage, with the reason at the end of the builder's report.
   **A `(local)` step is never built** (#116): a plan step whose title starts with `(local)`, bold or not (`**(local) …**`, as the planner writes its titles: #32 stopped its batch when a bold one went to a builder), is work only the owner's PC can run (an import, a pixelize, a bake, `dungeon-maps -- webp`, a heavy balance block that depends on one). `nextStep` skips it, the review starts once only local steps remain, and the last report ends with « Left for the owner's machine ». The fragment says `Refs #<issue>`, never `Closes`.
5. **The plan is the state:** the step is ticked in the plan's comment (`tickStep`), and the run reports how many are left. `work/pipe-<n>` is pushed **after every run**, before the step is ticked (the next run, QA and the review are other machines: what is not pushed is lost, and a push that fails leaves the step to do again). With none left, a **draft pull request** into its feature branch (into `main` when the feature is not on GitHub; « Batches ») is opened with the job's token. A repository may refuse that (Settings > Actions > « Allow GitHub Actions to create and approve pull requests »): the report then says so and nothing stops, since the review reads GitHub's compare of the branches, never this pull request. It is for the review and the tests, never merged: the release makes the version's own.
6. `stage.ts finish`: the builder's report on the issue (`<!-- pipe:build -->`), the ledger's row, then the next step's run, or the review.

**A build that stops before its builder says why** (#54): a command of the set-up that fails (the fetch, the branch, the worktree and its pictures) posts a blocked report with the end of its output (`setupFailed`), where it used to exit without a word and leave the issue to `stuck`.

Every run starts with no memory of the last: what carries over is the branch on origin, the plan's ticks and the reports.
A runner's worktree dies with its job; the work branch stays on origin until the release, which deletes it. On a PC session `npm run worktree:remove -- pipe-<n>` takes a worktree away by hand.

## The review

The reviewer (`.claude/agents/reviewer.md`, Haiku, 30 turns, hosted: 15 ran out twice on #83's large diff, 2026-11-22) is handed the plan and the whole diff, which a script fetches into `.pipeline/diff.patch` (GitHub's compare of `work/pipe-<n>` from the parent of its opening commit, « The fragment of #n's work », `workBase`; else from its feature, else `main`; shaped by `reviewDiff`): it opens with the list of every file the change touches, a generated file's diff (`world.json`, `client.json`, a picture) is left out, one file's diff is cut at 40,000 characters and the whole at 300,000, each with a line that says so.
It is never the draft pull request's diff: once QA's gates fast-forward the feature over the work, the draft has no commit ahead of its base and GitHub closes it, and a closed one keeps 0 files whatever is pushed after (#305: #241's review after QA's fix round read an empty diff and stopped the build).
GitHub's diff ignores `.gitattributes`' `binary`: on #192 (21 Nov 2026) an import's world.json, one 14 MB line twice, filled the old plain cut at 300,000 characters before the sim, the tests and the importer, and the reviewer reported them missing. It checks a fixed list of the repo's rules (the plan carried out and nothing beside it, the sim's purity, `.ts` imports, French and English, config numbers, the save's sanitizers, tests, docs and fragment, nothing forbidden, obvious bugs), not taste.
Its review opens with `VERDICT: pass`, `VERDICT: changes` or `VERDICT: question` (`verdictOf`): pass goes to QA, changes sends the builder a fix round with the findings (ten at most), question blocks the issue at once for the owner, and anything else stops the stage.

**The review loop converges** (the owner, 2026-11-21, after #181 blocked at the old limit of two rounds, a new finding a round and one lost on the way):
- Every review is also handed the owner's words on the issue (what he settled is not a question) and the earlier reviews of the change, oldest first: a finding still in the diff comes back first (`reviewContext`).
- A review after a fix round (the dispatch's `round`, passed to `brief`) is a re-review: the builder's report on the fix, then the earlier findings checked first, then only what the fix changed. A finding the first pass could have made is not raised there: the reviewer reports everything in one pass.
- Only findings block: a broken rule or a real bug. A **note** (a stale sentence in a page the change did not have to touch, where a line sits in `notes.md`) never makes `changes` alone; the builder fixes it in a round that runs anyway, and on a pass it stays on the issue for QA and the owner.
- A call that is the owner's (the change does something the issue or plan does not settle, or departs from it, or the builder chose a way to build a rule that cannot be built as written) is a `question`, never a fix round: on #181 a fix round flipped the quest reward's rule at the reviewer's word. His `/redo <answer>` on the blocked review starts a build run with his answer and that review; `/go` reruns the review. The builder, likewise, writes no call of his in `notes.md` as decided (`.claude/agents/builder.md`).

## QA

`tools/pipeline/qa.ts`, run by `pipeline-runner.yml` from the runner's checkout, at `pipe:qa`. It first makes the issue's worktree again (`openWork`, around `origin/work/pipe-<n>`, off the feature restored from `origin/feat/<topic>`): a work branch that is nowhere means nothing was built. After a green gate the feature is pushed (a push that is refused, because another issue's QA moved the feature first, stops the stage: a `/go` runs the gates again on the feature as it is now), then the work:

1. **The gates, with no model:** `npm run integrate -- work/pipe-<n> --into feat/<topic>` (the branch the worktree records) in the issue's worktree: check there, then on runners of their own (« The gates on several runners ») every unit test, the e2e specs and the balance blocks the change touches, the climb when it can move the pace (`docs/commands/workflow.md`). A red gate ends the stage as a failure with `VERDICT: changes` and the log's tail, which sends the builder a fix round (one at most, then `pipe:blocked`); no model reads a red gate.
2. **The push:** the feature branch now holds the work; `work/pipe-<n>` is pushed again, rebased: its draft pull request, now with no commit ahead of the feature, is closed by GitHub (#305).
3. **QA** (`.claude/agents/qa.md`, Sonnet, 40 turns, in the worktree): it is handed the spec, the plan's checks, the gates' output and the screenshots the e2e took (`test-results/screens/`), and writes its report: what a player would see, the measured numbers as a table, what it could **not** verify, and `VERDICT: pass` or `changes`. It has a shell to look (a spec replayed, a block rerun) and may change no tracked file.
4. **The screenshots** QA names (`shotsOf`) are uploaded to the `qa-screens` branch (`qa/pipe-<n>/<sha>/`, through the contents API: an issue comment takes no upload from a script) and linked from the report (`withShots`). The repo is private, so the pictures show to who can read it.
5. `stage.ts finish`: the report (`<!-- pipe:qa -->`), the ledger's row, and the release, with no stop (a batch's member: `pipe:approved`).

First run (#114, 21 Nov 2026): fifteen minutes, of which the gates took all but one; 6 turns, $0.22.

The same script writes **a bug's refine** (QA again: the repro with its seed and steps, what the code does and where, the proposed fix; it is the bug's plan). A feature's refine or plan labelled `needs: local` is not written here any more: it stops at the router (« The state »).

## The release

`tools/pipeline/release.ts`, started by a green QA (or a batch's green gate), drives `npm run release` (`docs/commands/workflow.md`) as a session does by hand:

1. **A release worktree** `../<checkout>-release-pipe-<n>` on the feature branch (restored from origin), with links to the home checkout's `node_modules` and `local`, rebased on `origin/main` when `main` moved since the gates. A conflict stops the stage.
2. **`release feat/<topic>`:** the next version (`X.Y.Z`: a fix when the fragments' player lines are all `## Corrections`, a minor otherwise; the pipeline never passes `--major`, the owner's call) and its draft changelog entry.
3. **The release editor** (`.claude/agents/release-editor.md`, Sonnet, 15 turns, no shell) rewrites that entry for the player, in French, and writes the English title to a file. The script refuses its work when `<<TITLE>>` is left, when no title was written, or when it touched any other file.
4. **`release --finish --title …`, then `--finish --push`:** the full gate (check, then every unit test and the whole e2e on runners of their own) and the commit, with the job's token; then the same command with `--push`, which only pushes and opens the pull request (« already committed: pushing »), as the owner's `PIPELINE_TOKEN`: his token never meets the tests' code. The title is passed as an argument, never through a shell. A change that reaches no code the game runs (`touchesGame`: nothing under `src/`, `tests/e2e/`, `public/`, the pages, the build's config or the dependencies) passes `--skip-e2e` (the owner, 2026-11-21: a tooling fix runs « no balance, etc. »).
   The pull request then always closes the issue it releases: the release tool reads `Closes #n` from the fragments' notes alone, and when the builder left it out (#185's v165 did) the script adds `Closes #<issue>` to the body with `gh pr edit` (`withCloses`) before the landing. GitHub lists the pull request on the issue at once and closes the issue on the merge. A failed edit is said in the release's note and stops nothing.
5. **`release --land --stale-exit`:** CI (every check read after the wait: one red, cancelled or pending refuses the merge, #44), the land lock, the squash-merge, the tag, the milestone, as `PIPELINE_TOKEN` (the merge must start `tag.yml`). A version that went stale while the pull request was open is renumbered in place (below), not stopped.
6. **The clean-up:** the release worktree (its junctions unlinked, never deleted through), the issue's worktree and both branches, the draft pull request closed with the version's number and its branch deleted on origin; then `npm run balance:main`, the new version's base climb, only when a version landed (a change with no version moved nothing the climb measures).
7. `stage.ts finish`: the note on the issue, the ledger's row, the slot freed and the next queued issue started.

**A stale version is renumbered in place** (#156, 30 Nov 2026): the number is picked at step 2, before the gate and CI, and another release may land meanwhile (`feat/rest-heals` and `feat/zone-road` both took v0.186.0). `--land --stale-exit` takes the **land lock** (a ref of origin, `refs/locks/release-land`, taken by a push the job's token may make: it starts no workflow; `docs/commands/workflow.md`), finds its version no longer next and exits 10 with the lock kept. The stage then renumbers in the same split as the gate, so the owner's token never meets the code that runs the branch's tests:
- `release --renumber`, with the **job's** token: the rebase on `origin/main` (a conflict goes to the merge agent, as the catch-up's does, then the step is rerun), the entry's version and date, the release commit amended to `vNEW: <same title>`, and the e2e again on the runners **only when the commits `main` gained touch game code** (`touchesGame`, the owner, 2026-11-30);
- `release --renumber --push`, with the **owner's** token: the force-push (`--force-with-lease`, which restarts CI), the pull request's title and the milestone `vNEW` (made or reused; `vOLD` is never renamed);
- `release --land --stale-exit` again, which renews its own lock, waits for the new CI and merges. A `/stop`, a stop or a halt frees the lock (`release --unlock`); a lock whose holder died is taken over after 45 min.
The bump comes from the pull request's own version (`0.186.1` is a fix, `0.186.0` a minor, `1.0.0` a major), not from the job-local state file a fresh runner lacks (a fix release landed from a rerun was refused before). The report's steps say « renumbered vOLD → vNEW in place ». A rerun with a stale open pull request goes to `--land`, which renumbers: nothing else changes in the stage's own reruns.

**An issue with hand steps is parked, not closed** (#116): the release reads each issue's latest plan comment (`localLeft`); `withClosesAll` leaves such an issue out and rewrites a stray `Closes #n` to `Refs #n`, so the merge cannot close it. After the landing the issue (a batch's member too, once only: one already at `pipe:local` gets no second comment) is set to `pipe:local` with `localNote`: the version, the steps and the manual way (run them in a session, `assets:push` and the lock committed, then `/done`).

A step that fails stops the stage at `pipe:release` + `pipe:blocked` with what was done and the log's tail, and the release worktree dies with the job: a rerun (`/go`) starts again on a fresh clone and goes on from what is on GitHub (a feature already rebased and pushed; an open pull request, which sends it straight to the landing with the title read from the pull request), or a session finishes by hand with the `release` skill. A draft entry or a title not yet pushed is made again.
**Who does what** (#46): GitHub starts no workflow from an event the job's own token causes, so a pull request opened and a merge made with it would start neither CI nor `tag.yml`. The release's push of the version and its pull request, and its merge (`--land`), therefore run as the owner's token, the secret `PIPELINE_TOKEN`; everything else in the stage (the gate, the comments, the clean-up) uses the job's token. The script takes `PIPELINE_TOKEN` out of its environment before it does anything else, so nothing it starts (the checks, the tests, an agent) inherits it, and passes it only to those two calls (`releaseEnv`). With the secret missing the stage stops at once, blocked, saying so, before it has done anything. Before `--land` the script waits for CI to report its check on the new pull request (`--land` reads « none ran » as a failure), and a rerun that finds the version's pull request open goes straight to the landing. The outcome is read from GitHub, not from `--land`'s exit code: a `--land` that fails after the merge (#43) goes on if the pull request is merged, and a rerun that finds it merged goes straight to the clean-up.
The first release through it (#114, v161, 21 Nov 2026) landed on its fourth run: a guard misread a trimmed `git status`, then each of those two faults. A stage dispatched by hand on a blocked issue has its end dropped, as after a `/stop` (the labels stay): rerun a blocked stage with `/go`, which clears the block.

A branch whose fragments hold no line for the player takes no version (`docs/commands/workflow.md`): the editor then writes the English title only, and the note on the issue says the change landed with no version.

## Batches

Several issues built at once and shipped as **one version** (#282, the owner, 2026-11-27: « I can't [have] issue X and Y be worked at the same time and merged into a single release? »).

**Joining.** `/batch <topic>` on an issue puts it in the batch `<topic>` (a branch's word: lower case letters, digits, hyphens); `/batch off` takes it out.
- The issue gets the label `batch:<topic>`, and its branch is `feat/<topic>` whatever its plan names (`branchOf`), a bug's too. The planner is told so.
- The first `/batch <topic>` makes the batch's **tracking issue**, « Batch: `<topic>` » (labels `batch`, `batch:<topic>`, `pipe:batch`), whose body is the batch's status (below).
- GitHub's issue list lags a label set a moment ago, so the run reads the issue it just changed by itself and lays it over the list (`withFresh`), for the member table and for `batchMove` alike. The router runs one job per issue, not per batch: wait for the first `/batch <topic>`'s 👍 (its tracking issue made) before posting it on the others, or two runs can each make one.
- It is refused once the build started (`pipe:build` to `pipe:release`): the worktree is cut off its branch then. A stopped member stays in its batch, which waits for it: `/batch off` takes it out when none of its work was integrated.

**Each member** goes through its own refine, plan, build, review and QA, in its own worktree, holding its own slot.
- Its gates run `integrate --blocks none`: check, every unit test, the e2e specs it touches, no balance block. QA's brief says so, and names the blocks the batch gate should read.
- A green QA **approves** it: `pipe:approved`, and it waits. `/redo <feedback>` still sends it back to the builder from `pipe:approved`.

**The batch gate**, the `qa` stage on the tracking issue (`tools/pipeline/gate.ts`), starts once every member is approved (`batchMove`, after each move of a member; `/go` on the tracking issue starts it too, or starts the members that wait for their `/go`).
1. The release worktree on `feat/<topic>` (`releaseWorktree`), caught up with `origin/main`; a conflict goes to the merge agent.
2. Every balance block the batch's paths call for (`planFor`, the climb included; the heavy ones listed as not run), once, under the gate lock, compared with main's own run of the version (`npm run balance:main`), then the refs. In a GitHub job, the blocks main has no run of for that version are measured on `origin/main` in the same gate run, beside the batch's (`runSides`, `mainBeforeSets`): the climb and the routes each into the file `balance:main` makes, the others into one, kept in `local/workflow/` for the next jobs. A base that fails is only missing (#54, 2026-11-29: the first batch gate found no run of main in the cache, compared the climb with the v171 ref and the light blocks with the v124 one, and its QA could tie no move to a member). With no block to run, it passes with no model. QA's brief carries the owner's own words on the tracking issue (`ownerWords`, the last ten): a move he accepted after an earlier gate is listed under « Accepted by the owner » and no longer stops the gate, so his answer and a `/go` pass it (#54, 2026-11-29: QA read none of the thread, and his acceptance of Firemaw's flip would have been asked again at every rerun). On a batch on autopilot the Game Designer's decisions there count as his (`isSettlingDecision`: not its hand-backs). The brief also carries how a move is weighed (`GATE_MOVES_RULE`, the owner's « the balance references measure, they don't gate »): a move that comes from what a member sets out to play is meant, even a boss made a wall, and goes under `## Open`; a metric the comparison writes as noisy never stops the gate (the climb's numbers band by band, `CLIMB_PACE` in `docs/commands/balance.md`); `changes` is for what looks like a bug, `question` for a call nothing written settles (#54: the gate stopped four times, twice on Firemaw, twice on the climb's seed noise).
3. QA (job 3) reads that against each member's own QA report and paths (`ownPaths`: the member's work branch from its fragment commit), writes the `## Measured` table and attributes each move to a member.
- A pass starts the batch's release, with no stop. A finding blocks it (no builder to send it to): `/redo <feedback>` on the member that caused it, or `/go` on the tracking issue reruns the gate.
- A member that leaves its approval after the gate ran (a `/redo`) sends the tracking issue back to `pipe:batch`: the gate runs again once every member is approved. A release that runs is never interrupted.

**The release** on the tracking issue is the release stage as for one issue, on `feat/<topic>`, in the worktree the gate made: one version, `Closes` every member and the tracking issue (`withClosesAll`), the release editor told every member's title; then every member's worktree, work branch, draft pull request and `pipe:*` labels are cleaned up.

**The draft pull request targets its feature branch**, not `main`, so it shows its own work, not the batch's earlier members' too, until QA's gates fold the work into the feature and GitHub closes it (the review's diff never reads it, #305): the build pushes the feature when it makes it, QA pushes it after each integration, and the release pushes the caught-up one with a lease before `--finish`. A feature that is not on GitHub leaves the draft on `main`, as before. A lone issue works the same way.

**The tracking issue** holds no slot, shows a bar of its two stages (`🟢 QA → ⏳ Release`), and its hand-offs read « 1/2 Batch gate ». A `/redo` on it says to `/redo` a member.

**The batch is driven from its tracking issue** (the owner, 2026-11-27: « you'd just manage the batch through the "master" issue »):
- **`/go` (or 👍) on it** gives every member waiting for its `/go` (a plan, a bug's spec, a feature's spec with questions, a QA report from before #282) that `/go`, as if said on the member, which says so (`onTrackerCommand`, its `fanout`); the slots are counted as they fill. A blocked member is left alone: its report needs reading, then `/go` or `/redo` on it. With nothing waiting it says who is where; with every member approved it starts the gate; at its own stop it releases.
- Every stage runs on a hosted runner of its own, side by side: the builds, the gates and QA of several members run at once, no machine to queue for. The batch's one climb waits for every member's approval, as before.
- **Where each member's run is** (2026-11-28): its row says `⏳ 🔨 Build · on GitHub's runner`, and a « Runners » section under the table lists the runs and since when (`runWhere`, `memberCell`, `runnersSection`), a run of another issue marked « not this batch ».
- **Its body is the batch's status** (`trackerBody`), rewritten whenever a member or the tracking issue changes state (its status comment's update, `refreshTable` in `stage.ts`; once at the end of a fan-out), not at each progress step (the member's own status comment has its live ETA): a « Now » line (what the batch needs from the owner, or what runs), what it spent (every member's ledger and its own), and a table of the members, those that wait for him first (`memberCell`: stage, what it waits for, cost).
- **An approved member mirrors its batch** (#308): once it waits for the batch, its list is the tracking issue's current one (the gate's or the release's), under `The batch (#n):`, with « ✅ Approved: waits for the batch `<topic>` (#n) » as its « Now » line (`ledgerMirror`). `progress.ts mirrorToMembers` writes it to each approved member at each step the tracking issue posts (`begin`, `at`, `stopped`, and `status()` for its waits): one edit per step, never per heartbeat, every failure logged and swallowed. A member sent back by `/redo` drops the mirror and starts its own list.

**Rejected:** stacked pull requests (a stack forces an order on independent issues, a `/redo` on a lower one rebases the rest, and each would squash as its own version), `docs/design/decisions/tooling-and-workflow.md`.

## The autopilot

A batch whose stops the Game Designer decides in the owner's place, so it runs from its specs to its release with no stop (the owner, 2026-11-27: « all decision would be taken automaticaly and the whole batch would be done automaticaly from A to Z »). The pure side is `tools/pipeline/autopilot.ts`; `stage.ts` applies it.

**Switching it on.** `/batch <topic> auto` (the batch's first member makes the tracking issue with it on), or `/auto` on the tracking issue or on any member; `/auto off` turns it off. It is the label `autopilot` on the tracking issue alone (a setting, not a `pipe:*` state, so no move takes it off). The tracking issue's body says whether it is on. Turning it on hands every stop that waits now to the Game Designer (`sweep`), and so does `/auto` again, the stops it handed back included; an issue joining a batch on autopilot while at a stop is handed over too. The owner still picks the members.

**The stops it decides** (`stopOf`): a spec that waits (`pipe:spec`: questions alone, a bug's fix), the plan (`pipe:planned`), a legacy `pipe:ready`, and any blocked stage (`pipe:blocked`: the planner's questions, a failed build, a review's question or its rounds used up, a red QA or a merge's clash of intent, a release that stopped), the batch gate's finding included.

**How a stop is decided:**
1. `apply()` sets a stop label (`STOP_LABELS`) on an issue whose batch's tracking issue carries `autopilot` (`autopilotOf`). The hand-off's foot says that the Game Designer takes it, not that it is the owner's turn (`footOf`'s `auto`).
2. **The guard, no model:** a third decision at the same stop of one issue, or a thirteenth on one issue (`MAX_PER_STOP`, `MAX_PER_ISSUE`; the hand-backs not counted, and for the same stop only the decisions taken since the owner last wrote on the issue: his words are new, and the brief carries them, #71), is a loop: a comment hands the stop back to the owner and nothing runs (`guard`, `guardComment`).
3. Otherwise the issue gets `pipe:deciding` and a `decide` run of `pipeline-hosted.yml` (the stop in its `feedback`). Its brief (`composeDecideBrief`): what the stop is and what each answer does, the issue, the owner's own words, the spec, the plan, the report that stopped it with the notes after it, its earlier decisions on the issue, and on a gate the members it can name.
4. The Game Designer (`.claude/agents/game-designer.md`, « Deciding for the owner »; Opus, 30 turns, Fable with `model: fable`; `Read`, `Grep`, `Glob`, `Write`) writes `DECISION: go`, `redo`, `redo #<member>` (a gate's finding) or `escalate`, a `SUMMARY:` line, its reasons and its answers.
5. `stage.ts finish --stage decide` posts it as a decision comment (`<!-- pipe:decide -->`, `decisionComment`: « Decided by the Game Designer on the owner's behalf », or « Handed to you, the owner »), adds a « 🎲 Autopilot » row to the ledger, then applies the command it stands for through `onCommand`, with the comment's id as the words a `/redo` carries (`onDecided`). A gate's `redo #<member>` is posted on that member and sends it back to its builder; the tracking issue goes back to waiting for it, as after the owner's own `/redo` there. A file with no `DECISION:` line, or a gate's redo naming no member, is a hand-back.

**What it hands back** (its definition): an answer that reintroduces a rejected idea or goes against the owner's words or a `## Decided` rule; a change to the save's shape, a player's progress, the pipeline, the release or the deploys; a new system or a rewrite against a small change that nothing written chooses between; a stop its own decisions did not settle and a rerun would ask again; a stop it cannot read. A hand-back leaves the stop as it was, with the owner's commands.
**What it decides instead** (2026-11-29, the owner: « answer question that the autopilot have recommendation on it »): whenever it has a recommendation, « the owner's call » being no reason on autopilot; a balance move that comes from a member's Classic or decided rule, accepted as « the balance references measure, they don't gate »; seed noise. **Its decision is the owner's word for the stages after it:** the review, the builder and the gate's QA read it as settled (`ownerSince`, `reviewContext`, `ownerWords` take `isSettlingDecision`), and none of them reads its hand-backs, whose options are not answers (#15: the review asked twice what it had answered; #54: the gate's QA heard only the owner).

**The owner keeps the hand.** His `/go`, `/redo` or `/stop` works at any time: `pipe:deciding` is a state, so the issue's next move takes it off, and a decision that finds it gone is dropped (only its ledger row is kept). A decision run that died is caught by `stuck` (`stuckDecide`): the label goes, and the stop is his again. `/auto off` lets a decision already running land.

**Where the decisions go:**
- The next stages read them beside his words, named as the Game Designer's (`ownerSince`, `reviewContext`, the rework and fix briefs, the merge agent's answer: `wordsOf`, `answerOf`), so a reviewer does not ask again what was settled.
- The builder records one in `notes.md` as « (Game Designer, autopilot, #n) », never as the owner's (`.claude/agents/builder.md`).
- The release lists every decision of the batch in the pull request, under « ## Autopilot decisions », each with its stop, its verb, its summary and its link, before the `Closes` lines (`decisionsSection`, `withDecisions`): the owner reads them after the fact.
- The board says `autopilot: the Game Designer decides (…)`, the status comment and the batch's table « 🎲 ».

The decisions and their reasons: `docs/design/decisions/tooling-and-workflow.md`.

## The advisors

Before a plan, and before every decision the autopilot takes, a few specialists each give an opinion, and the agent that decides (the planner, or the Game Designer: the chair) weighs them (the owner, 2026-11-29: « have a multiple agent with specific perso weigh pro on cons depending on the complexity of the question … help other agent decide on what's best instead of relying on their own judgement »). The pure side is `tools/pipeline/advisors.ts`; `pipeline-hosted.yml` runs it.

**The cast** (`.claude/agents/advisor-<id>.md`, Sonnet, 20 turns, `Read`, `Grep`, `Glob`, `Write`, one file): the UX/UI designer (`ux`: the owner's bar for a window, the client's gestures, the screen's widths, the French text), Classic & balance (`balance`: the cardinal rule, CMaNGOS, « the balance references measure, they don't gate », noise), GitHub & runners (`runners`: the pipeline as built, the hosted runners' limits, tokens, what GitHub does not promise, flake or fault), efficiency & performance (`efficiency`: the tick's hot path, the catch-up's throughput, the boot, the tooling's time) and the game loop (`game-loop`: where a feature sits in the cycle from level 1 to the endgame, present and away, its rewards and cadence).

**Who is called** (`advisorsFor`, `panel`): a stopped build or release hears the runners' specialist alone. Otherwise each advisor scores the question (`scoreOf`): 3 for one of its labels (`area: ui`…), then its lane's paths and its lens's words, **counted** (one mention of a path is 1, three are 2, six are 3; four occurrences of its words are 1, ten 2, twenty 3), and a feature of the game being designed (not a bug, a tracking issue or tooling) adds 3 to the game loop. From 3 points (`CALL_SCORE`) an advisor is called, strongest first, at most three (`MAX_ADVISORS`). The material (`panelText`) is what the question is about: for a plan the issue, its spec and the owner's words; for a decision also the plan and the one report that stopped it. Counted, not found: on 2026-11-29 a pattern that had only to appear once called four advisors on every issue (every plan says « release », « balance blocks », « screenshots »).

**How it runs** (`pipeline-hosted.yml`, only for `plan` and `decide`):
1. `panel` (no model) writes the list.
2. `advise`, a matrix job, one runner per advisor: its brief (`stage.ts brief --advisor <id>`, `composeAdviceBrief`) is the chair's own brief, quoted as the question, with its lens and its file's form (`STANCE:` `go | redo | escalate` on a decision, `approve | change` on a plan; `CONFIDENCE:`, `SUMMARY:`, opinion, pros, cons, risks; under 400 words). Each forms its view alone: no advisor sees another's opinion in this round, so none anchors on another.
3. `tally` (no model, `disagrees`): when two stances differ, `rebut` has each advisor read the others and answer once, under 200 words, with its final stance (`composeRebuttalBrief`, 10 turns). One round, never a debate.
4. The chair's job downloads the files (`.pipeline/advice/`, the jobs' artifacts) and its brief ends with them (`adviceSection`): they inform, they do not decide; it ends its file with an `## Advisors` section (each advisor, its stance, followed or not, and why), so the owner reads them in the plan he approves or the decision he reads after the fact. A real risk an advisor names is met or argued, never ignored.
5. The ledger gets a « 🎓 <advisor> » row for each run (and « (answer) » for a rebuttal), in the chair's one edit: an icon of its own (`ADVICE_ICON`), never a stage's (#53, 2026-11-29: with 🧭, the refine's, the panel's rows read as four more refines).

Any advisor's job failing, timing out or finding nothing to say leaves the chair to decide alone: the chair's job runs whatever the panel did (`!cancelled()`). Not used in the build, the review or QA's loops, where it would add minutes to every round.

## Spikes

A question of fact that reading the code cannot settle (how a window reads on the scene, what a balance number becomes, whether a cost fits a runner's limit) is answered by building before it decides a plan or a stop (the owner, 2026-11-29: « support "spike" or "proof of concept" where an agent would build and report, either by performances, screenshot or other on things that he is unsure of »). The pure side is `tools/pipeline/spikes.ts`; `tools/pipeline/spike.ts` runs one on a runner.

**Who asks** (at most `MAX_SPIKES`, two, an issue, whoever asks; each brief says how many are left):
- **The planner**, whose file is a `## Spike` section alone (no steps): `finish` sees it (`spikeAsked`), the issue stays at `pipe:plan`, and the planner is run again with the report (`afterSpike`, `feedback=spike`). With none left, the file reads as its questions, as before.
- **The Game Designer on autopilot**, with `DECISION: spike` and a `## Spike` section: its decision is posted (`<!-- stop: … · spike -->`, which settles nothing downstream), and it decides the stop again with the report.
- **The owner**, with `/spike <question>` on any issue in the pipeline: the report lands, and the issue stays where it is.

**How it runs:** an ask comment (`<!-- pipe:spike-ask -->`, the question, `spike: <by> · <k>`), `pipe:spiking` on the issue (a state beside the one it was asked from: no stop is decided and no plan counted stuck meanwhile, and the owner's own command takes it off), and the runner's `spike` job (`feedback` is the ask's id):
1. The branch `spike/<issue>-<k>`, cut from the issue's work when it has one, else its feature, else `main`, in a worktree with the pictures.
2. The spiker (`.claude/agents/spiker.md`, Sonnet, a shell, 45 minutes): the least that answers, committed in its worktree; screenshots from a throwaway Playwright spec into `.pipeline/spike/shots/` (at most six, 3 MB each, cropped); numbers by a measure it asks for (`.pipeline/measure.json`, the build's own), then 25 minutes more with them; a report that opens `ANSWER: yes | no | numbers | inconclusive`, `CONFIDENCE:`, `SUMMARY:`.
3. Its commits and the screenshots (`spike-evidence/`) pushed to the spike's branch, never anywhere else.
4. `stage.ts spiked`: the report (`<!-- pipe:spike -->`, the answer as a badge, the screenshots shown from the branch by its name), a « 🔬 Spike » ledger row, the label off, and who asked goes on. A spike's job that fails reports itself inconclusive (the runner's last step); one whose run died is caught by `stuck`, and who asked goes on without it.

**Settled:** the poll's `spikes` job (no model, the only one with `contents: write` there) runs `stage.ts unspike` after every stage run and on the schedule, and deletes a spike's branch once its issue is closed or moved past its report (a hand-off, a decision, or the owner's `/go`, `/redo`, `/stop` after it: `spikeSettled`), validated or not; a branch with no report on an issue no spike runs on is dead and goes too.

**The screenshots are public while the spike lives.** They show the client's own art, which this repository otherwise never holds: the owner's call (`docs/design/data-and-rights.md`), with the branch deleted once settled. GitHub keeps a deleted branch's commits reachable by their hash until its own collection, and its image proxy may cache a picture: the exposure is short, not zero. The report says its answer in words, so the decision does not rest on pictures that will be gone.

### Mocks

A spec's windows drawn by the game itself, not only in ASCII (the owner, 2026-11-29: « Usualy we have a UI done in ASCII, would it be hard to have instead real UI drawn from the game files similar to a spyke but maybe lighter ? », then « Perfect add it »). A mock is a spike with one fixed question, asked by the pipeline (`refine` in the ask), one an issue, outside the spikes' budget.
- **When:** a feature's spec passes and goes on to its plan, and it draws a window (`## Windows`) and changes the interface (`area: ui`, or `src/ui/` or `src/styles/` named): `mockWanted`. The issue takes `pipe:plan` at once, the mock runs, and the plan starts with its pictures (`afterSpike`), so the planner and the advisors read them. A queued spec is not mocked, and a mock that cannot start, or dies, lets the plan start as it would have.
- **What:** the spiker's « A mock » (`.claude/agents/spiker.md`), about 15 minutes (`MOCK_MINUTES`), no measure: the window screenshotted on the code as it is, the least throwaway change that gives it the spec's look, the same window again, at 1152 and 1512 wide, named `before-<w>.png` and `after-<w>.png`. It starts from the feature or `main`, never a work branch an earlier build left.
- **Where:** a « 🖼️ Mock » report under the spec, its pictures first, side by side (`mockTable`: one row a width, before and after), then what it shows and anything the spec did not foresee. Shown from its branch and deleted as a spike's. The ASCII stays in the spec as the contract: the picture shows it; a brand-new window comes out as a rough hack, not pixel-exact, and the report says how close it is.

## The merge agent

The Merger (`.claude/agents/merger.md`, Sonnet, 60 turns) resolves a rebase that stopped on a conflict (the owner, 2026-11-27: « a dedicated step in our workflow with a specific agent whose sole job is to check on merge conflicts »).
It is no stage: a script starts it (`resolveRebase`, `tools/pipeline/pc.ts`) when a rebase stops, in QA's gates (the work on its feature), the batch gate and the release (the feature on `origin/main`), and its report is a « 🔀 The merge » section of that stage's one hand-off, with its cost.
- **Its brief:** the conflicted files; « ours » (the work being rebased: the issue, or the batch's members) and « theirs » (the batch's other members), each with its spec and plan; the commits the target holds; the owner's answer to its earlier question (the `/redo` comment).
- **It** reads the `catch-up` skill (`world.json` and `client.json` take the target's, the sanitizer list, the changelog), keeps both sides' intent, finishes the rebase (`git -c core.editor=true rebase --continue`), runs `npm run check` and the resolved files' tests. `git rebase --abort` and `--skip` are refused to it, and so are `git push` and `gh`.
- **The script checks** what no model does: the rebase finished, the tree clean, a `VERDICT: pass`. Anything else aborts the rebase, so the checkout is as before it: QA blocks with the report (`/go` starts over, or the rebase is resolved by hand and `/go`).
- **A clash of intent** (the same constant set to two values, a rule one side removes and the other extends) is a `VERDICT: question`: the rebase is aborted, the stage blocks, and `/redo <your answer>` reruns it with the answer.
- After it, QA's gates run again (they skip the rebase once the work holds the feature).

**The early warning, no model:** when the last step is built, `git merge-tree --write-tree` tests the work against its feature and against each other work branch of its batch; a predicted conflict is a « A conflict ahead » section of the builder's report (`mergeTreeConflicts`).

## What a comment carries

Every comment the pipeline writes or edits goes through `tools/pipeline/comment.ts` (`postComment`, `editComment`), the one module that calls `gh` for a comment; a guard test in `pipeline.test.ts` fails on any other file under `tools/pipeline/`, `tools/workflow/` or `.github/workflows/` that does (issue #78, the owner, 2026-11-29).
A body is, in order: the `<!-- pipe:… -->` marker, the hidden lines the autopilot and the pull request read, the text, the foot (« Your turn », « Next »…), and last a line `<!-- pipe:run --> 🔗 [build run](…)`.

- The link goes to the **job** when it is known and to the run otherwise. No workflow passes the job: `comment.ts` looks it up once per process (`gh api …/actions/runs/<id>/attempts/<n>/jobs`, the in-progress job on this `RUNNER_NAME`, else the one named like `GITHUB_JOB`) and keeps it in `PIPELINE_JOB_ID`. It needs `actions: read` on the token; without it the link is the run's.
- The label says the stage (`PIPE_STAGE` or `STAGE`: « build run », « QA run »…; the router and the poll set neither, so `GITHUB_WORKFLOW` names them), else « this stage's run ».
- An edited comment (the plan's ticked steps, the ledger, the heartbeat) has its old line replaced, never piled up; `stripRun` removes it, and the older inline « · 🔗 » forms too. The parsers read a body through it, so the link is never content.
- Off a runner (no `GITHUB_RUN_ID`) nothing is added. Comments written before this are left as they were.

## The ledger

The status comment, opened with `<!-- pipe:ledger -->`, gets a row per stage run a model made: the models, the turns, the tokens in and out and the cost at list price (`ledgerRow`, from the `result` message of the run the action saves as `execution_file`).
The subscription pays, not the list price: the row is there to compare stages and issues.
First measure (2026-11-20, a test issue, the designer on Sonnet): 10 turns, 198 k tokens in, 3 k out, $0.20, about one minute of hosted runner.

## The limits

- **`vars.PIPELINE_ENABLED`** must be `true` for anything to run; unset or anything else, the router, both stage workflows and the poll skip their job before a runner starts. It is the pause: set it off to keep the subscription's window for a session of your own. Commands sent meanwhile are not kept: send them again.
- **`vars.PIPELINE_WIP`** (default 1): how many issues may be between their spec and their release (`pipe:plan` to `pipe:release`, the plan's wait included). A refine holds no slot, so refines run freely; the spec (or the `/go`) that would exceed it queues the issue, and the oldest queued one starts when a release lands or an issue is stopped.
- **Fix loops:** ten fix rounds at most after a review that asks for changes (a ceiling: a re-review checks the fix, so the loop converges well before it), one after a failed QA, then `pipe:blocked` (`MAX_REVIEW_ROUNDS`, `MAX_QA_ROUNDS`); a review's question blocks at once.
- **Secrets:** `CLAUDE_CODE_OAUTH_TOKEN` (the model steps alone), `ASSETS_DEPLOY_KEY` (the pictures' read-only deploy key) and `PIPELINE_TOKEN`, a fine-grained personal token of the owner for this repository (contents, pull requests and issues, read and write), used by the release step alone, for its pull request's push and its merge. `vars.PIPELINE_HOME` is gone: the scripts run from the job's checkout (the workflow sets the env `PIPELINE_HOME` to the workspace; unset, they use the folder they run in).

## The pieces

- `.github/workflows/pipeline-router.yml`: on a label or a comment, filtered in its `if:` to the two entry labels and the owner's `/` comments (a skipped job bills nothing). It checks out `tools/pipeline` alone and runs `route`. One run at a time per issue.
- `.github/workflows/pipeline-hosted.yml` and `pipeline-runner.yml` (both `ubuntu-latest`; the runner one with `timeout-minutes: 330`): `workflow_dispatch` with `stage`, `issue`, `round`, `qa_round`, `feedback` (`review`, `qa`, or the `/redo` comment's id).
- `.github/workflows/pipeline-gate.yml`: a gate's long parts, one job each (« The gates on several runners » below); `workflow_dispatch` with `id`, `branch`, `parts`, started by the job that runs the gate, never by the router.
  The stages chain by `gh workflow run`, the one event the default token may fire, so no personal token is needed and a bot's label or comment can start nothing.
- `tools/pipeline/lib.ts`: the state machine, pure. `onLabeled`, `onCommand`, `onDone` and `promote` return an `Effect` (labels, a comment, a dispatch); `latestMarked` reads a hand-off, the latest comment that opens with `<!-- pipe:spec -->`, `pipe:plan`, `pipe:review` or `pipe:qa`, which is what the next stage reads instead of the thread.
- `tools/pipeline/stage.ts`: applies an effect with `gh`. It imports nothing outside its folder.
- `tools/pipeline/autopilot.ts`: a batch's autopilot, pure (the stops, the guard, the Game Designer's brief and decision, the pull request's list).
- `tools/pipeline/build.ts`, `qa.ts`, `release.ts`: the runner's stages, with what they share in `pc.ts` (the name stayed from the PC: running a command, the stage's inputs from `PIPE_*`, the issue, the persona's run with the token out of its environment and PowerShell dropped off Windows (`toolsFor`), restoring a branch and the issue's worktree from origin (`restoreBranch`, `openWork`), the tokens (`ownEnv`, `releaseEnv`, `takeReleaseToken`), a batch's members, the release worktree, the merge agent). `gate.ts`: the batch gate, which `qa.ts` runs on a tracking issue.
- `.github/workflows/pipeline-poll.yml`: the scheduled poll (`poll`, `stuck`, `live`).
- `.github/workflows/ci.yml` skips a draft pull request: the pipeline's are tested by its own gates.
- `tests/unit/pipeline.test.ts`: every transition, the slots, the commands, the hand-offs, and that the forms and the workflows agree with the state machine (no pipeline workflow names a self-hosted runner or listens to a pull request; the release token is in the release step alone; the branch and worktree restore from origin).

## The runner job

What a job of `pipeline-runner.yml` goes through, on a fresh `ubuntu-latest` machine (4 cores; `timeout-minutes: 330`; its gates' long parts run on other runners, « The gates on several runners » below):

1. `actions/checkout` of the ref it was dispatched on (main), the whole history and every branch (`fetch-depth: 0`), with no credential stored in it (`persist-credentials: false`). Git reaches GitHub through a credential helper set in the job's environment (`GIT_CONFIG_*`), which reads `GH_TOKEN` of the process that runs git: a persona's environment has no `GH_TOKEN`, so it cannot push, and no token sits in `.git/config`.
2. Node 24 with the npm cache, `local/workflow/` restored from the Actions cache, `npm ci`, the client's pictures (`.github/actions/assets`, the deploy key), Chromium (`npx playwright install --with-deps chromium`), the `claude` CLI (`npm install -g @anthropic-ai/claude-code`, signed in through `CLAUDE_CODE_OAUTH_TOKEN` in the environment of the model steps), and the git identity `github-actions[bot]`.
3. The stage's script (`build.ts`, `qa.ts` or `release.ts`), from the checkout, with its inputs in `PIPE_*`.
4. `npm run balance:main -- --prune`, then `local/workflow/` saved to the cache, even after a failure.

**The cache.** `local/workflow/` holds the base climb of each version (`main-v<X.Y.Z>-climb.json`, `-routes.json`, made by the release's last step and read by `integrate` and the batch gate) and `pipeline-progress.json` (the stages' durations, for the ETA). It is restored with the prefix `pipeline-workflow-` (the newest) and saved under `pipeline-workflow-<run id>-<attempt>`; only those two kinds of files are in it (never the gate lock, which a dead job would leave naming a process of another machine). Before each save, `balance:main --prune` deletes the bases of every version but the two newest (`staleMainBefores`): the cache does not grow with the versions, and a feature not yet caught up with `main` still finds its own. A missing base file is never an error: `integrate` compares with the committed refs and says « no base run of vX.Y.Z », the batch gate measures main itself, and a missing history only loses the ETA. Two jobs that overlap each save from what they restored, and the newest key wins at the next restore: a base climb saved by the one can be shadowed by the other until the next release makes it again.

**Nothing but GitHub survives between two jobs**, so each stage restores what it needs from `origin` (`restoreBranch`, `openWork`) and pushes what the next needs:

| Stage | Restores | Pushes |
|---|---|---|
| build | the feature `feat/<topic>` (made off `origin/main` and pushed on an issue's first run), `work/pipe-<n>` | `work/pipe-<n>`, after every run, before the plan's step is ticked |
| review | nothing: GitHub's compare of the branches | |
| qa | the feature and the work branch, the worktree around them | the feature (after the rebase and the fast-forward, only when the gates pass; refused: the stage stops), then `work/pipe-<n>` |
| batch gate | the feature, each member's work (read-only), a release worktree | the feature caught up with `origin/main`, with a merge's resolution |
| release | the feature, a release worktree | the feature (lease), then as the owner's token the version commit and its pull request; the merge |

**The pictures.** The home checkout takes them from the private store (the action checks the lock's commit out with the deploy key and copies them in). A worktree the scripts make later copies them from the home checkout (`fetchAssets`, `assetsSource`: `assets:fetch -- --from <home>`) when both locks name the same tree, with no network, and goes the old way (the store's clone) otherwise. A runner has no credential for the store over https, and the key is never written anywhere but the action's own step.

**The gate lock** (`tools/workflow/lock.ts`) is not taken by a gate that fans out: each part has a machine to itself.

### The gates on several runners

One runner has four cores, and a gate ran its parts one after the other: #30's QA spent 36 minutes in its gates (the unit tests about 9, the full e2e 10.5, eight balance blocks with the climb 16.5). Since #46's second cut the long parts each take a runner of their own (`tools/workflow/fanout.ts`, the owner, 2026-11-29), so a gate lasts as long as its longest part plus a runner's set-up (about a minute):

| Part | Jobs |
|---|---|
| The unit tests, all of them | four shards (`vitest run --shard=i/4`) |
| The full e2e | three shards (`playwright test --shard=i/3`) |
| A list of e2e specs | one job up to two specs, two up to five, three beyond |
| The balance blocks | `climb` on one runner, `routes` on one, the light blocks on one (two from four blocks up) |

The type check, and the few guard files of a docs-only change, stay in the job that runs the gate: they take seconds.

How a gate fans out (`runParts`):

1. The tree under test is pushed to a throwaway branch `gate/<run id>-<stamp>`: the checkout's `HEAD`, or a commit made aside of `HEAD` plus what is pending on tracked files (`git stash create`: a release's changelog entry is not committed yet when its gate runs). The push is the job's token's, which starts no workflow.
2. `pipeline-gate.yml` is dispatched at `PIPELINE_REF` (main) with the parts as its matrix (`fail-fast: false`: every part reports). Each job checks the branch out, installs (Chromium only for an e2e part), fetches the pictures and runs `node tools/workflow/gate-part.ts`, which reads its part from `GATE_PART` (the matrix entry as JSON, validated by `parsePart`: no input is written into a line of shell), shows its output, and leaves `gate-out/`: `part.log`, `result.json` (the exit code, the seconds), a balance run's `snapshot.json`, the e2e's `screens/`. The job uploads that folder whatever the outcome (kept three days).
3. The gate's job finds the run by its title (« gate <id> »), polls it every 15 seconds, prints each part as it ends, downloads the artifacts, and deletes the branch. A run past its limit (90 minutes; 120 for a batch gate and the base climb) is cancelled.
4. `readResults`: a part is green when its `result.json` says 0 and GitHub calls its job a success. A job that died before its part reported (its set-up, a time limit, the runner) is a red part that says what GitHub says of the job, with its link. A red part's last lines are printed in the gate's output, which is what QA's failure report quotes.
5. The e2e's screenshots are copied into the worktree's `test-results/screens/` (QA reads them there), and the balance parts' snapshots are merged into the one file a single run would have written (`mergeSnapshots`: the blocks in the plan's order), which the comparison with the base and the refs reads as before.

**A block cut across runners** (`SHARDED` in `fanout.ts`: the `raid` block in four; #54, 2026-11-29: #13's first measure ran it whole, 38 minutes for the branch and 65 for its base, against a limit of 75). Each shard is a part of its own (`balance-raid-1of4`…) that runs `balance.ts --blocks raid --shard i/4 --raws gate-out/raws.bin`: it plays every fourth unit of the run's list and leaves their raws, no snapshot. `takeSnapshot` then renders the shards as one run with the balance script of the tree they ran (`--fromRaws`, which plays nothing): the same lines and metrics as a single run, merged with the other parts' snapshots as before. A block is cut only for a tree that knows `--shard` (`shardable` in `measure.ts`, `balanceParts`'s third argument): a measure's base from before it runs the block whole, on a runner of its own, which is why a measure may take 90 minutes and the stage's job 360.

**Several trees in one run** (`runSides`, #54): a measure compares commits, so each side (`base`, `head`, `v1`…) is pushed to its own branch `gate/<id>-<side>`, its parts carry that branch (`Part.ref`, which `parsePart` accepts only as a `gate/…` name) and the job checks out `matrix.part.ref || inputs.branch`. A before/after then lasts as long as its longest part, not the sum.

Who fans out: `integrate` (QA's gates), a builder's measure (`measure.ts`), the batch gate (`gate.ts`, its balance blocks), `release --finish` (the unit tests and the full e2e) and `balance:main` (the base climb and the routes after a version), whenever they run in a GitHub job (`fanOut`: `GITHUB_ACTIONS`). `GATE_FANOUT=0` keeps a job's gates in the job; `GATE_FANOUT=1` sends a PC session's gates to GitHub (its `gh` login pushes and dispatches). A PC's own gates stay local by default: sixteen threads beat the round trip.

The gate workflow runs the code under test and nothing else: its token reads the repository, it holds no login of the subscription and no token of the owner's, only the pictures' read-only deploy key, in the action's own step.


## Trying a change to the pipeline before it lands

Workflows fire from `main`, but a stage can be run from a branch, so a change to the pipeline is tried whole before its one release (the owner, 2026-11-21: no version for half a feature):

- `gh workflow run pipeline-hosted.yml --ref <branch> -f stage=… -f issue=…` runs the branch's workflow on the branch's checkout; the stages it dispatches in turn stay on that branch (`PIPELINE_REF`).
- `gh workflow run pipeline-runner.yml --ref <branch> -f stage=… -f issue=…` runs the branch's scripts on the branch's checkout (the job checks out the ref it was dispatched on), and the stages it dispatches in turn stay on that branch. The repository's secrets and variables are the same.
- The router always runs `main`'s code (the poll runs a branch's with `gh workflow run pipeline-poll.yml --ref <branch>`): play `stage.ts route` on a saved event file (`GITHUB_EVENT_PATH`) with `--dry-run`.
- A run started by hand has the owner as its actor, not the `github-actions` bot the router gives it: v159 missed a refusal of that bot this way. Start at least one trial from a stage that chains to the next.

## `npm run pipeline`

`node tools/pipeline/stage.ts <command> [--dry-run]` (`--dry-run` prints each `gh` write instead of doing it):

- `route`: the router's step; reads the event from `GITHUB_EVENT_PATH`.
- `done --issue n --stage s --outcome pass|changes|fail|blocked [--left n] [--round n] [--qa-round n]`: a stage's last step. `--left` is the plan's unticked steps after a build run.
- `brief --issue n --stage s [--feedback id] --brief <file> --out <file>` and `finish --issue n --stage s --out <file> [--execution <file>]`: the two sides of a stage a model runs.
- `live`: rewrites each open batch's table with the runs on its members.
- `stuck`: blocks each issue whose stage's run ended without moving it (run by every poll).
- `died --issue n --stage s`: the last step of a stage job that failed; blocks the issue at once when its script did not move it.
- `poll`: the owner's thumbs up on each waiting hand-off or under it (on the issue itself for an adopted one), taken as a `/go`. One listing reads the whole board with its reaction counts; who reacted is asked only where a thumbs up shows.
- `adopt`: puts every open `decision`, `task` and `bug` outside the pipeline at `pipe:spec`.
- `promote`: the oldest queued issue takes a free slot.
- `board`: every issue in the pipeline, who has the hand on it (blocked first, then what waits for the owner past the spec, what runs, the specs, the queue), what its ledger adds up to (`ledgerTotal`), and the slots.
- `labels`: creates or updates the pipeline's labels (once, and after a change to `LABELS`).

## Setting it up

1. `npm run pipeline -- labels`.
2. The repository public (hosted runners are free there). Secrets: `CLAUDE_CODE_OAUTH_TOKEN` (`claude setup-token`), `ASSETS_DEPLOY_KEY` and `PIPELINE_TOKEN` (the release's pull request and merge; without it a release stops with a message).
3. Variables (Settings > Secrets and variables > Actions > Variables): `PIPELINE_WIP`, and `PIPELINE_ENABLED` = `true` last.
4. Settings > Actions > General: « Allow GitHub Actions to create and approve pull requests » on, so the build's draft pull request can be opened (the build goes on without it).

A command typed in Git Bash needs `MSYS_NO_PATHCONV=1` or a body file: `gh issue comment --body "/go"` is rewritten there into a Windows path. The tool itself always posts through a file.

## Whose words the pipeline reads

Only the repository owner's and its own (28 Nov 2026), so that nobody else can steer an agent, on a repository others can comment on as on a private one:

- **Commands and thumbs up** count from the owner's login alone (the router's filter, checked again in `stage.ts`; the poll's `+1`).
- **Labels** that start a stage can only be set by someone with triage or write access: GitHub's own rule.
- **Comments:** every reader of an issue (`issueText` in `stage.ts`, `build.ts`, `loadIssue` in `pc.ts`) keeps the comments of the owner and of the pipeline's bot (`trustedComments`, `PIPELINE_BOTS` in `lib.ts`) and drops the others before anything parses them. A marker (`<!-- pipe:plan -->`, `<!-- pipe:decide -->`) is trusted by its comment's author, never by itself: anyone can type one.
- **The issue itself:** its title and body reach the agents as the owner's words, and its author can edit them at any time, so the pipeline works only an issue the owner opened, or a tracking issue it opened itself (`foreignIssue`). The router answers a label or a command on anyone else's issue with « refile it in your words » and moves nothing; a stage started on one stops.
- **An unknown owner trusts no person:** a stage that cannot tell who the owner is (`GITHUB_REPOSITORY_OWNER` unset and `gh repo view` failing) refuses the issue rather than read it.
- **The workflows** start on `workflow_dispatch` and `schedule` only (`pipeline-hosted.yml`, `pipeline-runner.yml`, `pipeline-gate.yml`, `pipeline-poll.yml`), which need write access, and the router on an issue's label or comment, filtered to the owner's before a runner starts. No pipeline workflow listens to a pull request, or to any event someone without write access can cause (`pull_request`, `pull_request_target`): a test reads the files and fails if one does, or names a runner that is not GitHub's. Keep it so when adding one: the runner workflow holds the subscription's login and, for one step, the owner's token.
