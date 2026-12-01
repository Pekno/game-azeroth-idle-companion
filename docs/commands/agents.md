# The manager, the personas and the skills

Part of the commands' docs (docs/commands.md).

Feature work is done by the **GitHub pipeline** (`docs/commands/pipeline.md`): personas that hand an issue to each other, from its spec to its landing on `main`, with the owner approving the plan alone (a green QA lands it); a version is cut apart, on his command. This page holds what lives in `.claude/`: the personas' definitions, the manager's skill and the procedures every agent and every session shares.

Before it (15 to 20 Nov 2026) features were run from one conversation: a manager that started an Opus **feature lead** per feature, each with Sonnet workers in parallel lanes. It built v143 to v157; it was retired when the pipeline could carry a feature to its release (the owner, 2026-11-20: the manager « becomes a thin local dispatcher »), with the `feature-lead` and `lane-builder` agents and the `lanes` skill. The lead's own notes are no longer in the repository (28 Nov 2026): what they taught is in the skills and under « Lessons » below. The manual way (one session per feature, CLAUDE.md's « Starting work ») stays valid, and is still how an import, a bake or a change to the pipeline itself is done.

## Who does what

| Who | What | Model | Defined in |
|---|---|---|---|
| The manager | The conversation the owner talks to, after `/manager`: the board, what waits for him, his answers posted on the issues, the pause, a blocked stage, tickets. Builds nothing, starts no agent. | The session's own | `.claude/skills/manager/SKILL.md` |
| Game Designer | A feature's spec: the rule, what Classic does, an ASCII mock of every window changed, the questions with a recommendation each. On an issue's autopilot, each stop decided in the owner's place, or handed back to him (`docs/commands/pipeline.md`, « The autopilot »). | Sonnet; Opus to decide | `.claude/agents/game-designer.md` |
| Planner | The plan a builder follows one step at a time. | Opus | `.claude/agents/planner.md` |
| Builder | One step of the plan per run, in the issue's worktree, on a hosted runner. | Sonnet | `.claude/agents/builder.md` |
| Reviewer | The diff against a checklist of the repo's rules. | Haiku | `.claude/agents/reviewer.md` |
| QA | A bug's repro and proposed fix; after the gates, their output and the screenshots against the spec. | Sonnet | `.claude/agents/qa.md` |
| Merger | A rebase stopped on a conflict, in QA's gates or the landing: resolves it keeping both sides' intent, or asks the owner. Started by a script, no stage of its own (`docs/commands/pipeline.md`, « The merge agent »). | Sonnet | `.claude/agents/merger.md` |
| Release editor | A cut's French changelog entry and its English title, from every folded fragment. Started by the « Cut a version » workflow, no stage of its own. | Sonnet | `.claude/agents/release-editor.md` |
| Researcher | One question about the code, the dump or the client's export, read-only: a session's or the manager's helper, no stage of the pipeline. | Sonnet | `.claude/agents/researcher.md` |
| The advisors | Before a plan and before an autopilot decision, an opinion each through one lens (stance, pros, cons, risks), and one answer to the others when they disagree; the planner or the Game Designer weighs them and decides. The UX/UI designer, Classic & balance, GitHub & runners, efficiency & performance, the game loop; a script picks up to three by the question (`docs/commands/pipeline.md`, « The advisors »). | Sonnet | `.claude/agents/advisor-<id>.md` |
| Spiker | One question of fact answered by building the least that answers it, on a throwaway branch `spike/<issue>-<k>`, with screenshots, numbers or tests, for the planner, the Game Designer or the owner who asked (`docs/commands/pipeline.md`, « Spikes »). Started by a script on a runner, time-boxed. | Sonnet | `.claude/agents/spiker.md` |

An issue labelled `model: fable` gets its spec and its plan from Claude Fable. No persona starts another agent, and none touches GitHub: scripts stand on both sides of each (`docs/commands/pipeline.md`).

## The skills

A skill is a procedure an agent loads when the task calls for it (`.claude/skills/<name>/SKILL.md`). `/manager` is the only one the owner starts by hand.

| Skill | For | Used by |
|---|---|---|
| `manager` | The manager's whole procedure. | The owner (`/manager`) |
| `issues` | The label flow, the body of a bug, a task or a question, permalinks, recording an answer, the audit. | the manager, sessions |
| `balance-ab` | Before and after on matching bases, real durations, the noise, tracing a move, the `## Measured` table. | the builder, sessions |
| `gate` | The gate lock, a red gate, what is never skipped without asking. | the manager, sessions |
| `catch-up` | Rebasing on a moved `main`, the usual conflicts, re-recording fixtures. | sessions, a landing or a cut that stopped on a rebase |
| `client-asset` | A picture from the client's export: find, preview, map in `ui-spec.ts`, pixelize. | sessions |
| `bake` | A new sheet from the client's models. | sessions |
| `spell-fx` | A spell's effect recreated from the client's own spell models: `npm run fx:reference`, the workshop, authoring in `../pixelfx`, wiring by a family or school rule, the owner looking. | sessions |
| `ui-review` | Playing a spec and reading the screenshots at both widths; the owner's bar for a window. | QA, the builder, sessions |
| `land` | A finished branch on `main` with no version: the checks, the level, a fragment collision, the import lock, the moved-main rule, `--gated`, a landing that stopped. | sessions, the manager when a landing stopped |
| `release` | The cut: when to cut, the three stages, the French entry and English title, the full balance report, a failed cut's resume, a landing during a cut. | a session, the manager when the cut workflow stopped |
| `windows-shell` | Which shell runs what on the owner's PC, and what Git Bash and PowerShell 5.1 mangle: scripts, slash commands, CRLF files, junctions, relative paths. | sessions on the PC |
| `skill-authoring` | How a skill or a persona's definition is written: the description, the body's shape, where a lesson goes, what a new skill is listed in. | sessions |

`tests/unit/workflow.test.ts` (« the agents and the skills ») checks that each file names itself, that the planner is Opus, the reviewer Haiku and everyone else Sonnet, that no agent may start another, that every skill an agent preloads exists, and the shape of every skill below.

### How a skill is written

Every skill an agent may pick has the same shape (the `skill-authoring` skill holds the rules and their reasons; the manager, a role the owner starts by hand, is left out):

- **Its description** says what it does, when to use it, and ends on what it is **not for**, naming the neighbouring skill that owns that job: two skills that could answer one request each say where they stop. At most 1,024 characters.
- **One `## Gotchas` section**: each line the symptom as it is met, then its cause, then the remedy. A trap a session loses time to goes there, not in a session's memory, which no agent reads.
- **A `## Check` section**: what the agent runs itself at the end and what a pass looks like; what only a person can judge is written as « ask the owner to … and report … ».
- **A dated `## Version notes` section** for what goes stale (durations, sizes, ports), kept out of the steps.

The personas' definitions carry the same proof rule in three places (30 Nov 2026): the builder sees a new test fail once before counting it, the reviewer reads a test's assertions and not its name, and QA says what its proof is (one width, a throwaway spec) and what it could not see. The planner's spike names what each answer would change in the plan.

## What the agents don't get

An agent reads CLAUDE.md, its own definition, its brief and the skills it loads. It does **not** read a session's auto-memory. A lesson every agent needs therefore goes in a skill, in an agent's definition, in CLAUDE.md, or under « Lessons » below.

## Lessons

The first three groups come from the manager and its leads (retired, above); what each taught is carried by the tool or the skill named, and holds for the pipeline and for a session alike.

From the five sessions of 14–15 Nov 2026 (their own reports), each now carried by the tool or the skill named:

- **Gates failed on load, not on code.** Every session lost most of its time to `integrate` and e2e timeouts while others ran climbs and gates; three wrote their own « wait until quiet » poller. → The gate lock (`docs/commands/workflow.md`), `--workers`, the `gate` skill.
- **Nobody said that `main` moved.** Each session rebased late, once or twice, with conflicts and fixtures to re-record. → The manager announces every landing; the `catch-up` skill.
- **The balance « before » was improvised.** The committed full ref predates three versions of drift, and a brief quoted the climb at 7–9 min when it takes 1.5 to 4 h. → The `balance-ab` skill: both runs on matching bases, real durations.
- **Briefs carried errors** (a save field that wasn't needed, an option `integrate` didn't have, whether to release). → The lead checks its brief against the code and says what differs; the manager writes « check » where it is unsure; a lead never releases.
- **`Closes #n` doubled in the pull request** when the notes listed them too. → `prBody` prints each once (`stripCloses`).
- **Workers were right about most things and wrong about some** (a mechanic « already played », a ramp « that doesn't exist », a rule applied to more cases than asked, a gap between two lanes). → The `lane-builder` report cites `file:line`; the lead verifies; the `lanes` skill lists what to check.
- **The balance A/B found what no test did** (conjured stones sold as junk: −15 % warlock XP; a climb seed soft-locked by an old bug). → Measure before integrating, per seed.
- **Shell slips wrote outside the worktree** (a relative path resolved against the main checkout, junctions made from the Bash tool). → Absolute paths, junctions from PowerShell only (the lead's file, the `release` skill).

From the first manager wave (15 Nov 2026):

- **A bug reported from a run may come from that branch's old code.** #162 (integrate's refs comparison crashing) was already fixed on `main` since v139: the crashes came from branches on an older base, because `integrate` loads its own code before it rebases the work branch. → Before fixing a tooling bug, reproduce it on current `main` with the run's saved output (`local/workflow/<name>-<sha7>.json`); `integrate` now says when its rebase changed its own code.
- **A long branch catching up several versions conflicts once per commit.** → Squash it onto its base before the rebase, then grep `main`'s diff for mechanisms it built in parallel and keep one (the `catch-up` skill).

From the second manager wave (15-16 Nov 2026, quest-items and aide-hint):

- **The gate lock doesn't cover an ad-hoc `vitest`.** A full unit run started beside another job's climb timed out on the determinism, replay and perf tests (4 to 5 of them), which all pass alone. → While another heavy job holds the lock, run only the test files your change touches (`npx vitest run <file>`); the full suite runs inside `integrate`, which waits for the lock (the `gate` skill).
- **Recreating a worktree emptied its fragment.** `worktree:new` wrote an empty `release/next/<name>/changelog.md` over the one the base branch held, so resuming a feature after `worktree:remove` showed the player's lines as an unstaged deletion (#173). It now keeps a fragment that is there and says « kept ». → When you resume a feature in a new worktree, read `git status` and the fragment (`release/next/<name>/changelog.md` and `notes.md`) before writing more, and never commit a fragment's deletion you didn't make.

From the pipeline's first issue (#114, 20-21 Nov 2026):

- **A run started by hand is not the run the chain starts.** The planner passed when dispatched by hand and was refused when the router started it (the actor is then the `github-actions` bot). → Try a stage through the stage before it (`docs/commands/pipeline.md`, « Trying a change »).
- **GitHub's schedule is no clock.** The five-minute poll fired twice in eleven hours. → The PC's own watcher (`npm run pipeline -- watch`, then `pc`) read the thumbs up meanwhile; both went with the PC's runner (#46, 28 Nov 2026). The scheduled `pipeline-poll.yml` is the poll again (it runs on a hosted runner, free on a public repository), a `/go` comment is the instant way, and `gh workflow run pipeline-poll.yml` the button.
- **A runner that dies leaves the issue « running ».** On #192 the listener lost its connection, GitHub ended the release's run, and nothing moved the issue: a `/go` was answered « wait for it ». → `stuck` blocks it (every poll run); a hosted job is one machine for one run, so there is no listener left to hang.
- **A thumbs up lands where the eye is,** on the last comment, not on the hand-off above it. → The poll reads every comment under the hand-off.
- **Two agents with two sources disagree forever.** The plan named a fragment folder, the pipeline another, and the builder and the reviewer each followed one for two rounds. → One source for a name (the pipeline), said in the planner, the brief and the reviewer; a fix round declined twice is the owner's.
- **A reviewer that reads the whole diff again each round finds one new thing each time.** On #181 (21 Nov 2026) every review raised a new point (a docs line, a `Closes` line's place), dropped an earlier real bug, and pushed the builder to flip a rule the owner never set; the issue blocked at two rounds twice. → A re-review checks the fix and the earlier findings only, notes don't block, a call of the owner's is a `question` that stops the loop, and the ceiling is ten rounds (`docs/commands/pipeline.md`, « The review loop converges »).
- **PowerShell drops an empty argument,** and Git Bash rewrites a leading slash. → A stage's inputs go through the environment, every comment through a file.
- **A guard that parses a tool's output needs that output whole** (a trimmed `git status` lost its first column and stopped the first release). → Parse by pattern, not by column.

From the feature leads' own notes (15-17 Nov 2026), kept when their memory folder left the repository (28 Nov 2026); the rest of them went into the `balance-ab`, `catch-up`, `ui-review`, `bake` and `spell-fx` skills:

- **An issue is written from what the sim does, not from the data.** #164 called three ordinary weapons and a quest starter « quest items ». → For a loot, bag or item-count bug, read the dump's rows first (`item_template`, `creature_loot_template` in `local/cmangos/*.sql.gz`) and say in the plan what each item is.
- **A boss's `left` entries are the checklist.** Each boss of `tools/import-cmangos/bosses/*.json` lists what its script does that the import refused, with spell ids and reasons. → Print them before any encounter work; `local/client/DungeonEncounter.csv` has the encounters' names and order.
- **A rule that adds a cast or a wait per step can make the hero slower than doing nothing.** #55's road shifts, built « at each walk », cost a druid 7.1 s a step against 5.7 s on foot. → Write the per-step seconds before and after in the plan, and recommend the player's judgement (« only when it pays »).
- **Edit scripts fail quietly on this checkout's files.** They are CRLF in the working copy, a heredoc through the Bash tool loses its backslashes, and `sed -i` rewrites a file as LF. → Write the script with the Write tool, normalise the line endings, require exactly one match; keep `sed -i` for one-line edits.
- **A tooling change whose effect is on other branches' integrations** can be shown on a throwaway `feat/<x>-probe` with a comment-only edit of a sim file, integrated from the probe's own worktree; such a change is also a null A/B (no metric may move).
- **A landing blocked after its pull request merged is not a failed one.** The merge could stop after it (the main checkout had uncommitted changes and could not fast-forward, #43, then `release --land`; `land --merge` has the same rule). The land stage reads the outcome from GitHub: a rerun that finds the pull request merged goes straight to the clean-up. → `/go` it; never open a second pull request.
