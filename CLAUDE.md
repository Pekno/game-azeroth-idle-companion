# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.
It holds the rules most tasks need; each layer's detail is a folder of topic pages in `docs/` (an index and its folder): read the page of the topic you touch, and update it when you change that topic.

| File | What it holds |
|---|---|
| `docs/game.md` + `docs/game/` | The features, one by one (creation, zones, outings, loot, reputation, the endgame, the guild, the absence) |
| `docs/commands.md` + `docs/commands/` | What each npm script does in full: every unit test file and e2e step, the balance script's blocks and flags, the importer's and pixelizer's options |
| `docs/sim.md` + `docs/sim/` | The simulation (`src/sim`): `Game`, zones, the road and the Town, travel, gear, loot and reputation, durability, the genre's numbers, the guild, dungeons, the endgame, the offline catch-up |
| `docs/content.md` + `docs/content/` | The world (CMaNGOS) and the client's pictures: the base, the world and its validation, the importer, the drawn art, the pixelizer and `ui-spec.ts` |
| `docs/save.md` + `docs/save/` | The save: every field added to v4, the outing in the save, one tab at a time |
| `docs/ui.md` + `docs/ui/` | The UI and rendering: the screen, the canvases, the scenes, the fights, every window on the client's frames |
| `docs/dashboard.md` + `docs/dashboard/` | The local dashboard (`npm run dashboard`) and the balance report as data: its measures, units and blocks, the snapshots and refs, the API |
| `docs/design.md` + `docs/design/` | The vision and target design, the decisions and the ideas rejected with their reasons, the balance references, the roadmap and history, the data sources and rights |

## Project

"Azeroth Idle Companion" is an idle MMO prototype of WoW Classic, and of nothing else: Classic's world (zones, monsters, loot, quests, dungeons and raids, imported from the CMaNGOS classic-db dump) in the game client's own pictures.
The player creates a hero, who quests solo in a zone, gets invited into groups, queues for dungeons with random teammates, builds a guild from the good ones and, at 60, farms the Dungeon Set, the zones' factions, the rares, the mounts and the weekly raid;
while the player is away, up to 8 h are caught up (the zone, and in random dungeons the share of their own play they spend there, a quarter for a new player).

- **Engine:** modeled on Poke'Catch, a vanilla-JS idle web game (an idle game's pace, the offline catch-up, the juice).
- **Content:** WoW's alone: one world (Classic's, imported, committed) and one look (the client's, pixelized, kept in a private store and fetched), with nothing to swap them for.
  No invented zones, items or pictures; a missing table or picture is an error, never a stand-in.
- **Stack:** a **Vite + TypeScript** app (v5).
  The v4 prototype stays in `prototype/index.html`, untouched and playable, as a historical reference only (it has its own invented zones and pixel art): don't add features there, and don't bring anything back from it.
- **Languages:** the game plays in **French** (the default) and in **English** (issue #23, `docs/content/languages.md`). The code writes every text a player reads in French inside `tr` (`src/i18n/index.ts`), its English goes in `src/i18n/en.json` in the same change (`npm run i18n` lists what is missing, a unit test fails on it), and a shown text is never compared or used as an id.
  The release notes stay in French alone: `src/ui/changelog.ts` and the fragments' `changelog.md`.
  Everything else is **English**: code, comments, docs, commit messages, PR titles and descriptions, the fragments' `notes.md`, issues (the owner, 2026-11-13).
  Classic's own names (zones, monsters, items, quests, spells, the innkeepers' food and drink) are English in `world.json`, in the docs and in the code, and laid over in French at boot (`src/content/names/fr.json`, `npm run names`): where the code tells things apart by name it reads `enOf(d)`, never `d.name`.
  Code, comments and repo docs are in English.

## Design docs live in `docs/design/`

The design, the decisions and their reasons, the balance references and the roadmap are in the repo: `docs/design.md` is the index of `docs/design/`, and each topic's own page in `docs/` holds what that topic does and why.
A session works with the repo alone.

| Page | Read it when |
|---|---|
| `docs/design/vision.md` | Adding a feature: the target design (zones, dungeons and raids tiers, the finder, loot ethics, the guild, extensions) |
| `docs/design/decisions.md` | Before proposing a mechanic: the index of `docs/design/decisions/<topic>.md`, every decision and every idea rejected, with its reason, by topic |
| `docs/design/balance.md` | Touching balance: the references (what the numbers are measured against, which ref to read) |
| `docs/design/architecture.md` | Restructuring the code: the layers, the seeded simulation, the content and the pictures, the import, Supabase |
| `docs/design/pokecatch.md` | Working on effects and « juice », the offline catch-up or Supabase: what is taken from Poke'Catch, the backlog of effects not yet ported |
| `docs/design/data-and-rights.md` | Data sources (CMaNGOS classic-db), the client's pictures, why there is one world and one look |
| `docs/design/roadmap.md` | Choosing what to do next: what is done by theme, and how to list what is open (only on GitHub: `gh issue list --label decision`, `decided`, `task`, `bug`; a session builds only `task` and `bug`) |
| `docs/design/history.md` | Wondering when something arrived: the versions v1 to v124 in one line each, and the known limits |
| `docs/design/audits.md` | Looking for what is weak in the game loop and the endgame: the two audits' findings, each with its status (fixed, open, superseded) |

- **What is truth:** the docs are the source of truth for **intent and decisions**.
  The code (`src/`, numbers in `src/sim/config.ts`, assembled from `src/sim/config/<key>.ts`) is the source of truth for **what is implemented**.
  When they disagree, say so; don't silently pick one.
- **When you change gameplay, balance constants, UI structure or the save format,** update the topic's page in `docs/` in the same branch (the rule and its why), and write what was decided in the fragment's `notes.md` (below).
- **Decisions and rejected ideas:** one is recorded in `docs/design/decisions/<topic>.md`, under its topic (not appended at the end of a list), and in the fragment's `notes.md`, which becomes the pull request's description.
  An open question is a GitHub issue (label `decision`) and nothing else: no page of `docs/` lists open questions, so none goes stale.
  Once the owner answers, its rule goes under `## Decided` on its topic's page.
- **Don't reintroduce rejected ideas** without flagging it. The full list is in `docs/design/decisions.md`; the first ones:
  - starting with 5 characters;
  - premade groups in the finder;
  - a full-screen "En recherche…" view;
  - two characters leveling in zone from the start.
- **The design notes** that lived in the owner's Obsidian vault until v124 were ported into `docs/` and deleted on 2026-11-13: nothing outside the repo is needed or to be kept in sync.


## The world and the client's pictures

The world is committed JSON; the client's pictures (a JSON, the UI atlas, the baked sheets, the maps) are files of a private store, fetched into their paths and never tracked here (« The pictures' store » below). Both are loaded at boot; there is no other content to fall back on. Detail: `docs/content/overview.md`.

- **The world:** `src/content/world.json` (≈ 14 MB, minified), written by `npm run import:cmangos -- build` from the CMaNGOS dump (GPL v3), the committed config `tools/import-cmangos/config.json`, the routes authored by hand in the workshop (`tools/import-cmangos/routes.json`) and the committed boss spell lists `tools/import-cmangos/bosses/*.json` (what each boss casts and when, transcribed from CMaNGOS's public boss scripts for the bosses the dump has no timers for; the importer checks every id and name against the dump).
- **The client's pictures:** `src/assets/client.json` (≈ 4 MB) and the UI's atlas `src/assets/ui-atlas.png` (one committed page, ≈ 21 MB: the frames, bar, controls and icons at the client's own resolution; client.json keeps the pixels only of what a scene canvas draws), written by `npm run client:pixelize` from what the owner exports out of his own game client with wow.export; `tools/lib/ui-spec.ts` says where each piece sits in the textures.
- **The baked sheets:** `src/assets/sheets/heroes/` (the 80 race × class × gender) and `src/assets/sheets/monsters/<displayId>.png` (every creature display the world wears and the druid forms, ≈ 2,250, ≈ 21 MB), `steeds/` (the races' mounts and the flight masters' flyers), `objects/` (the road chest, the client's TreasureChest01), `nodes/<displayId>.png` (the zones' mining veins and herb bushes, the client's TradeskillNodes models, 38, one `stand` row), `npcs/<role>.<race>.<g>.png` (the Town's people, the quest giver and the escortee: one per role × race × gender, 216) `riders/<hero>.<displayId>.png` (each hero on them) and `town/<style>.<piece>.png` (the Town's buildings, props, anvil and shop signs, 31 per style, 8 styles, with their sizes and marks in `sheets/town.json`), `flora/<set>.png` (one atlas a set of the zones' trees, bushes, rocks and grass and of the dungeons' and raids' props, the client's doodads each at several angles and sizes, with an indoor instance's wall and floor tiles, their rects in `sheets/flora.json`), `glues/<scene>.png` (the login's Dark Portal and the character select's race scenes, the client's glue M2s at 504×216, the scene drawing the middle of them, with their marks in `sheets/glues.json`), indexed PNGs baked from the client's 3D models (`npm run bake:export`, `bake:models`): the hero, the party, every creature fought, the druid's forms, the mounts, the flyers, the road chest, the resource nodes and the world's people are drawn from them, loaded per scene.
  A sheet the game asks for and doesn't have is an error too, with two exceptions: a hero or mate of a pair Classic lacks is painted (an old save's), and a creature or a rider whose sheet is still loading is skipped that frame.
  An import that changes the world's displays needs a bake after it (`sheets.test.ts` checks the files against the world).
- **The dungeon maps:** `src/assets/dungeon-maps/<uiMap>.webp`, the instances' real floor pictures, not pixelized, placed with retail's UiMap tables (`npm run dungeon-maps -- export` writes the gitignored `local/client/dungeon-maps/maps.json` the importer reads; `-- webp` writes the floors the world's routes use, after an import).
- **The walk grids:** `src/assets/walk-grids.bin.gz` (≈ 1 MiB), one walkable grid of 4.17-yard cells for each zone, cut out of the client's terrain by `npm run walk-grids` (`docs/content/walk-grids.md`), loaded at boot beside the world and handed to the sim in the content (`buildContent(BASE, world, walkGrids)`): the hero's walks follow paths over it (`src/sim/zone/path.ts`); a content with none walks straight lines.
- **What the code brings itself:** `src/content/base.json` (the classes, races, sides, names, the other guilds, barks, traits, the procedural items' bases) and `src/assets/drawn.ts` (what the client has no picture for: the dungeon themes, the dimmed icons' bases).
- **The raw inputs stay in the gitignored `local/`:** `local/cmangos/` (the dump), `local/client/` (the wow.export, with the client's tables as CSV: `Item.csv`, `ManifestInterfaceData.csv`…) and `local/import/` (the importer's diagnostics).
  Of the outputs, only `world.json` is committed; `client.json`, the UI atlas `src/assets/ui-atlas.png`, the zone maps' native PNGs (`src/assets/zone-maps/`, ≈ 54 MB), the dungeon maps, the walk grids and the sheets go to the pictures' store (wow.export's glTF stay in `local/client/`).
- **The pictures' store** (`docs/commands/assets.md`): a private git repository, `assets-azeroth-idle-companion`; this one commits only `assets.lock.json`, which names the store's commit and the pictures' git tree id.
  `npm run assets:fetch` puts them in their paths (it runs by itself before `dev`, `check`, `test` and `e2e`, in a new worktree and in the gates); after a `client:pixelize`, a bake, `dungeon-maps -- webp` or `walk-grids -- build`, `npm run assets:push` sends them and rewrites the lock, which is committed with the change.
  Never `git add` a managed path (`src/assets/client.json`, `ui-atlas.png`, `sheets/`, `zone-maps/`, `dungeon-maps/`, `walk-grids.bin.gz`, `tools/dungeon-maps/overrides/`): a unit test fails if one is tracked.
- **Regenerate them only when their inputs change** (each regeneration of the world adds ≈ 14 MB of git history; the pictures' weight goes to the store).
  An import that changes the items or the UI's pictures needs `npm run client:pixelize` after it (client.json and `ui-atlas.png` hold an icon per world item id).
  Then run `npm run check && npm test`: the content and asset tests check every id and picture the game asks for.

## Starting work

The procedure of a session that knows nothing yet:

1. **Work comes from a GitHub issue** of `Pekno/game-azeroth-idle-companion`. Labels, in the order an issue moves through them: `decision` needs the owner's call before any work (he answers on the issue, by number); `decided` means he answered, but more questions may still be asked there (not yet ready to build); `task` is ready to implement, what a session starts from (a `decided` issue becomes one when the owner says so, and loses `decided`: an issue carries one of the three; it closes when its branch lands on `main` and takes its version's milestone at the cut); `bug` is a bug; `model: fable` asks for the plan to be made with Claude Fable (2026-11-13, 2026-11-14).
   Read it with `gh issue view <n> --comments`; start only a `task` or a `bug`, never a `decision` or a `decided` issue (a question left on a `decided` one goes on the issue, relabelled `decision`).
   Once he answers (« **Decided (the owner, …)** » on the issue), the issue is labelled `decided` (or `task` when he says it is ready) instead of `decision`, and its rule is recorded under `## Decided` of its topic's page in `docs/design/decisions/` at once, not when it is built: `npm run decisions:audit` lists what lags (`--fix` sets the labels).
   A session that leaves a question for the owner, or finds a bug it doesn't fix, opens an issue for it (and cites it under `## Open` in its `notes.md`).
2. **See what the other sessions hold:** `git fetch`, `git worktree list`, `git status`.
   Never commit on `main` (the `vX.Y.Z: pin the … ref` commits after a cut are the one exception).
3. **One feature = one branch** `feat/<topic>` off an up-to-date `main` (`git branch feat/<topic> origin/main` if it doesn't exist; the main checkout may stay on `main`), named after the feature, not the issue number.
4. **Your work = a worktree off it:** `npm run worktree:new -- <name> --base feat/<topic>`; work only inside `..\<checkout>-<name>` (`<checkout>`: the main checkout's folder name) and stay in your lane's files (`.claude/settings.local.json` is copied there from the main checkout).
5. **Before finishing:** the topic's docs page, the fragment (`release/next/<name>/changelog.md` and `notes.md`, with its `Closes #n` lines once, under `## Summary`: the landing prints each once at the end of the pull request), a commit;
   then `npm run integrate -- <name> --into feat/<topic>` (`--plan` first to see what it will replay), then `npm run worktree:remove -- <name>`.
6. **When the feature is finished:** `npm run land -- feat/<topic> --title "<English title>"` (the `land` skill): it goes to `main` as one squash commit with no version, and its fragment stays in `release/next/` for the next cut.
   Several branches can be in flight at once: the landing refuses a branch that does not contain `origin/main`, and catches up by itself with a `main` that gained game code while CI ran.
   Catching up: `git fetch`, then `git rebase origin/main` on `feat/<topic>` (or `git fetch . origin/main:feat/<topic>` while it has no commit of its own), then `npm run integrate` rebases each work branch on it.
   A version is cut apart, on the owner's command: `npm run release` (« Versions and deploys »).

## The manager, the agents and the skills

Feature work runs on GitHub, as a pipeline of personas (`docs/commands/pipeline.md`, issue #201, the owner, 2026-11-20): an issue is refined (the game designer for a feature, QA for a bug), planned (the planner, Opus), built one plan step per run (the builder), reviewed (the reviewer, Haiku), tested (the gates with no model, then QA) and landed on `main` with no version, each stage handing the next a marked comment on the issue. The owner then cuts a version from what landed (« Versions and deploys »).

- **The owner approves the plan, and nothing else** (2026-11-27), with `/go`, `/redo <feedback>` or `/stop` in a comment, or a thumbs up: a feature's spec goes on to its plan (the planner takes the spec's recommendations and lists them), and a green QA lands the branch. A bug stops once, after its refine (its plan). A blocked stage or a question still waits for him.
- The state is one `pipe:*` label on the issue (`npm run pipeline -- board`); `vars.PIPELINE_WIP` caps how many issues are in flight and `vars.PIPELINE_ENABLED` pauses everything.
- **Each issue lands on its own** (the owner, 2026-12-01: « All batch are done »): one pull request that closes the issue, its own gate, and no batch; `/batch` is answered as retired. A rebase that stops on a conflict goes to the merge agent (`.claude/agents/merger.md`).
- **An issue can run on autopilot** (`/auto` on it, the label `autopilot`, 2026-11-27, per issue since 2026-12-01): the Game Designer decides each of its stops in the owner's place (his `/go`, `/redo` or `/stop` still wins), hands back what it may not decide, and the landing's pull request lists every decision.
- **A version is cut by the owner's command**, with the workflow « Cut a version » (`gh workflow run pipeline-cut.yml`, `docs/commands/pipeline.md`, « The cut »), or by hand with `npm run release`.
- Every stage runs on a GitHub-hosted runner (`ubuntu-latest`; the repository is public, so the minutes are free; issue #46, the owner, 2026-11-28: « There won't be any runner on PC now, everything will be on github »): the text-only ones (`pipeline-hosted.yml`) and the build, the gates, QA and the landing (`pipeline-runner.yml`), and the cut (`pipeline-cut.yml`). A job starts from a fresh clone: the stages restore the work and feature branches from `origin`, the base runs and the durations come back from an Actions cache of `local/workflow/`, the pictures from the private store, and the pull request's push and merge of a landing and of a cut run as the owner's `PIPELINE_TOKEN` secret (`docs/commands/pipeline.md`). A gate's long parts (the unit tests and the e2e in shards, the balance blocks) each run on a runner of their own, in parallel (`pipeline-gate.yml`, `tools/workflow/fanout.ts`). The thumbs-up poll is the scheduled `pipeline-poll.yml`.
- A persona has no way to GitHub and starts no agent: scripts write its brief and post what it wrote (`tools/pipeline/`, the definitions in `.claude/agents/`).
- **Advisors** weigh in before a plan and before every autopilot decision (2026-11-29): up to three specialists, picked by a script from the question (the UX/UI designer, Classic & balance, GitHub & runners, efficiency & performance, the game loop), each write one opinion, answer each other once when they disagree, and the planner or the Game Designer decides, saying in an `## Advisors` section which it followed (`docs/commands/pipeline.md`, « The advisors »).
- **Spikes** answer a question of fact by building before it decides (2026-11-29): the planner (`## Spike`), the autopilot (`DECISION: spike`) or the owner (`/spike <question>`) asks, a spiker builds the least that answers on a throwaway branch `spike/<issue>-<k>`, the report and its screenshots land on the issue, and the branch is deleted once the issue moves on, never merged (`docs/commands/pipeline.md`, « Spikes »; the screenshots are the one exception to `docs/design/data-and-rights.md`). A spec that changes a window gets a **mock** before its plan: the window drawn by the game, before and after, at 1152 and 1512 wide, beside the spec's ASCII.
- `/manager` turns a session into the pipeline's local desk (`docs/commands/agents.md`): the board, what waits for the owner, his answers posted on the issues, the pause, a blocked stage. It builds nothing and starts no agent.
- A session still works the manual way (« Starting work » above) for what the pipeline doesn't do: an import, a bake, a heavy balance block, a change to the pipeline itself.
- The repeated procedures are skills in `.claude/skills/`: `issues`, `balance-ab`, `gate`, `catch-up`, `client-asset`, `bake`, `spell-fx`, `ui-review`, `land`, `release`, `windows-shell`, `skill-authoring`, and `manager` itself.
- An agent reads this file, its definition, its brief and its skills, not a session's auto-memory: a lesson every agent needs goes in a skill, an agent's definition or `docs/commands/agents.md`.
- **One heavy job at a time on the machine:** `integrate`'s gates, `land`'s gate, `release --finish`'s gate and a balance run take the gate lock (`tools/workflow/lock.ts`, a file in the shared `local/workflow/`) and wait their turn, saying who holds it; `--no-lock` runs anyway. A red gate is rerun alone before it is blamed on the change (the `gate` skill).

## Commands

| Command | Use |
|---|---|
| `npm run dev` | Dev server on :5173. The prototype is served at `/prototype/`, the sprite workshop at `/workshop.html` (in English, in tabs: Characters, Assets, Zones, Scenes; with, in dev only, its Bake tab and bake buttons: edit a hero's look, find a creature of the game, re-export or re-bake a sheet, through `tools/bake-models/api.ts`; and its Hands tab: each race × gender's casting hand point, through `tools/hand-points/api.ts`) |
| `npm run check` | `tsc` on everything, then `tsconfig.sim.json`: `sim/`, `content/`, the save migrations and `save/sanitize/` must compile with **no DOM and no Node types** |
| `npm test` | Vitest (`tests/unit`, ≈ 2,600 tests on the real world and pictures, ≈ 60 s), from a cwd whose drive letter is upper case (`C:\…`: PowerShell after `Set-Location`) |
| `npm run e2e` | Playwright (`tests/e2e`): builds the one game, serves it on :4173 and plays it at ×4 and ×8; fails on any `pageerror`. The screenshots, in `test-results/screens/`, show the client's frames: look at them after a UI change |
| `npm run balance` | `node tools/balance.ts`: the headless balance report over many seeds (`-- --only zone:40,zone:44`, `--level N`, a flag per block), its seeds on worker threads (`--jobs`, the cores less one: a full run took ≈ 30 min with `--jobs 15` before v148 (2026-11-12); the `climb` block takes ≈ 7 min since v148); `--blocks`, `--json <file>` for a snapshot |
| `npm run balance:main` | Runs the `climb` and `routes` blocks once on `origin/main` (a throwaway worktree, under the gate lock) and keeps them as `local/workflow/main-vX.Y.Z@<sha10>-climb.json` and `…-routes.json`, named for the commit they measured (a legacy `main-vX.Y.Z-…` or `main-vNN-…` name has no commit and serves last): the `before` of every branch cut from that commit, which `integrate` and `land` compare with first, the nearest older one with a warning (the workshop's « Simulate » shows the routes beside its own runs); `-- --compare <after.json>` for a run made by hand, `-- --prune` keeps the two newest. A landing whose scope held the climb or the routes starts it |
| `npm run dashboard` | **Local only** (its own Vite config, never built or deployed): the dashboard on `localhost:5180` runs the balance report, the unit tests, the check, the e2e and sandbox simulations, keeps every run in `local/dashboard/`, compares runs (CONFIG diff, metrics beyond the seeds' noise) and pins references to the committed `balance/refs/` |
| `npm run import:cmangos` | `inspect` the dump in `local/cmangos/`, or `build` the world and its diagnostics in `local/import/` |
| `npm run assets:fetch` | The client's pictures this checkout's `assets.lock.json` names, from the private store into their paths (`-- --from <folder>`, `--quiet`); `assets:push` sends the ones on disk and rewrites the lock, `assets:status` says what differs (`docs/commands/assets.md`) |
| `npm run names` | `-- fetch`: the French names' sources (the client's frFR tables from Blizzard's CDN, AzerothCore's and MangosZero's SQL) into `local/locales/`; `-- build`: `src/content/names/fr.json`, to run after an import (`docs/content/languages.md`) |
| `npm run i18n` | The English table `src/i18n/en.json` against the French texts the code writes: missing, stale, broken; `-- missing [files]`, `-- merge <file>` |
| `npm run client:pixelize` | Builds `src/assets/client.json` from the wow.export in `local/client/`; writes nothing unless the result passes `clientErrors`. `-- --atlas-out` moves the UI atlas (default `src/assets/ui-atlas.png`) |
| `npm run dungeon-maps` | `-- export [--retail] [--force] [--only 36,230]`: retail's UiMap rows (Blizzard's CDN, once), the Classic client's floor tiles and the instances' WMO groups into `local/client/dungeon-maps/` (the importer's input); `-- webp`: the floors the world uses into `src/assets/dungeon-maps/` (`docs/commands/import-and-pixelize.md`) |
| `npm run walk-grids` | `-- export [--dry-run]`: the client's terrain tiles the zones cover into `local/client/terrain/`; `-- build [--only zone:12] [--slope 60] [--out f]`: each zone's walkable grid (slope limit, water, the dump's lifts, `tools/walk-grids/links.json`, islands joined) into `src/assets/walk-grids.bin.gz` and the report `local/import/walk-grids.json` (`docs/content/walk-grids.md`) |
| `npm run bake:models` | **Local only:** bakes the client's 3D models (glTF from wow.export in `local/client/`) into the sheets the game draws, committed in `src/assets/sheets/`, through three.js in headless Chromium and `pixelize()` (`--only`, `--heroes`, `--monsters`, `--nodes`, `--glues`, `--missing`; `--timing` with a kind flag or `--only`, never bare: it rewrites every entry) |
| `npm run bake:characters` | **Local only:** fills in the committed `tools/bake-models/heroes.json` (the 80 race × class × gender heroes to bake, each in its class's starting outfit), never overwriting an edited look |
| `npm run bake:export` | **Local only:** exports those heroes, every creature display the world wears and the zones' resource nodes (`--nodes`, into `local/client/objects/g<displayId>/`) from wow.export without a click, each into `local/client/heroes/<name>/` or `local/client/mobs/…/` (`--only a,b`, `--force`), then bakes them (the full run ≈ 1 h 50): wow.export runs from a clone of its repo on the NW.js SDK in the gitignored `local/wow.export/`, on its own profile, driven by a control script injected into its window |
| `npm run fx:sync` | Copies the pixelfx effects the game plays from a checkout of the pixelfx library (`../pixelfx`, or `PIXELFX=<path>`) into `src/render/pixelfx/`: effects are edited and checked there (its gallery, `node tools/check.mjs`), then synced; the result is committed |
| `npm run fx:reference` | **Local only:** `-- <class>` (`--only "A,B"`), `-- pet <npc:id>`: what the client plays for a class's spells, read from its tables and its own spell models (exported through the bake's wow.export when missing): every particle emitter, ribbon and spinning bone, in `local/client/spells/_ref/<class>/` (`reference.md`, `index.html`); `-- shoot <class> "<line>" --dist px --at ms,ms --port n` screenshots the workshop's spell effects. The `spell-fx` skill |
| `npm run build` | `check`, then `vite build` to `dist/` with relative paths (static hosting anywhere) |
| `npm run worktree:new` | `-- <name> [--base <branch>]`: a sibling worktree `..\<checkout>-<name>` on a new branch `work/<name>` (off `--base`, default the current branch, never `main`), with `local/` and `node_modules/` as junctions to the main checkout's, its own ports in `.worktree.json` and a copy of the main checkout's `.claude/settings.local.json` |
| `npm run worktree:remove` | `-- <name>`: unlinks the junctions, removes the worktree, deletes `work/<name>` once merged |
| `npm run integrate` | `-- <work/name> --into <feat/topic> [--full] [--e2e …] [--blocks …] [--workers n] [--no-lock] [--plan [--paths a,b]]`: rebase on the feature, check, all unit tests, then only the e2e specs and balance blocks the change touches (`tools/workflow/scope.ts`; the climb for any sim change that can move XP, gold, loot, fights or zone play, compared with the base run of the branch's merge-base), then fast-forward the feature |
| `npm run land` | `-- feat/<topic> --title "<English title>" [--level none\|fix\|minor] [--gated <sha>] [--e2e …] [--blocks …] [--workers n] [--no-lock] [--dry-run]`: a finished branch on `main` with no version: the checks, the scoped gate (check, all unit tests, the e2e specs and balance blocks the change touches), one pull request that closes its issue, CI, the land lock, a squash-merge. Its fragment stays in `release/next/` |
| `npm run release` | The cut, on the owner's command: `[-- --major [--launch]]`, `-- --finish --title "<English title>" [--push] [--skip-e2e] [--no-balance] [--workers n] [--no-lock]`, `-- --land`, `-- --unlock`, `--dry-run`: every fragment `main` holds becomes one version, one pull request `vX.Y.Z: <English title>` on a branch `release/vX.Y.Z`, with the full gate, squash-merged and tagged by the Action. One cut at a time |
| `npm run import:lock` | `-- take \| free [--force] \| status [--branch <b>] [--dry-run]`: one import in flight at a time (`refs/locks/import` of origin). A landing that changes `world.json` or `assets.lock.json` must hold it, and frees it once merged |
| `npm run decisions:audit` | `[-- --fix]`: the open issues the owner answered that are not labelled `decided`, still labelled `decision`, or recorded on no page of `docs/design/decisions/`; `--fix` sets the labels, the docs are written by hand; exits 1 while something lags |
| `npm run pipeline` | `-- board \| stuck \| poll \| adopt \| promote \| labels \| route \| brief … \| finish … \| done … [--dry-run]`: the GitHub pipeline's state machine applied with `gh` (`docs/commands/pipeline.md`): `board` prints who has the hand on each issue and what it cost; the rest are the workflows' own steps (`poll` reads the owner's thumbs up, from `pipeline-poll.yml`) |

What each test file covers is in `docs/commands/test.md`, each e2e step in `docs/commands/e2e.md`, every block of the balance report in `docs/commands/balance.md`, and the tools' options in the other pages of `docs/commands.md`.

- **Three levels of checking:**
  - while working, `npm run check` and the unit tests related to the change (`npx vitest run <file>`), nothing to build;
  - at `integrate`, and again at `land` (the same gate, on the branch against `origin/main`), check, all the unit tests (only the four files that guard docs, notes and fragments when every changed path is a doc, a note, a fragment or a ref: a few seconds), then only the e2e specs and light balance blocks the change touches (2-4 min; `--plan` says which before it runs), and the climb when the change can move the 1→60 pace (about 6 min more, compared with the base's run of the branch's merge-base, `npm run balance:main`, which the plan asks for when it is missing);
  - at the cut (`release --finish`), check, all the unit tests and the whole e2e, then the full balance report, heavy blocks included, as information.
  - After a UI change, play its spec (`npx playwright test <spec>`) and look at the screenshots.
- **Versions and deploys (landing and cutting, the owner, 2026-12-01: an issue no longer makes a version):**
  - A feature lives on a branch `feat/<topic>`; parallel work happens in worktrees off it (`npm run worktree:new -- <name>`: a sibling folder on `work/<name>`, with `local/` and `node_modules/` as junctions and its own e2e and dashboard ports in the gitignored `.worktree.json`).
  - **Two steps.** `npm run land` puts a finished branch on `main` with no version, and its issue closes with it. `npm run release` (the cut) folds what `main` holds into one version, on the owner's command.
  - A version is a semantic version `X.Y.Z` (the owner, 2026-11-28; `src/version.ts`). The old `vNN` is `v0.NN.0` (v176 is 0.176.0, its tag stays `v176`), so the count continues at `v0.177.0` and `v1.0.0` stays free for a real launch. A historical `vNN` below (« since v120 ») is such a version.
  - A branch never picks a version and never edits `src/ui/changelog.ts`: it writes **fragments** in `release/next/<name>/`. A landed fragment stays on `main` until a cut folds it; a worktree's own is named `<topic>-<name>` when `main` already holds `release/next/<name>`.
  - **The level** of a change is what its fragment's `changelog.md` says (`LEVELS` in `tools/pipeline/lib.ts` is the one place the tests are written; a spec and a plan state it as a `LEVEL:` line, `land --level` and the cut check it):
    - empty: **none**, no line a player reads (tooling, docs, a refactor);
    - lines under `## Corrections`: a **fix**, behaviour that was already intended (Z + 1);
    - lines under `## Changements`, or no heading: a **minor**, anything new or changed on purpose, a balance decision included (Y + 1, Z = 0);
    - a **major** (X + 1) only with `--major`, the owner's call; none before 1.0 (`--major` is refused on 0.x, `--major --launch` makes 1.0.0).
  - `changelog.md` holds the player's lines in French (`- ` items, optionally under `## Changements` / `## Corrections`; empty when players see nothing; no version in it).
  - Optional `notes.md` holds the branch's design notes for the pull request description (English, free Markdown, only under these headings, all optional): `## Summary` (what the branch changes, for a developer reading the PR: a few bullets), `## Decisions` (what was decided and why, with the owner's words quoted when they settle something), `## Rejected` (ideas turned down, and why), `## Open` (what is left for the owner to decide: each is or becomes a GitHub issue, cite `#n`), `## Measured` (numbers a reviewer needs: a balance block before and after, timings). There is no `vault/` folder any more.
  - `tests/unit/release-fragments.test.ts` checks them; nothing under `src/` reads them.
  - `npm run integrate -- work/<name> --into feat/<topic>` rebases the worktree's branch on the feature, then runs check, all the unit tests, the e2e specs and the light balance blocks the changed paths call for, the climb included (`tools/workflow/scope.ts`; the heavy blocks are listed as not run, never run by it) there, then fast-forwards the feature (`--plan` prints what it would run, `--full` runs the full e2e, `--e2e none` skips the e2e, only for a branch that cannot change the game, docs).
    A balance difference against the base's run or the committed refs is printed as information, never a failure.
    The worktree must be clean: commit the branch's fragment first (the untracked empty one counts as dirty).
  - `npm run land -- feat/<topic> --title "<English title>"` makes no commit: the branch goes up as it is.
    It refuses a branch that is not clean or does not contain `origin/main`, touches `src/ui/changelog.ts`, adds no fragment of its own, changes a fragment `main` holds, or changes `world.json` or `assets.lock.json` without the import lock; the title has no `vX.Y.Z:` and no accent.
    It runs the scoped gate (QA's, with `--gated <sha>` the pipeline's check only), opens one pull request whose body is its fragments' notes and `Closes #n`, waits for CI, takes the land lock, catches up with a `main` that gained game code meanwhile (and plays the gate again, without the balance blocks), squash-merges and fast-forwards the main checkout; no tag, no milestone.
    `npm run balance:main` follows a landing whose scope held the climb or the routes.
  - **One import in flight** (`npm run import:lock -- take`): an import rewrites `world.json` or the pictures' lock, which two branches cannot both change, and `world.json` is a binary file git cannot merge. An import or a bake is a session's work (the pipeline never hands one to a builder) and lands with `npm run land` like any branch; it lands first, and the features in flight catch up with it.
  - `npm run release` is the cut, from a clean checkout of `origin/main`, one at a time (a `release/v*` branch on origin is one in flight), three stages:
    - `[-- --major [--launch]]` takes the next version: the bump of the highest of the version tags (`vX.Y.Z`, or a legacy `vNN` as `v0.NN.0`) and the changelog's top, read from every fragment `main` holds. It makes the branch `release/vX.Y.Z` and folds the fragments into a draft entry on top of `src/ui/changelog.ts` titled `<<TITLE>>`, which the session rewrites for the player (a French title and French lines: what they'll see, not how the code changed); an English title is also due, for `--finish`. It refuses when no fragment has a line for the player: a version is a game change.
    - `-- --finish --title "<English title>" [--push]` runs the full gate (check, all the unit tests, the whole e2e) and the full balance report, heavy blocks included, as information (`local/workflow/full-vX.Y.Z.json`, compared with the previous version's), deletes only the fragments it folded, commits `vX.Y.Z: <English title>`; with `--push` it opens the pull request into `main` with the milestone `vX.Y.Z`, whose body carries `Carried: #a, #b`, never `Closes` (the landings closed their issues).
    - `-- --land` waits for CI, takes the land lock, catches up with a `main` that moved, squash-merges as one commit with the description as its body, waits for the tag (`.github/workflows/tag.yml` makes the annotated tag `vX.Y.Z`), then sets the milestone on each carried issue, comments « shipped in » there and closes the milestone. A stale version is a hard failure, not renumbered.
    - On a runner the workflow « Cut a version » (`pipeline-cut.yml`) does all three, with the release editor for the French entry and the English title. `--dry-run` prints every write instead.
  - Balance refs (`vX.Y.Z: pin the … ref`) are measured on `main` after a cut.
  - The top entry of the changelog is the game's version (the login, the Game Menu, the balance snapshots; package.json has none).
  - **A version is a game change (the owner, 2026-11-21: « versions are for game changes only »).** A landing with no line for the player (tooling, docs, a refactor nobody sees) is a landing like another and adds no version: the game's version, the login's notes and the deploys are untouched until a cut folds a fragment with a player line (its empty fragments go with it).
  - A deploy promotes a tag (Actions > Deploy to Netlify, version `vX.Y.Z`, or a legacy `vNN`); production makes the GitHub Release listing every version since the previous promotion.
  - The character select shows a returning player the notes they haven't read (`docs/ui/screen-and-boot.md`, `docs/commands/dashboard-build.md`).
- **Lanes:** four kinds of work, which seldom touch the same files.
  - The importer and the world: the only lane that regenerates `world.json`, `client.json` and the sheets (both JSON files are `binary` in `.gitattributes`: on a conflict take the target's file and regenerate at the end); one import in flight at a time (`npm run import:lock`), landed first.
  - The sim and balance.
  - The UI and rendering.
  - Tooling and tests.
- **After balance changes,** while working run `npm run balance -- --blocks <the blocks the change touches>` (`npm run integrate -- … --plan` names them) and compare with the latest ref that holds them (the full ref is `balance/refs/124-5656447-full.json`), from the terminal or the dashboard.
  The heavy blocks (not the climb, which `integrate` and `land` run) are measured by the cut's full report, as information; the new ref is for after the cut, on `main`, and a ref is pinned only when the owner says so.
  A new number of the report goes in its block as a metric (`docs/dashboard/report-blocks.md`).
- **Fonts** are the client's, in `client.json` (Friz Quadrata, Morpheus, Arial Narrow, Skurri): the game requests nothing outside its own files.
- **Imports use explicit `.ts` extensions** and only erasable TypeScript syntax (no enums, namespaces, parameter properties), so `node` runs the sim and `tools/` directly.

## Architecture

```
src/sim       pure, seeded simulation        src/render   pixel canvases (read-only on the sim)
src/content   base.json + world.json, checks src/ui       DOM HUD/windows, sends commands
src/assets    client.json + drawn art, by id src/fx       WAAPI animations (future juice kit)
src/save      schema, migrations, storage    src/main.ts  boot: fetches the world and the pictures
```

- **Dependencies point one way:** `ui` → `render` → `sim` → `content`. `assets` and `fx` are used by `ui`/`render` only.
- **Only `main.ts` and the workshop** (`src/workshop.ts`) take `world.json` and `client.json`, as URLs (`?url`: Vite emits both beside the scripts, which stay ≈ 0.5 MB, and tsc never types them), fetched at boot;
  Node reads the same files from disk (`tools/lib/content.ts`: `loadWorld`, `loadClient`, `loadContent`; `tests/unit/helpers/content.ts`: `BASE`, `WORLD`, `CLIENT`, `CONTENT`, `game(seed, save?)`, `saveWith`, `cloneContent()`, `dj(id)`), and a unit test guards that no other module of `src/` imports them (outside `src/`, the local dashboard's page takes `client.json` the same way, for its icons).
- **The sim is pure:** never import the DOM, `window`, `localStorage`, `Date.now()` or `Math.random()` from `sim/` (the purity check catches the first three; a unit test catches `Math.random`).
  - **Time:** `advance(ms)` runs fixed `CONFIG.tickMs` (20 ms) ticks of game time; the UI passes real dt × speed. Delays use `game.after(ms, fn)` (game time), never `setTimeout`.
  - **Randomness:** only `Rng` (mulberry32), on the streams `game.rng.zone/queue/guild/loot/explore/gather/wear/pvp/rez/social/craft/dummy/world/rivals` (forked in that order, so a stream added last leaves the others' draws alone; a fight's avoid rolls use `Rng.branch`, a derived stream that never advances the fight's) and each run's `run.rng`.
    A person's skill (`mastery`) and their new tags come from the name's hash, never from a stream (`sim/mastery.ts`) and each run's `run.rng`.
    Cosmetic randomness in `render/` uses `fxRng` and never touches sim streams.
  - **Inputs:** every player action is a `Command` (`commands.ts`) sent with `game.dispatch()`, journaled with its tick: `replay(init, journal, ticks)` rebuilds a session, `simulate()` + `autopilot()` (`headless.ts`) run it without a screen.
    Character creation is not a command: seed + save + journal still replay a session.
  - **Outputs:** `say()` emits chat events (segments keep item references, no HTML in the sim), `emit()` other events, `touch()` change flags (`party`, `tracker`, `save`…); the UI drains them with `takeEvents()` / `takeChanges()`.
- **Balance numbers** are all in `src/sim/config.ts` (their reasons in `docs/design/balance.md` and the topic's page), which assembles one file per top-level section, `src/sim/config/<key>.ts`, the genre's tables in `config/scale.ts`.
  A new section is a new `config/<key>.ts` plus two lines in `config.ts` (the import and the key), both in alphabetical position; every importer still imports `src/sim/config.ts`.
  Flavor text (barks) and names are in `base.json`.
- **The content** is the base and the world, put together by `buildContent(BASE, world)` and checked once by `assertContent` (`validateContent` lists every problem).
  `content/types.ts` is an index over `content/types/<domain>.ts`.
  `content/validate.ts` runs an ordered list of validators from `content/validate/<domain>.ts` over one context.
  The list's order is the order of the messages: the core validators keep theirs, a new feature's validator goes at the end, in alphabetical order.
  The validation is strict: a reference that doesn't resolve is an error.
- **The pictures** are served by id (`src/assets/index.ts`); a picture the game asks for and doesn't have is an error (a throw), never a stand-in.

## Save

- `localStorage` key `azeroth-idle-v5` (`SAVE_KEY`, the one key; a roster under the working name's `groupe-aleatoire-v5`, `LEGACY_KEYS.v5`, is read when it is absent and moved over by the next write), shape `RosterV5` in `src/save/schema.ts`: the heroes (`chars`, at most `CONFIG.roster.max`) plus, per faction (`sides`), the guild, the friends and the finder reputation their heroes share.
  The sim still reads a `SaveV4`: `save/roster.ts` `joinSave` / `splitSave` build and take it apart.
  `groupe-aleatoire-v4` (`LEGACY_KEYS.v4`) is read as a roster of one (the legacy keys keep the working name: it is what the old saves are stored under).
  `migrate.ts` is pure: v1 → v2 → v4 and v3 → v4 (`loadSave`), then `loadRoster`, and `sanitizeV4` (in `save/sanitize/`, re-exported by `migrate.ts`) / `sanitizeRoster` coerce anything to a valid save.
  Unknown race, class or zone ids fall back in `createPlayer`.
  An empty roster means a first visit: the login, then the creation screen; otherwise the login, then the character select (`ui/login.ts`, `ui/charselect.ts`; Escape in game opens the Game Menu, whose « Déconnexion » reloads into the select).
  Only the hero who was in the world (`roster.last`) gets the offline catch-up.
- **If you change the shape of `SaveV4`, `Player` or the roster,** bump the version and key, add a migration and extend `tests/unit/save/` (the test file of the feature: `migrations.test.ts` for a bump).
  Since nothing is live, the owner's call so far has been to add each new field to v4 without a bump, sanitized field by field in `sanitizeV4`, one sanitizer per feature in `src/save/sanitize/<feature>.ts` (every one of them: `docs/save.md`).
  `sanitize/index.ts` holds the ordered list of sanitizers, whose order is the saved object's key order: a new feature's goes in the « added since the split » group, alphabetical, just above `sanitizeOuting`.
- Every storage access is wrapped in try/catch (`storage.ts`). The UI saves on the `save` change flag and on `pagehide`, and one tab writes the save at a time (`claimSave`).

## UI and rendering

- **Screen:** a `.screen` 648 px tall and 1152 to 1512 px wide (the window's ratio, 16:9 to 21:9), scaled with `transform: scale(K)` (`ui/screen.ts`, `ui/layout.ts`);
  the scene canvases are `screenW / 3` × 216 (384 to 504 wide) with `image-rendering: pixelated`, the view's width a live binding in `render/stage.ts` (`setViewWidth`).
  HUD positions are screen pixels; use `rel(el)` for tooltips and popovers and `screenW()` / `onScreenResize()`, never a constant.
  Detail: `docs/ui/screen-and-boot.md`.
- **The spells' effects are pixelfx's** (`render/fx-director.ts`, the library vendored in `src/render/pixelfx/` and copied from a checkout of it by `npm run fx:sync`: edit an effect there, then sync): families × schools + the skill's icon as before, the director reads the fight's frame and plays them (every family: nothing is drawn by hand any more; the level-up, the hearthstone and the rez too).
  The JS is typed at one boundary (`render/pixelfx/api.ts`, `types.d.ts`).
  Detail: `docs/ui/fx-and-scenes.md`.
- **The windows sit on the client's frames** (`ui/frame.ts`: `frameArt(id)` throws naming the areas a frame lacks, `FRAME_AREAS` in `assets/frames.ts`), with the client's controls as CSS variables (`ui/skin.ts`).
- **CSS** (`src/styles/main.css` is the ordered `@import` index of `src/styles/main/<folder>/<slice>.css`, 88 slices cut in the cascade's order, which is the order of the list, not the alphabet;
  a slice shared by several windows goes in `main/common/`, a slice of one window or HUD piece in that window's folder (`main/<window>/<window>.css` for a new one), and a folder does not mean contiguous rules: its slices can sit far apart in the list, on purpose;
  a new window's file is imported in the « new windows (alphabetical) » group at the end, and a new rule that must beat an old one raises its specificity rather than reorder the list): `[hidden]{display:none!important}` is required (several overlays set `display:flex`).
  Single dark look, explicit colors.
  One weight per font and no italics (`font-synthesis:none`).
- **Debug hook:** `window.__ga` = `{ game, P, UI, view, S, RUN, setSpeed(n), toggleWin(id), offline, catchUp(ms), seed, saveFrom }` (`setSpeed` takes any speed, 0 freezes the sim while the loop draws on).
  `?seed=123` in the URL makes a session reproducible.

## Where this is heading

See `docs/design/architecture.md` and `docs/design/roadmap.md`.
Done in v5: Vite + TS modules, pure seeded `sim/` with command journal and replay, the content (the base and the imported world) with strict validation, the client's pictures by id, versioned save with migration, Vitest + Playwright, balance script.
Next:

1. Turn the event stream into a full run timeline (offline summaries, accelerated replays).
2. The CMaNGOS import is the world: its zones, quests, dungeons, raids, item sets and factions are done.
   Since v120 each quest carries its side, its chains and its real objectives (`goals`, read from `quest_template`); since v121 the sim plays those objectives (quest items in the bag) with Classic's XP and money, no share or multiplier.
   Next: the spells' stacking in combat (v122), and ids → names for the names the config still holds by hand.
3. Combat juice and boss-chest sequence (`fx/`), with an effects workshop page.
4. ~~Offline catch-up through `simulate()`~~: done (`sim/offline.ts`, capped at 8 h), and ~~dungeons in absence~~ (R4, 2026-11-09): the player's own share of random dungeons (a quarter for a new player, `sim/habit.ts`), real runs, the player's own roll rules (« Donjons en mon absence », on by default); never a raid.
5. Supabase: Discord auth, localStorage-first save sync with optimistic concurrency on `updated_at`, RPCs for leaderboards and auction house; server-side run validation by replaying seed + journal.
