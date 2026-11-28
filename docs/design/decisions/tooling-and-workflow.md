# Tooling and workflow

Part of the design docs (docs/design.md).

## Decided

- Every stage of the pipeline runs on GitHub's hosted runners, and no runner is left on the owner's PC: the build, the gates, QA, the release and the thumbs-up poll move from the self-hosted runner to `ubuntu-latest` (`pipeline-runner.yml`, `pipeline-poll.yml`), each job starting from a fresh clone and restoring from `origin` what the stage before pushed. The release's pull request and merge run as the owner's `PIPELINE_TOKEN` secret, the one place that token is used, because an event caused by the job's own token starts no workflow (not CI on the pull request, not the tag after the merge). A refine or plan that needs `local/`'s raw exports (`needs: local`) stops with a note: it is session work, since those files are never uploaded.
  28 Nov 2026 (issue #46). First cut: it works the way the PC did, rebuilding what the PC had (the pictures, the `claude` CLI, Chromium, the cache of `local/workflow/`); fanning the gates out over matrix jobs is a later issue.
  The owner: « There won't be any runner on PC now, everything will be on github ».
  It replaces the 20 Nov 2026 rule below that put the build, the gates, QA and the release on a self-hosted runner on his PC (« which bills no minute and has `local/` »): the repository went public on 28 Nov, where hosted minutes are free, and the three reasons for staying private had each been answered (the pictures in a private store, the pipeline reads the owner's words alone, no pipeline workflow listens to a pull request); the PC's watcher and runner window (`npm run pipeline -- pc`, `watch`) go with the runner.
  Why a token of his own for the release alone: GitHub starts no workflow from a push, a pull request or a merge made with the workflow's token, so CI would never run on the release's pull request and `tag.yml` never on its merge. The script takes the secret out of its environment before anything else runs and gives it to two calls only, so the tests and the agents never hold it.

- The pipeline reads only the owner's words and its own: an issue he opened (or a tracking issue it opened), and on it his comments and its bot's; every other author's comment is dropped before anything parses it, and a marker is trusted by its author, never by itself.
  28 Nov 2026 (`docs/commands/pipeline.md`, « Whose words the pipeline reads »).
  The owner: « This needs to be secured and only works on MY command, not everyone can manipulate the Agents ».
  Until then a comment that opened with the plan's marker was the plan, whoever wrote it, and the builder would have built it on his PC.
- The game's version is a semantic version `X.Y.Z` (`src/version.ts`), tagged `vX.Y.Z`: the old `vNN` is read as `v0.NN.0` (v176 is 0.176.0), so the count continues and the next release is `v0.177.0`.
  The bump is chosen from the release's fragments, not by hand: every player line under `## Corrections` (bug fixes only) is a **fix** (Z + 1), anything else (`## Changements`, or no heading) a **minor** (Y + 1, Z = 0), and a **major** (X + 1, Y = Z = 0) only when the release is started with `--major`, the owner's call and never inferred.
  A branch with no player line still takes no version.
  The next version is the bump of the highest of the changelog's top entry and the git tags, legacy `vNN` tags included, which are not renamed.
  28 Nov 2026 (`docs/commands/workflow.md`).
  A plain integer said nothing about what a release changed, and a fix and a feature counted the same.
  `v0.NN.0` keeps the history's numbers and order, so `v1.0.0` stays free for a real launch (the owner chose `v0.177.0`).
  A roster that saved the notes it had read as the number `NN` is read as `0.NN.0`, and so is a legacy `main-vNN-<blocks>.json` base run, so nothing saved or kept before is lost.
- The client's pictures are not tracked by the repository: they live in a private store (a git repository of their own) and are fetched into their paths, the repository committing only `assets.lock.json`, the store's commit and the pictures' git tree id.
  28 Nov 2026 (`docs/commands/assets.md`).
  The repository then holds code and the world (CMaNGOS, GPL v3) and nothing of Blizzard's, and a regeneration no longer adds its weight to the history for good.
  A private GitHub repository was preferred to an object store (Cloudflare R2) and to release archives: the files stay files, no new provider or dependency, a read-only deploy key as the only credential; its one cost, a growing history, is void since the pictures are named by content and the store's history can be reset.
  Git LFS was ruled out: its files would be public with the repository.
- Balance is measured from one version to the next: every run of the report is kept locally (`local/dashboard/`), a reference per version that counts is committed in `balance/refs/<version>-<commit>[-name].json`, and the local dashboard (`npm run dashboard`, never deployed) compares two runs beyond the noise of the seeds.
  27 Oct 2026.
  The owner's choices: runs local, "Pin" makes the versioned ref; six tabs from the first version (balance, history and comparison, unit tests, e2e and captures, formula curves, sandbox); the report in parallel, on the command line too.
  « a local only view/dashboard (not available on netlify deploy) ».
  Parallel report: about 4 min instead of 35.
- The dashboard shows classes, races and zones with the client's own icons and collapsible categories, key figures as tiles, not just tables of numbers.
  27 Oct 2026.
  « It needs to be more graphical, understandable than just table and numbers ».
- The deployed game carries a version and tells the returning player what changed: shown as the client does, bottom left of the login and at the foot of the Game Menu; the notes open on the character select, not in game (so they do not stack with the absence summary); "seen" is kept in the roster's `notesSeen`; `vite build` fails if the top version has no notes in `ui/changelog.ts`.
  10 Nov 2026 (v116).
- Every feature is a version, a `vNN`, not a deployment semver; a deployment promotes an existing version; package.json carries no version (one source: `src/ui/changelog.ts`); the GitHub release is created when promoting to production, listing every version since the previous promotion; all history is tagged v1 to v117 without in-game notes for the past (in-game notes begin at v117); every history bullet links its commit; the tags are shown to the owner before being pushed.
  10 Nov 2026 (v118).
  « for me every feature is a version […] we just "promote" a version to be deployed in production ».
  Rejected: the 0.7.0 semver raised by hand at each deployment.
- Several sessions work in parallel without fighting over files: a feature lives on a `feat/<topic>` branch, its work in worktrees beside the repo (`npm run worktree:new -- <name>`, branch `work/<name>`, `local/` and `node_modules/` shared by junction, one e2e port per worktree); a branch never chooses a `vNN` nor touches the version log: it writes a fragment (`release/next/<name>/`: the player's lines in French and the design notes to carry); `npm run integrate -- <name> --into feat/<topic>` rebases, runs the checks and moves the feature branch; `npm run release -- feat/<topic>` takes the next `vNN` (the highest of git tags, the version log and the MVP note), folds the fragments into a draft that the session rewrites for the player, and opens a pull request; GitHub's CI replays the checks; the merge is a squash (one `vNN: <English title>` commit on `main`, the PR and the tag in English too (the owner, 2026-11-13: only what a player reads stays French)) and an Action sets the `vNN` tag.
  12 Nov 2026 (v123).
  « a version becomes one finished feature, not one commit ».
  The owner wants the release by pull request to follow it on GitHub (milestone `vNN`, lane labels); squash so a feature that regenerates `world.json` three times leaves only one 14 MB blob in `main`.
  Lanes: the importer and world (the only one regenerating `world.json`, `client.json` and the sheets), the simulation and balance, the UI and rendering, tooling and tests.
- Big files were split to avoid merge conflicts: `CONFIG`'s top-level keys are alphabetical (one line per section); `main.css` is cut in contiguous slices in cascade order (83); the validators and the save sanitizers keep an ordered list (new ones added in an alphabetical group at the end); docs are one sentence per line and one page per topic (`docs/<layer>.md` is the index of `docs/<layer>/`); the e2e path is 18 steps and 17 modules.
  12 Nov 2026 (v123).
  Proven identical to the starting commit: balance report, serialized `CONFIG`, validation messages, `sanitizeV4` outputs, built CSS, 2,572 test names.
- Checks are scoped to the change (v124): while working, the type check and the related unit tests; at integration, types, all unit tests (about 60 s) and only the e2e specs and light balance blocks the change touches (a path table in `tools/workflow/scope.ts`, with `--full`, `--e2e`, `--blocks`, `--plan`; heavy blocks never run unasked); at release, the full e2e once, then the balance reference measured on `main`.
  12 Nov 2026 (v124).
  « doing the whole check is too costly »; the repo must stay within GitHub's free tier.
  The 31 independent tests became their own specs run in parallel (full e2e about 4 min); a pull request only runs types and unit tests on GitHub (about 8 min of runner); a full balance reference is pinned on `main` after the release.
- `integrate` runs the climb for every sim change that can move XP, gold, loot, fights or zone play, and compares it with the base's own run of the version (`local/workflow/main-vNN-climb.json`, `npm run balance:main`); a missing base run is a loud line naming that command, and a climb difference is information, never a failure.
  16 Nov 2026 (issue #178).
  The owner: « If it takes 6 minutes I think we can have Climb in every sim integrate ».
  Why: v148 took the climb from 78 min to about 6 (374 s of wall on 15 workers), so the one measure of the 1→60 pace no longer has to wait for a lead to run it by hand; the climb is off the heavy list, which keeps `set`, `raid`, `offline`, `professions`, `reputation` and `pvp`.
  Left out: what the climb's hero never plays (the guild, the raid, the offline catch-up, the professions and crafts, the dummy, the Town goals, achievements, what the bar shows), the save, the UI and the report's own code (`tools/balance/**`, still the `zone` block).
- Every route is played on main once per version: the balance report's `routes` block (every dungeon's route 20 times and every raid's 5, by the workshop's « Simulate » group, ≈ 40 s of wall, a light block `integrate` runs for the world, the dungeon runs and the fight engine), kept by `npm run balance:main` as `local/workflow/main-vNN-routes.json` beside the climb's file; the workshop's « Simulate » keeps its runs (`local/dungeon-routes/sims.json`) and shows the one picked beside main's.
  24 Nov 2026 (built).
  The owner asked « why don't I see previous simulation » and « isn't it stored in the balance report? Can't we use it? », then said yes to this design.
  Why: the workshop's result lived only on screen (a switch of instance or a reload lost it, a new run replaced the last), and no stored run measured the routes: the climb keeps its dungeon numbers per level band, the `set` block only the level-60 dungeons, and neither a stop.
- The balance climb stops a seed that gains no level in 48 h of game time (`--stuckH 48`, the default): its hours and level are where it stopped, `climb.stuck` (`climb.dungeons.stuck`) names it, and a seed that keeps levelling is untouched; `--stuckH 0` runs every seed to the 300 h cap.
  16 Nov 2026 (issue #176, built).
  The owner chose option 1, « on by default at 48 h ».
  Why: a stuck seed (a soft-lock, a gold spiral) ran to the 300 h cap and set the run's length, and a stuck seed is a bug to trace, not a number to average; 48 h is more than twice the slowest level a seed took on v147 (the mean's slowest, level 55, is 10.8 h).
  Rejected: off by default (a lead adding the flag by hand; the full report and `balance:main` still ran a stuck seed to 300 h) and 24 h (too close to the slowest normal levels of the 50s).
- When `integrate`'s rebase changes its own code (`tools/workflow/`, `tools/balance/report.ts`) in the worktree it runs from, it says so in one line and asks for a rerun; it does not rerun itself.
  15 Nov 2026 (issue #162).
  The owner: « Plan OK, add the line ».
  Why: the process loads its modules before the rebase, so a branch on an old base ran the comparison with the refs that v139 had already fixed, and its crash was reported as a new bug.
- An answer of the owner's on an issue is booked at once, not when its work is built: the issue is labelled `decided` (no longer `decision`) and its rule recorded under `## Decided` of its topic's page; `npm run decisions:audit` lists what lags and `--fix` sets the labels.
  Why: on 13 Nov 2026, 34 answers sat in the issues' comments with neither the label nor a page, so `gh issue list --label decided` showed nothing to build and the docs still stated the rules those answers reversed.
  13 Nov 2026.

- Feature work is run from one manager conversation (`docs/commands/agents.md`): the manager reads the board, starts a feature lead per feature as its background subagent (Opus at high effort, with Sonnet workers), relays plans and questions, and files tickets; the repeated procedures (issues, balance before and after, gates, catching up, lanes, client pictures, bakes, UI review, release) are skills in `.claude/skills/`.
  15 Nov 2026.
  The owner: « instead of having multiple parallel conversation, I'd have 1 conversation with a "manager" that would surface question, help me steer them, gather feedback and create tickets »; « these subagent should be Opus 5.5 thinking high, with Sonnet 5.5 sub-subagent ».
  Why: five features (v139 to v142, and the talent data after them) built by five sessions at once worked, but he had five conversations to watch, and the sessions' own feedback named the same gaps (gates under load, `main` moving unannounced, improvised balance baselines, errors in hand-written briefs).
- Heavy jobs run one at a time on the machine, by a lock in the tools: `integrate`'s gates, `release --finish`'s gate and a balance run wait their turn (`tools/workflow/lock.ts`), whoever starts them.
  15 Nov 2026.
  Chosen over the manager granting each heavy job by message: the lock also holds a job started outside the manager, and costs no round-trip.
- A feature lead stops once its feature is integrated; the manager releases on the owner's OK, one version at a time, after showing him the French changelog lines and the measured numbers.
  15 Nov 2026.
  Chosen over leads releasing on their own as soon as their gates are green: he sees the changelog and the balance numbers before the version lands, not after.
- Feature work moves onto GitHub, as a pipeline of personas that hand work to each other through the issue and its pull request (`docs/commands/pipeline.md`): a game designer or QA refines the issue, a planner plans it, a builder builds it step by step, a reviewer reads the diff, QA tests it, and it is released.
  20 Nov 2026 (issue #201; whole since 21 Nov: its first issue, #114, went from its plan to its release through it).
  The owner: « have a game dev "team" with multiple persona, where they would use issues, Pr (and other github tools) to share information together, review, talk about features and feedback. We also need to take into account token management as to not overload my subscription, so we need to be methodical ».
  - The repo stays private: the text-only stages (a feature's refine, the plan, the review) run on GitHub-hosted runners, a few minutes each within the free tier; the build, the gates, QA and the release run on a self-hosted runner on his PC, which bills no minute and has `local/`.
    Going public for free minutes was weighed and dropped: the repo redistributes Blizzard's pictures and fonts (`docs/design/data-and-rights.md`), anyone could then feed text to agents holding his subscription, and a self-hosted runner on a public repo runs a fork's code.
    Reopened on 28 Nov 2026: the project is public, from a new repository that starts at v0.177.0 with no earlier history, once each of those three reasons was answered.
    The client's pictures and fonts are in a private store the build fetches from (`docs/commands/assets.md`); the pipeline reads only the owner's words and its own (`docs/commands/pipeline.md`, « Whose words the pipeline reads »); and no workflow on the self-hosted runner listens to a pull request or to anything someone without write access can cause.
    The owner: « we'll drop the gittree, and do a cleanup at the split repo time ».
  - He approves at one point, by a comment or a thumbs up: the plan (`/go`, `/redo <feedback>`, `/stop`).
    27 Nov 2026; before it, three: after the spec, after the plan, before the release (20 Nov 2026).
    The owner: « Can you make so I only need to approve the plan and once the QA is done it automaticaly get merged/release/batched ».
    - A feature's spec goes on to its plan, or the queue. The spec's questions each carry the designer's recommendation; the planner takes them unless his answers say otherwise and lists them under « Choices taken from the spec », so he reads them where he approves.
    - A spec that is only questions (an issue too thin to design from) still stops for his answers: there is no spec to plan from. A bug stops once, after QA's refine, which is its plan.
    - A green QA starts the release; a batch's member is approved for its batch, and the batch's green gate releases it. What holds the version is the gates (check, the unit tests, the e2e, the balance blocks) and QA's verdict; a red one, a review's question and a merge's clash of intent still stop for him, and `/stop` works from any state.
    - What it costs: he no longer reads the French changelog lines and QA's numbers before the version lands, only after (the decision above, that the manager shows them to him first, is superseded for the pipeline).
  - The manager conversation becomes a thin dispatcher that reads the board and posts his answers; it starts no local leads. The feature lead, its lane builder and the lanes skill are retired with it (21 Nov 2026); their lessons stay in `docs/commands/agents.md`.
  - The budget is a Max 5x subscription, so no model runs where a script will do (routing by issue forms, chaining by `workflow_dispatch`, the gates, the release), Opus writes a feature's plan and nothing else, a bug has no plan stage, the build takes one plan step per run in a fresh context, fix loops are bounded, one issue is in flight at a time (`PIPELINE_WIP`) and one variable pauses everything (`PIPELINE_ENABLED`).
  - His first idea had a model triage each issue, Opus plan everything and Sonnet run the tests; changed for the reasons above, with his OK on the plan.
  - The pipeline answers with reactions, and his thumbs up on a hand-off approves it (20 Nov 2026).
    The owner: « instead of /stop, ect... actions, could we add reactions instead ? even for you when the process is run to use the eyes to tell me you've seen it ».
    GitHub starts no workflow on a reaction, so the thumbs up is read by a poll on the PC (free); the `/go`, `/redo` and `/stop` comments stay, as the instant way and the only one that carries words.
    The poll is a watcher of the PC's own, every minute (`npm run pipeline -- watch`, 21 Nov 2026): the scheduled workflow that was to run it every five minutes fired twice in eleven hours, and stays as a fallback. A thumbs up counts on the hand-off or on any comment under it: his first one went on the « waits for the owner » note.
    A poll on a hosted runner was not kept: a minute billed every five minutes is more than the whole free tier.
  - A stage's agent has no shell and no GitHub tool: it reads a brief a script wrote and writes one file, which a script posts. Chosen so that text in an issue cannot make an agent that holds his subscription act on the repo, and so a hand-off can never lack its marker.
  - The builder runs on the PC with a shell, in its issue's worktree, and has no way to GitHub (21 Nov 2026): it needs npm, vitest and Playwright, which only a shell gives, so what is kept from it is the token, `git push` and `gh`; scripts push, open the draft pull request and write on the issue.
    The plan's checklist is the build's only state: one step per run, ticked by the script after its own checks (a commit, a clean tree, `npm run check`).
  - QA starts with the gates and no model (21 Nov 2026): `npm run integrate` in the issue's worktree, the same check, unit tests, scoped e2e, balance blocks and climb a session runs; a red gate goes back to the builder with the log's tail, and only a green one is read by QA, with the screenshots. QA says what it could not verify.
    Screenshots go to a `qa-screens` branch and are linked from the report: an issue comment takes no upload from a script.
  - The release stage is `npm run release`'s three stages run by a script on his `/go` on QA's report, its only model run a Sonnet editor that writes the French changelog entry and the English title (21 Nov 2026). The title reaches the release tool as an argument, never through a shell. A step that fails stops the stage and leaves the release worktree for a human.
  - A change to the pipeline is tried whole from its branch before its one release (the owner, 21 Nov 2026: « stop doing half release... it should ALL land in a version »): the stages run a branch's code (`--ref`, `PIPELINE_HOME`), and the pipeline's phases after the plan stage were tried on #114 that way.
  - One comment per stage run (the owner, 21 Nov 2026: the notes in between « add clutter », a blocked release « not even linking the comment », « hard to understand who did what, what step we are in »): each report opens with its step and its author (« 5/6 QA · QA (sonnet) ») and ends with what comes next, who has the hand or why it is blocked, and its run's link; the status comment (the ledger) keeps a « Now » line current at every move and links each row to its report.
  - Several issues can ship as one version: a **batch** (27 Nov 2026, issue #282, `docs/commands/pipeline.md` « Batches »).
    The owner: « I can't [have] issue X and Y be worked at the same time and merged into a single release? ». v172 had done it by hand, with a comment naming a shared branch for each planner and a `/stop` at `pipe:ready` on all but the last.
    - `/batch <topic>` puts an issue on `feat/<topic>` before its build starts, and makes the batch's tracking issue. Each member goes through its own stages; the owner's `/go` after QA approves it (`pipe:approved`) instead of releasing it, and the tracking issue releases the batch once its gate passed.
    - The balance runs once for the batch, not at each member's gates (the owner: « only have the long running simulation (which takes the longest) only run once, after all of the batch are done »). A member's gates run `--blocks none`; the batch gate runs every block the batch's paths call for, the climb included, against main's own run, and QA attributes each move to a member. What it costs: a move is found later, and is no longer attributed by construction.
    - A merge agent resolves a rebase that stops on a conflict (the owner: « a dedicated step in our workflow with a specific agent whose sole job is to check on merge conflicts »). It is no stage of its own, only started when a rebase stops (QA's gates, the batch gate, the release); a clash of intent is a question for the owner, never a guess. `git merge-tree` predicts a conflict, with no model, when the last step is built.
    - A draft pull request targets its feature branch, not `main`, so a batch's later member's review reads its own work alone (on v172 the reviewer read every earlier member's too and ran out of turns).
    - The batch is driven from its tracking issue (27 Nov 2026, the owner: « you'd just manage the batch through the "master" issue »): its `/go` gives every member waiting for its `/go` that approval at once, and its body is the batch's status table, rewritten at each member's move. A blocked member is left to be read on its own issue, and `/redo` stays on the member it is about. The PC still builds one member at a time: two builds' tests on one machine flake, and the gate lock serializes the heavy jobs anyway; the hosted stages (spec, plan, review) run side by side.
    - A batch can run on **autopilot**: the Game Designer decides each of its stops in the owner's place, so the batch goes from its specs to its release with no stop (27 Nov 2026, `docs/commands/pipeline.md` « The autopilot »).
      The owner: « It would be nice if the batch workflow would support automatic managed by a GameDesigner, this way all decision would be taken automaticaly and the whole batch would be done automaticaly from A to Z ».
      His choices, asked before it was built: every kind of stop (a spec of questions and a bug's fix, the plan and the planner's questions, a review's question and a merge's clash of intent, a blocked stage and the batch gate's finding); switched on per batch (`/batch <topic> auto`, `/auto` and `/auto off` on its tracking issue), not for every batch nor the whole pipeline; a green gate releases with no last look; he still picks the members.
      - The decision is the command he would give (`/go`, `/redo <feedback>`, on a gate `/redo #<member>`), applied through the same state machine, so no new path reaches the release. It is posted on the issue as the Game Designer's, never his, reaches the next stages beside his words, and the version's pull request lists every one, to read after the fact.
      - The Game Designer runs on Opus (a decision weighs as much as a plan), on a hosted runner, with the same read-and-write-one-file tools as a spec. It hands a stop back to the owner when the answer would reintroduce a rejected idea or go against his words, change the save's shape or the pipeline, choose between very different costs that nothing written settles, or when its own decisions did not settle it.
      - A loop is cut by the script, with no model: a third decision at the same stop of an issue, or a thirteenth on one issue, hands it back (`MAX_PER_STOP`, `MAX_PER_ISSUE`). His own `/go`, `/redo` or `/stop` always wins: the label that says « deciding » goes at the issue's next move, and a decision that arrives after it is dropped.
      - What it costs: a wrong call lands in a version before he reads it; the hand-back rules and the list in the pull request are what hold it.
  This reverses the rejection below of leads the manager conversation does not show: GitHub becomes the one place to watch.
- A version is a game change; what no player sees lands with no version (21 Nov 2026).
  The owner, on whether tooling should keep taking a `vNN`: « No I don't agree vNN are for game changes only, invisible to players ». Before it, v158 to v160 were three versions of pipeline tooling titled « En coulisses ».
  The test is the fragments: no line for the player in any `changelog.md`, no version. Such a branch still lands as one pull request and one squash commit with its notes, so `git log` carries its decisions; it gets no changelog entry, no tag, no milestone.

## Rejected

- Feature leads as background sessions of their own (`claude --bg --agent`), 15 Nov 2026: they survive the manager closing, but their questions and permission prompts show in the agents view, not in the manager conversation, so there would still be two places to watch.
  Reversed on 20 Nov 2026 (issue #201) for stages run by GitHub Actions: their questions and stops are on the issue itself.
- Stacked pull requests for issues shipped together, 27 Nov 2026 (issue #282): the issues of a batch are mostly independent, a stack forces an order on them, every `/redo` on a lower one rebases the rest, and each pull request would squash as its own version. The one level of stacking that helps is kept: a draft pull request targets its feature branch, so its diff is its own work.
- Agent teams (experimental), 15 Nov 2026: a teammate cannot start its own workers, so the Opus lead would lose its Sonnet lanes; they suit peers that debate, not a manager with leads.
